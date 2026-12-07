# sho-daily-news

## Install

```bash
cd sho-daily-news
npm install
```

## Required API Keys (set in environment)

```bash
export OPENROUTER_API_KEY=sk-or-...
export NVIDIA_API_KEY=nvapi-...
export GROQ_API_KEY=gsk_...
export GEMINI_API_KEY=...
```

## Test Run

```bash
node index.js
```

## Cron Setup (8 AM IST)

```bash
hermes cron create --name sho-daily-news-daily \
  --timezone "Asia/Kolkata" \
  --deliver origin \
  --skill sho-daily-news \
  "0 8 * * *" \
  "Run sho-daily-news skill: fetch RSS, summarize with LLM fallback chain, publish to website, auto-deploy, report to Telegram."
```