---
name: sho-daily-news
description: Fetches daily tech/AI news from RSS, summarizes via LLM fallback chain (OpenRouter → NVIDIA → Groq → Gemini), publishes to SHO website, auto-deploys via Cloudflare Pages.
category: content
author: SHO
version: 1.0.0
---

# SHO Daily News Skill

Automated daily news pipeline:
1. Fetch — RSS feeds (tech, AI, business, automation)
2. Filter — Dedupe, relevance scoring, last 24h only
3. Summarize — LLM with automatic fallback chain:
   - OpenRouter (primary)
   - NVIDIA Nemotron (fallback 1)
   - Groq (fallback 2)
   - Google Gemini (fallback 3)
4. Publish — Write markdown to sho-website/src/content/news/
5. Deploy — Git commit + push → Cloudflare Pages auto-deploy
6. Report — Telegram summary with article links

## Configuration (Environment Variables)

- NEWS_RSS_FEEDS — JSON array of feed URLs (default: built-in list)
- NEWS_MAX_ARTICLES — Max articles per run (default: 10)
- NEWS_LOOKBACK_HOURS — Hours to look back (default: 24)
- OPENROUTER_API_KEY — Primary LLM
- NVIDIA_API_KEY — Fallback 1
- GROQ_API_KEY — Fallback 2
- GEMINI_API_KEY — Fallback 3
- SHO_WEBSITE_REPO_PATH — Local path to sho-website repo (default: ../sho-website)
- TELEGRAM_CHAT_ID — Delivery target (default: 6896393048)

## Default RSS Feeds

- TechCrunch AI, The Verge AI, Ars Technica AI, VentureBeat AI
- Hacker News (AI tag), Dev.to (AI tag), Towards Data Science
- Google AI Blog, OpenAI Blog, Anthropic News

## Output

Markdown files in sho-website/src/content/news/YYYY-MM-DD-slug.md

## Cron

Runs daily at 8 AM IST via Hermes cronjob_manage.