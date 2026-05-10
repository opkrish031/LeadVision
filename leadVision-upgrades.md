# leadVision — Upgrade Roadmap
### Based on actual codebase analysis | By Pratyaksh

> This document is written against your real stack:
> Node.js + Express · Puppeteer crawler · Gemini Pro · Supabase · Telegram Bot · Vanilla JS frontend

---

## 🔴 CRITICAL — Fix These First

These are bugs or gaps that are actively hurting you right now.

---

### 1. Gemini Pro is deprecated — upgrade the model

**File:** `server.js` line 108

```javascript
// ❌ Current — gemini-pro is old and being sunset
const model = genAI.getGenerativeModel({ model: "gemini-pro" });

// ✅ Fix — use gemini-1.5-flash (free, fast, much better)
const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
```

Gemini 1.5 Flash is free, handles nuance better, and won't be deprecated anytime soon. This one line change will noticeably improve message quality.

---

### 2. Your prompt is signing off as "Team leadVision" — not Pratyaksh

**File:** `server.js` line 86–106

Your prompt says `Sign off: — Team leadVision` — but you're a solo freelancer. "Team" sounds fake and corporate for a local WhatsApp message. Fix:

```javascript
// In your prompt, replace:
"Sign off: — Team leadVision"

// With:
"Sign off as: — Pratyaksh (keep it just this, no title, no company name)"
```

Also add this to the prompt rules:
```
- NEVER mention prices, packages, or rates
- NEVER use the words: "offer", "service", "package", "solution"  
- The message must sound like one person reaching out, not a company
- Reference their actual rating/review count naturally if it's notable
```

---

### 3. Puppeteer scraping Google Maps selectors are stale

**File:** `server.js` lines 42–52

```javascript
// ❌ These selectors break constantly as Google updates Maps UI
const items = document.querySelectorAll('.Nv263c, .hfpxzc, .m679ee');
```

Google Maps DOM changes every few weeks. Your scraper is probably returning 0 results half the time. Fix with a more resilient approach:

```javascript
// ✅ Wait for results to load, then use aria attributes
await page.waitForSelector('[role="feed"]', { timeout: 8000 });
await page.evaluate(() => {
  // Scroll to load more results
  const feed = document.querySelector('[role="feed"]');
  if (feed) feed.scrollTop = feed.scrollHeight;
});
await new Promise(r => setTimeout(r, 2000)); // let lazy loads complete

const rawLeads = await page.evaluate((maxCount) => {
  const results = [];
  // Target the result links — more stable than class names
  const items = document.querySelectorAll('a[href*="maps/place"]');
  // ... rest of extraction
});
```

Also add a retry mechanism — if 0 results, retry once with a different scroll strategy.

---

### 4. API keys are exposed in `.env.example`

**File:** `.env.example`

Your actual Gemini key, Supabase URL+key, and Telegram bot token are committed in `.env.example`. If this repo is public or shared, rotate all of these immediately:

