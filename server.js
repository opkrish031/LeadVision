const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const axios = require('axios');
const { createClient } = require('@supabase/supabase-js');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const OpenAI = require('openai');
const puppeteer = require('puppeteer');
const ws = require('ws');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_KEY 
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY)
  : null;

const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;
const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

// --- TELEGRAM NOTIFICATION HELPER ---
async function notifyTelegram(message) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  
  try {
    await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text: message,
      parse_mode: 'HTML'
    });
  } catch (e) { console.error('Telegram Notify Error:', e.message); }
}

async function scoreWebsite(url, browser) {
  if (!url) return { score: 0, issues: ['No website'] };
  let page;
  try {
    page = await browser.newPage();
    await page.setViewport({ width: 375, height: 812 });
    const startTime = Date.now();
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 15000 });
    const loadTime = Date.now() - startTime;
    
    const issues = [];
    if (loadTime > 4000) issues.push(`Slow loading (${loadTime}ms)`);
    
    const metaViewport = await page.$('meta[name="viewport"]');
    if (!metaViewport) issues.push('Not mobile-friendly (missing viewport)');
    
    const copyrightYear = await page.evaluate(() => {
      const text = document.body.innerText;
      const match = text.match(/©\s*(\d{4})/);
      return match ? parseInt(match[1]) : null;
    });
    if (copyrightYear && copyrightYear < 2022) issues.push(`Outdated design (© ${copyrightYear})`);
    
    await page.close();
    return { score: Math.max(0, 100 - (issues.length * 20)), issues };
  } catch (e) {
    if (page) await page.close();
    return { score: 0, issues: ['Website unreachable or timeout'] };
  }
}

async function checkInstagram(businessName, browser) {
  let page;
  try {
    page = await browser.newPage();
    const query = encodeURIComponent(businessName + ' Jodhpur Instagram');
    await page.goto(`https://www.google.com/search?q=${query}`, { waitUntil: 'networkidle2', timeout: 10000 });
    
    const igInfo = await page.evaluate(() => {
      const firstResult = document.querySelector('a[href*="instagram.com"]');
      if (!firstResult) return null;
      
      const title = firstResult.querySelector('h3')?.innerText || '';
      const url = firstResult.href;
      return { url, title };
    });

    if (igInfo && igInfo.url) {
      // Basic check for followers if possible, otherwise just return the link
      return { exists: true, url: igInfo.url, handle: igInfo.url.split('/').filter(Boolean).pop() };
    }
    await page.close();
    return { exists: false };
  } catch (e) {
    if (page) await page.close();
    return { exists: false };
  }
}

app.post('/api/hunt', async (req, res) => {
  const { niche, city = 'Jodhpur', count = 10 } = req.body;
  let browser;
  try {
    browser = await puppeteer.launch({ 
      headless: "new", 
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-zygote',
        '--single-process'
      ],
      protocolTimeout: 60000,
    });
    
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/119.0.0.0 Safari/537.36');
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(niche)}+in+${encodeURIComponent(city)}`;
    
    // Set a reasonable timeout for the initial load
    await page.goto(searchUrl, { waitUntil: 'networkidle2', timeout: 30000 });
    await page.waitForSelector('[role="feed"]', { timeout: 10000 }).catch(() => {});
    
    await page.evaluate(async () => {
      const feed = document.querySelector('[role="feed"]');
      if (feed) {
        feed.scrollTop = feed.scrollHeight;
        await new Promise(r => setTimeout(r, 2000));
      }
    });

    const rawLeads = await page.evaluate((maxCount) => {
      const results = [];
      const items = document.querySelectorAll('a[href*="maps/place"]');
      
      items.forEach((item, index) => {
        if (results.length >= maxCount) return;
        const container = item.closest('.Nv263c') || item.parentElement.parentElement;
        const name = item.getAttribute('aria-label');
        const website = container?.querySelector('a[data-value="Website"]')?.href || null;
        const rating = container?.querySelector('.MW4etd')?.innerText || "0";
        const reviews = container?.querySelector('.UY7F9')?.innerText.replace(/[()]/g, '') || "0";
        if (name && !results.find(r => r.name === name)) {
          results.push({ 
            id: 'scraped-' + Date.now() + index, 
            name, website, rating: parseFloat(rating), 
            reviews: parseInt(reviews.replace(/,/g, '')), 
            status: 'new' 
          });
        }
      });
      return results;
    }, count);

    // CLOSE SEARCH PAGE TO FREE MEMORY
    await page.close();

    const leadsWithScores = [];
    // Limit audits to first 5 leads to prevent Railway timeout/OOM
    const auditLimit = Math.min(rawLeads.length, 5);
    
    for (let i = 0; i < rawLeads.length; i++) {
      const lead = rawLeads[i];
      let webAudit = { score: 0, issues: [] };
      let igAudit = { exists: false };

      // Only perform heavy audits for a few leads or if they have a website
      if (i < auditLimit) {
        [webAudit, igAudit] = await Promise.all([
          scoreWebsite(lead.website, browser),
          checkInstagram(lead.name, browser)
        ]);
      }
      
      let score = 50;
      if (!lead.website) score += 30;
      else if (webAudit.score < 60) score += 20;
      if (!igAudit.exists) score += 10;
      if (lead.reviews < 10) score += 10;
      
      leadsWithScores.push({ 
        ...lead, score, hot: score >= 80, niche, city, 
        webIssues: webAudit.issues,
        instagram: igAudit,
        phone: 'View on Maps', 
        createdAt: new Date().toISOString() 
      });
    }

    await browser.close();
    notifyTelegram(`🎯 <b>New Hunt Complete!</b>\nNiche: ${niche}\nCity: ${city}\nLeads Found: ${leadsWithScores.length}\nHot Leads: ${leadsWithScores.filter(l=>l.hot).length}`);
    res.json(leadsWithScores);
  } catch (error) {
    if (browser) await browser.close();
    console.error('HUNT CRASH:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/generate-message', async (req, res) => {
  const { lead, style = 'observation' } = req.body;
  
  const websiteStatus = lead.website
    ? `Has a website (${lead.website}) — but it likely isn't converting visitors. Issues: ${lead.webIssues?.join(', ') || 'Outdated'}`
    : `Has NO website — completely invisible to people searching on Google`;

  const igStatus = lead.instagram?.exists 
    ? `Has Instagram (${lead.instagram.url}) — but likely lacks a professional funnel link in bio`
    : `No clear Instagram presence found for this business name`;

  const prompt = `
  You are Pratyaksh, a 20-year-old web designer from Jodhpur who builds 
  high-converting landing pages for local businesses.

  Write a cold WhatsApp message to: ${lead.name} (${lead.niche}, ${lead.city})

  Context:
  - Website: ${websiteStatus}
  - Instagram: ${igStatus}
  - Reputation: ${lead.reviews} Google reviews, ${lead.rating} stars.

  Message Style: ${style === 'question' ? 'Open directly with a curiosity-driven question' : 'Open with an observation about their business'}

  Rules — every single one is non-negotiable:
  - Max 4 lines. Not 5. 4.
  - English only. One Hindi word max for warmth (e.g. "bilkul", "kaam").
  - NEVER mention prices, packages, or rates.
  - NEVER use the words: "offer", "service", "package", "solution", "amazing", "noticed", "reaching out".
  - Open with an observation or question based on their specific situation above.
  - End with ONE soft question that creates curiosity.
  - Sound like a consultant who has options, not a vendor who needs work.
  - Sign off as: — Pratyaksh

  Output the message only. No preamble.
  `;

  try {
    let message = "";
    if (genAI) {
      const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
      const result = await model.generateContent(prompt);
      message = (await result.response).text().trim();
    } else {
      message = `${lead.name} — observed that your ${lead.niche} studio in ${lead.city} is doing great work but is invisible to new clients searching on Google. Would it make sense to have a quick chat about changing that?\n\n— Pratyaksh`;
    }
    res.json({ message });
  } catch (error) { res.status(500).json({ error: 'AI Error' }); }
});

