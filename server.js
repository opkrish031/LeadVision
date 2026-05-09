const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const axios = require('axios');
const { createClient } = require('@supabase/supabase-js');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const OpenAI = require('openai');
const puppeteer = require('puppeteer');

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

app.post('/api/hunt', async (req, res) => {
  const { niche, city = 'Jodhpur', count = 10 } = req.body;
  let browser;
  try {
    browser = await puppeteer.launch({ headless: "new", args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/119.0.0.0 Safari/537.36');
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(niche)}+in+${encodeURIComponent(city)}`;
    await page.goto(searchUrl, { waitUntil: 'networkidle2' });

    const rawLeads = await page.evaluate((maxCount) => {
      const results = [];
      const items = document.querySelectorAll('.Nv263c, .hfpxzc, .m679ee');
      for (let i = 0; i < items.length && results.length < maxCount; i++) {
        const item = items[i];
        const name = item.getAttribute('aria-label') || item.querySelector('.qBF1Pd')?.innerText;
        const website = item.querySelector('a[aria-label*="website"]')?.href || null;
        const rating = item.querySelector('.MW4etd')?.innerText || "0";
        const reviews = item.querySelector('.UY7F9')?.innerText.replace(/[()]/g, '') || "0";
        if (name) results.push({ id: 'scraped-' + Date.now() + i, name, website, rating: parseFloat(rating), reviews: parseInt(reviews.replace(/,/g, '')), status: 'new' });
      }
      return results;
    }, count);
    await browser.close();

    const leads = rawLeads.map(l => {
      let score = 50;
      if (!l.website) score += 40;
      if (l.reviews < 10) score += 10;
      return { ...l, score, hot: score >= 80, niche, city, phone: 'View on Maps', createdAt: new Date().toISOString() };
    });

    notifyTelegram(`🎯 <b>New Hunt Complete!</b>\nNiche: ${niche}\nCity: ${city}\nLeads Found: ${leads.length}\nHot Leads: ${leads.filter(l=>l.hot).length}`);
    res.json(leads);
  } catch (error) {
    if (browser) await browser.close();
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/generate-message', async (req, res) => {
  const { lead } = req.body;
  
  // HYPER-PERSONALIZED PROMPT
  const prompt = `You are leadVision AI, a top-tier web conversion specialist. 
  Write a high-converting, personalized WhatsApp outreach message for a local business.
  
  BUSINESS DATA:
  - Name: ${lead.name}
  - Niche: ${lead.niche}
  - Location: ${lead.city}
  - Website Status: ${lead.website ? 'Has an old website' : 'NO WEBSITE AT ALL (Huge Opportunity)'}
  - Google Reputation: ${lead.rating} stars from ${lead.reviews} reviews.
  
  STRATEGY:
  1. If NO website: Focus on how they are "invisible" to local customers searching on Google.
  2. If OLD website: Focus on "leaking revenue" because the site isn't mobile-friendly or modern.
  3. Tone: Direct, expert, helpful. NO generic praise.
  4. Language: English with 1-2 Hinglish words (e.g., "bilkul", "kaam").
  5. Constraint: Max 4 lines. Crisp. NO prices. End with a curiosity-gap question.
  
  Sign off: — Team leadVision`;

  try {
    let message = "";
    if (genAI) {
      const model = genAI.getGenerativeModel({ model: "gemini-pro" });
      const result = await model.generateContent(prompt);
      message = (await result.response).text().trim();
    } else {
      message = `${lead.name} — observed that your ${lead.niche} studio in ${lead.city} is doing great work but is invisible to new clients searching on Google. Most competitors are winning just by being visible online. Would it make sense to have a quick chat about changing that?\n\n— Team leadVision`;
    }
    res.json({ message });
  } catch (error) { res.status(500).json({ error: 'AI Error' }); }
});

app.post('/api/leads/sync', async (req, res) => {
  if (!supabase) return res.json({ skip: true });
  const { leads } = req.body;
  await supabase.from('leads').upsert(leads, { onConflict: 'id' });
  res.json({ success: true });
});

app.listen(PORT, () => console.log(`leadVision Core running on port ${PORT}`));