- Gemini: [aistudio.google.com](https://aistudio.google.com) → Revoke & regenerate
- Supabase: Dashboard → Settings → API → Roll keys
- Telegram: BotFather → `/revoke`

Going forward, `.env.example` should only have placeholder values like `your_key_here`.

---

### 5. localStorage will lose all leads if browser data is cleared

**File:** `app.js` line 2

```javascript
// ❌ All lead data lives in browser localStorage — fragile
let leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
```

You have Supabase connected but `syncWithBackend()` only pushes data — it never pulls. If you open on a new device or clear browser, all leads are gone. Fix:

```javascript
// On app load, pull from Supabase first, fall back to localStorage
async function initLeads() {
  try {
    const res = await fetch('/api/leads/fetch');
    const data = await res.json();
    if (data.leads && data.leads.length > 0) {
      leads = data.leads;
      localStorage.setItem('leadVision_leads', JSON.stringify(leads));
    } else {
      leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
    }
  } catch {
    leads = JSON.parse(localStorage.getItem('leadVision_leads')) || [];
  }
  renderAllLeads();
}
```

Add a `GET /api/leads/fetch` endpoint in `server.js` that reads from Supabase.

---

## 🟡 EXPERIENCE — Makes It Feel Like a Real Product

---

### 6. Daily Mission Mode — the #1 missing feature

Right now the tool has no opinion about what you should do today. Add a "Today's Mission" panel at the top that appears when you open the app:

```
┌─────────────────────────────────────────────────┐
│  TODAY'S MISSION                    Sun, May 10  │
│                                                  │
│  📤 Follow up with: Shruti Bridal (3 days ago)  │
│  📤 Follow up with: Rathi CA Firm (3 days ago)  │
│  🔥 2 hot leads waiting for first message       │
│  ✅ Goal: 5 outreaches today · 2 done           │
└─────────────────────────────────────────────────┘
```

Logic in `app.js`:
```javascript
function getTodaysMission() {
  const today = new Date();
  const followUps = leads.filter(l => {
    if (!l.followUpDate) return false;
    return new Date(l.followUpDate) <= today && l.status !== 'closed';
  });
  const uncontacted = leads.filter(l => l.status === 'new' && l.hot);
  return { followUps, uncontacted };
}
```

This makes you open the tool every single morning — that's the stickiness you're missing.

---

### 7. Message quality: inject real data into the prompt

**File:** `server.js` — the prompt

Right now you pass `name`, `niche`, `city`, `website`, `rating`, `reviews` — but the prompt doesn't use all of them smartly. Example of a prompt that uses real data:

```javascript
const websiteStatus = lead.website
  ? `Has a website (${lead.website}) — but it likely isn't converting visitors`
  : `Has NO website — completely invisible to people searching on Google`;

const reputationAngle = lead.reviews < 10
  ? `Only ${lead.reviews} Google reviews — most potential clients won't trust businesses with so few`
  : `${lead.reviews} Google reviews at ${lead.rating} stars — solid reputation but no digital home to send people to`;

const prompt = `
You are Pratyaksh, a 20-year-old web designer from Jodhpur who builds 
high-converting landing pages for local businesses.

Write a cold WhatsApp message to: ${lead.name} (${lead.niche}, ${lead.city})

Situation: ${websiteStatus}
Reputation: ${reputationAngle}

Rules — every single one is non-negotiable:
- Max 4 lines. Not 5. 4.
- English only. One Hindi word max for warmth.
- Never mention price, packages, or rates
- Open with an observation about their specific situation above
- End with ONE soft question that creates curiosity
- Sound like a consultant who has options, not a vendor who needs work
- Banned words: offer, service, package, solution, amazing, noticed, reaching out
- Sign off: — Pratyaksh

Output the message only. No preamble.
`;
```

The difference: now the prompt references their actual review count and website URL — the message will feel researched, not templated.

---

### 8. Auto follow-up scheduling

When you mark a lead as "Outreach Sent", automatically set a follow-up date 3 days later. Currently you have to do this manually.

```javascript
// In updateLeadStatus() in app.js
if (newStatus === 'sent' && !lead.followUpDate) {
  const followUp = new Date();
  followUp.setDate(followUp.getDate() + 3);
  lead.followUpDate = followUp.toISOString().split('T')[0];
  showToast('Follow-up reminder set for 3 days from now');
}
```

And in your Telegram notification (`server.js`), add a daily digest:

```javascript
// Add a /api/daily-digest endpoint — call it via a cron or manually each morning
app.get('/api/daily-digest', async (req, res) => {
  // Read from Supabase, find leads with followUpDate = today
  // Send Telegram message: "Good morning Pratyaksh! Today's actions: ..."
});
```

---

### 9. Reply rate tracker — know what's actually working

Add a simple analytics section that shows:

```
NICHE PERFORMANCE (last 30 days)
Makeup Artists     → 8 sent, 3 replied (37% reply rate) 🔥
Boutiques          → 6 sent, 1 replied (16% reply rate)
Clinics            → 4 sent, 0 replied (0% reply rate)  ← stop hunting these

BEST PERFORMING MESSAGE STYLE
→ Messages starting with a question get 2x more replies
```

This requires you to log when a lead moves from `sent` → `replied` with a timestamp. You already have `activities` array per lead — just add a query that analyzes it.

---

## 🟢 POWER FEATURES — Serious Competitive Advantage

---

### 10. Instagram presence checker in the crawler

After Puppeteer grabs a business, do a secondary check — search their name on Instagram. Signals to extract:

- Do they have an Instagram at all?
- Follower count (low = opportunity to pitch social too)
- Last post date (inactive = they've given up on marketing = warm to your pitch)
- Do they have a link in bio? (no link = obvious gap you can fill)

```javascript
// After main scrape, for each lead:
async function checkInstagram(businessName, page) {
  const query = encodeURIComponent(businessName + ' Jodhpur');
  await page.goto(`https://www.instagram.com/explore/search/?q=${query}`);
  // Extract first result's follower count and last post
}
```

This makes your lead score dramatically more accurate — and gives the AI message generator much richer context.

---

### 11. Website quality scorer (not just exists/doesn't exist)

Right now: website exists → cold lead. But a 2009 Flash website is a hotter lead than no website. Add a quality check:

```javascript
async function scoreWebsite(url, page) {
  if (!url) return { score: 0, issues: ['No website'] };
  
  await page.goto(url, { timeout: 10000 });
  
  const issues = [];
  
  // Mobile check
  await page.setViewport({ width: 375, height: 812 });
  const mobileScore = await page.evaluate(() => {
    const viewport = document.querySelector('meta[name="viewport"]');
    return viewport ? 1 : 0;
  });
  if (!mobileScore) issues.push('Not mobile-friendly');
  
  // Speed check (basic)
  const loadTime = await page.evaluate(() => performance.timing.loadEventEnd - performance.timing.navigationStart);
  if (loadTime > 4000) issues.push('Slow loading (${loadTime}ms)');
  
  // Age check via copyright year
  const copyrightYear = await page.$eval('body', el => {
    const match = el.innerText.match(/©\s*(\d{4})/);
    return match ? parseInt(match[1]) : null;
  }).catch(() => null);
  if (copyrightYear && copyrightYear < 2020) issues.push(`Outdated design (© ${copyrightYear})`);
  
  return { score: issues.length, issues };
}
```

Now your AI message can say: *"Your website hasn't been updated since 2019 and doesn't load properly on phones — that's where 80% of your potential clients are."* — that's a message that lands.

---

### 12. Message A/B testing built-in

Generate 2 versions per lead — track which style gets replies over time.

```javascript
// In generate-message endpoint
const [versionA, versionB] = await Promise.all([
  generateMessage(lead, 'observation'), // Opens with a market observation
  generateMessage(lead, 'question')     // Opens directly with a question
]);

res.json({ versionA, versionB });
```

Frontend shows both with "Send A" and "Send B" buttons. After 20-30 sends, you'll know which style works for which niche. No other freelancer in Jodhpur has this data.

---

### 13. Referral pipeline — your most underused asset

Every closed client is a referral machine. Add a "Referral" stage after "Closed" with automated reminders:

```
Closed → 30 days → Telegram: "Ask [Client Name] for a referral today 🎯"
Closed → 60 days → Telegram: "Check in with [Client Name] — how is their site performing?"
Closed → 90 days → Telegram: "Offer [Client Name] a maintenance package or update"
```

One referral from a happy client is worth 10 cold outreaches. You have 2 clients right now — both should be in this pipeline.

---

### 14. Dockerize properly for deployment

**File:** `Dockerfile` exists but likely needs refinement for Puppeteer

```dockerfile
FROM node:20-slim

# Puppeteer needs these Chrome dependencies
RUN apt-get update && apt-get install -y \
    chromium \
    fonts-noto-color-emoji \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .

EXPOSE 3000
CMD ["node", "server.js"]
```

Deploy to Railway (free tier) → you get a public URL → tool works from any device, not just your laptop.

---

## 📋 Exact Priority Order

```
This week:
  ✅ Fix 1  — Upgrade to gemini-1.5-flash
  ✅ Fix 2  — Change sign-off to Pratyaksh
  ✅ Fix 3  — Harden Puppeteer selectors
  ✅ Fix 4  — Rotate exposed API keys RIGHT NOW
  ✅ Fix 5  — Pull leads from Supabase on load

Next week:
  ⚡ Fix 6  — Daily Mission Mode
  ⚡ Fix 7  — Richer prompt with real data
  ⚡ Fix 8  — Auto follow-up scheduling

Week 3:
  🚀 Fix 9  — Reply rate analytics
  🚀 Fix 10 — Instagram checker
  🚀 Fix 11 — Website quality scorer

Month 2:
  🔬 Fix 12 — A/B message testing
  🔬 Fix 13 — Referral pipeline
  🔬 Fix 14 — Deploy to Railway
```

---

## 💡 The One Thing That Will 10x Everything

Right now your tool finds leads and generates messages.

The missing piece is **feedback loop** — knowing which messages actually got replies, which niches convert, which areas of Jodhpur respond best.

Once you have 50-100 sends logged with outcomes, the tool starts training itself — you'll know exactly what to say to a Sardarpura makeup artist vs a Ratanada clinic. No other freelancer in Jodhpur will have this intelligence.

That's the moat. Build toward it from day one.

---

**Stack:** Node.js · Express · Puppeteer · Gemini 1.5 Flash · Supabase · Telegram Bot API
**Owner:** Pratyaksh
**Status:** 🟡 Active Development — v1.1 in progress