app.get('/api/analytics', async (req, res) => {
  if (!supabase) return res.json({ nicheStats: [], styleStats: [] });
  
  const { data: leads, error } = await supabase.from('leads').select('*');
  if (error) return res.status(500).json({ error: error.message });

  const niches = {};
  const styles = { observation: { sent: 0, replied: 0 }, question: { sent: 0, replied: 0 } };

  leads.forEach(l => {
    if (!niches[l.niche]) niches[l.niche] = { sent: 0, replied: 0 };
    
    const activities = l.activities || [];
    const sentAct = activities.find(a => a.action.includes('AI generated'));
    const isReplied = l.status !== 'new' && l.status !== 'sent';

    if (sentAct) {
      niches[l.niche].sent++;
      if (isReplied) niches[l.niche].replied++;
      
      const style = sentAct.action.includes('question') ? 'question' : 'observation';
      styles[style].sent++;
      if (isReplied) styles[style].replied++;
    }
  });

  res.json({
    nicheStats: Object.entries(niches).map(([name, stat]) => ({ name, ...stat, rate: stat.sent ? Math.round((stat.replied/stat.sent)*100) : 0 })),
    styleStats: Object.entries(styles).map(([name, stat]) => ({ name, ...stat, rate: stat.sent ? Math.round((stat.replied/stat.sent)*100) : 0 }))
  });
});

app.get('/api/daily-digest', async (req, res) => {
  if (!supabase) return res.status(500).json({ error: 'Supabase not configured' });
  
  const today = new Date().toISOString().split('T')[0];
  const { data: leads, error } = await supabase
    .from('leads')
    .select('*')
    .eq('followUpDate', today)
    .neq('status', 'closed');
    
  if (error) return res.status(500).json({ error: error.message });
  
  const hotLeads = await supabase.from('leads').select('*').eq('status', 'new').eq('hot', true);

  // Referral reminders (Closed 30 days ago)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const { data: referrals } = await supabase
    .from('leads')
    .select('*')
    .eq('status', 'closed')
    .lte('createdAt', thirtyDaysAgo.toISOString());

  const message = `🚀 <b>Daily Mission: ${new Date().toLocaleDateString()}</b>\n\n` +
    `📤 <b>Follow-ups due today:</b> ${leads.length}\n` +
    (leads.length > 0 ? leads.map(l => `• ${l.name}`).join('\n') : 'None') +
    `\n\n🔥 <b>New Hot Leads:</b> ${hotLeads.data?.length || 0}\n` +
    `🎯 <b>Referrals to ask for:</b> ${referrals?.length || 0}\n` +
    (referrals?.length > 0 ? referrals.map(l => `• ${l.name} (30 days since close)`).join('\n') : '') +
    `\n\n✅ <b>Goal:</b> 5 outreaches today. Let's go!`;
    
  await notifyTelegram(message);
  res.json({ success: true, count: leads.length });
});

app.listen(PORT, () => console.log(`leadVision Core running on port ${PORT}`));
