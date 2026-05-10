# leadVision — Railway Deployment Guide

## Step 1 — Fix server.js (Puppeteer args)

In `server.js`, find your puppeteer.launch and replace with this:

```javascript
browser = await puppeteer.launch({
  headless: "new",
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-zygote',
    '--single-process'
  ]
});
```

---

## Step 2 — Replace your Dockerfile completely

Delete everything in your current `Dockerfile` and paste this:

```dockerfile
FROM node:20-slim

RUN apt-get update && apt-get install -y \
    chromium \
    fonts-noto-color-emoji \
    libgbm-dev \
    libnss3 \
    libatk-bridge2.0-0 \
    libdrm2 \
    libxkbcommon0 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libasound2 \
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

---

## Step 3 — Push to GitHub

```bash
git add .
git commit -m "fix: puppeteer docker config for railway"
git push
```

---

## Step 4 — Railway Setup

1. Go to **railway.app** → Login with GitHub
2. Click **New Project** → **Deploy from GitHub repo**
3. Select your repo
4. Click **Add Variables** and add these one by one:

```
GEMINI_API_KEY        = your_gemini_key
SUPABASE_URL          = your_supabase_url
SUPABASE_KEY          = your_supabase_key
TELEGRAM_BOT_TOKEN    = your_telegram_token
TELEGRAM_CHAT_ID      = your_chat_id
PORT                  = 3000
```

5. Railway will auto-detect your Dockerfile and deploy
6. Click **Generate Domain** → you get a live URL like `leadvision.up.railway.app`

---

## Done

Open your Railway URL — crawling will work. Gemini will work. Everything works.

If build fails → send me the error log, I'll fix it.
