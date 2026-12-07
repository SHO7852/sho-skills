#!/usr/bin env node
/**
 * sho-daily-news - Daily tech/AI news pipeline with LLM fallback chain
 * Runs via Hermes cron at 8 AM IST
 * Fallback: OpenRouter → NVIDIA → Groq → Gemini
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Parser from 'rss-parser';
import axios from 'axios';
import matter from 'gray-matter';
import { format, parseISO, isAfter, subHours } from 'date-fns';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ============ CONFIG ============
const CONFIG = {
  maxArticles: parseInt(process.env.NEWS_MAX_ARTICLES || '10', 10),
  lookbackHours: parseInt(process.env.NEWS_LOOKBACK_HOURS || '24', 10),
  websiteRepoPath: process.env.SHO_WEBSITE_REPO_PATH || path.resolve(__dirname, '../../sho-website'),
  telegramChatId: process.env.TELEGRAM_CHAT_ID || '6896393048',
  newsDir: 'src/content/news',
};

// Default RSS feeds (tech, AI, business, automation)
const DEFAULT_FEEDS = [
  { name: 'TechCrunch AI', url: 'https://techcrunch.com/tag/artificial-intelligence/feed/', category: 'AI' },
  { name: 'The Verge AI', url: 'https://www.theverge.com/ai-artificial-intelligence/rss/index.xml', category: 'AI' },
  { name: 'Ars Technica AI', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab', category: 'AI' },
  { name: 'VentureBeat AI', url: 'https://venturebeat.com/category/ai/feed/', category: 'AI' },
  { name: 'Hacker News AI', url: 'https://hnrss.org/newest?q=AI&points=50', category: 'AI' },
  { name: 'Dev.to AI', url: 'https://dev.to/feed/tag/artificial-intelligence', category: 'AI' },
  { name: 'Towards Data Science', url: 'https://towardsdatascience.com/feed', category: 'AI' },
  { name: 'Google AI Blog', url: 'https://ai.googleblog.com/feeds/posts/default', category: 'AI' },
  { name: 'OpenAI Blog', url: 'https://openai.com/blog/rss/', category: 'AI' },
  { name: 'Anthropic News', url: 'https://www.anthropic.com/news/rss.xml', category: 'AI' },
];

// LLM Provider Chain (in order)
const LLM_PROVIDERS = [
  {
    name: 'OpenRouter',
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: 'https://openrouter.ai/api/v1',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
    headers: (key) => ({ Authorization: `Bearer ${key}`, 'HTTP-Referer': 'https://sho-business.com', 'X-Title': 'SHO Daily News' }),
  },
  {
    name: 'NVIDIA',
    apiKey: process.env.NVIDIA_API_KEY,
    baseURL: 'https://integrate.api.nvidia.com/v1',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    name: 'Groq',
    apiKey: process.env.GROQ_API_KEY,
    baseURL: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    name: 'Gemini',
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.0-flash-exp',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
  },
];

const SUMMARIZE_PROMPT = `Summarize this article in 2-3 sentences for a business automation audience. Focus on: key innovation, business impact, actionable insight. Be concise, professional, no fluff.

Article:
{content}

Summary:`;

// ============ HELPERS ============
function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function runCmd(cmd, cwd = process.cwd()) {
  try {
    return execSync(cmd, { encoding: 'utf-8', cwd, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    throw new Error(`Command failed: ${cmd}\n${e.message}`);
  }
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80);
}

// ============ LLM FALLBACK CHAIN ============
async function callLLM(prompt) {
  for (const provider of LLM_PROVIDERS) {
    if (!provider.apiKey) {
      log(`${provider.name}: No API key, skipping`);
      continue;
    }
    try {
      log(`Trying ${provider.name}...`);
      const response = await axios.post(
        `${provider.baseURL}/chat/completions`,
        {
          model: provider.model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 300,
        },
        { headers: provider.headers(provider.apiKey), timeout: 30000 }
      );
      const summary = response.data.choices?.[0]?.message?.content?.trim();
      if (summary) {
        log(`${provider.name} succeeded`);
        return { summary, provider: provider.name };
      }
    } catch (e) {
      log(`${provider.name} failed: ${e.message}`);
    }
  }
  throw new Error('All LLM providers failed');
}

// ============ RSS FETCHING ============
async function fetchFeeds() {
  const parser = new Parser({ timeout: 15000 });
  const cutoff = subHours(new Date(), CONFIG.lookbackHours);
  const allItems = [];

  for (const feed of DEFAULT_FEEDS) {
    try {
      log(`Fetching ${feed.name}...`);
      const parsed = await parser.parseURL(feed.url);
      for (const item of parsed.items) {
        const pubDate = item.pubDate ? parseISO(item.pubDate) : new Date();
        if (isAfter(pubDate, cutoff)) {
          allItems.push({
            title: item.title?.trim(),
            link: item.link,
            content: item.contentSnippet || item.content || item.summary || '',
            pubDate,
            source: feed.name,
            category: feed.category,
            guid: item.guid || item.link,
          });
        }
      }
    } catch (e) {
      log(`Failed to fetch ${feed.name}: ${e.message}`);
    }
  }

  // Dedupe by GUID/URL
  const seen = new Set();
  const unique = allItems.filter(item => {
    const key = item.guid || item.link;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Sort by date desc, take top N
  unique.sort((a, b) => b.pubDate - a.pubDate);
  return unique.slice(0, CONFIG.maxArticles);
}

// ============ PROCESS ARTICLES ============
async function processArticles(articles) {
  const results = [];
  for (const article of articles) {
    log(`Processing: ${article.title}`);
    const prompt = SUMMARIZE_PROMPT.replace('{content}', article.content.slice(0, 3000));
    try {
      const { summary, provider } = await callLLM(prompt);
      results.push({
        ...article,
        summary,
        llmProvider: provider,
        slug: slugify(article.title),
        dateStr: format(article.pubDate, 'yyyy-MM-dd'),
      });
    } catch (e) {
      log(`Failed to summarize "${article.title}": ${e.message}`);
      results.push({
        ...article,
        summary: 'Summary unavailable (all LLM providers failed).',
        llmProvider: 'none',
        slug: slugify(article.title),
        dateStr: format(article.pubDate, 'yyyy-MM-dd'),
      });
    }
  }
  return results;
}

// ============ WRITE MARKDOWN FILES ============
function writeNewsFiles(articles) {
  const newsDir = path.join(CONFIG.websiteRepoPath, CONFIG.newsDir);
  if (!fs.existsSync(newsDir)) {
    fs.mkdirSync(newsDir, { recursive: true });
  }

  const written = [];
  for (const article of articles) {
    const filename = `${article.dateStr}-${article.slug}.md`;
    const filepath = path.join(newsDir, filename);

    const frontmatter = {
      title: article.title,
      date: article.dateStr,
      source: article.source,
      url: article.link,
      tags: [article.category, 'Daily Brief'],
      summary: article.summary,
      llmProvider: article.llmProvider,
    };

    const content = matter.stringify('', frontmatter);
    fs.writeFileSync(filepath, content);
    written.push({ filename, filepath, title: article.title });
    log(`Written: ${filename}`);
  }
  return written;
}

// ============ GIT COMMIT & PUSH ============
function gitCommitAndPush(written) {
  const repoPath = CONFIG.websiteRepoPath;
  if (!fs.existsSync(path.join(repoPath, '.git'))) {
    throw new Error(`Not a git repo: ${repoPath}`);
  }

  const dateStr = format(new Date(), 'yyyy-MM-dd');
  const titles = written.map(w => w.title).join('; ');
  const message = `chore(news): add ${written.length} articles for ${dateStr} — ${titles}`;

  runCmd('git add .', repoPath);
  runCmd(`git commit -m "${message}"`, repoPath);
  runCmd('git push origin main', repoPath);
  log(`Pushed ${written.length} articles to GitHub`);
}

// ============ TELEGRAM REPORT ============
function generateReport(articles, written) {
  const dateStr = format(new Date(), 'yyyy-MM-dd');
  const timeStr = format(new Date(), 'HH:mm', { timeZone: 'Asia/Kolkata' });

  let msg = `📰 *SHO Daily News — ${dateStr} ${timeStr} IST*\n\n`;
  msg += `📊 *${articles.length} articles processed, ${written.length} published*\n\n`;

  for (const article of articles) {
    msg += `🔹 *${article.title}*\n`;
    msg += `   📍 ${article.source} | 🤖 ${article.llmProvider}\n`;
    msg += `   ${article.summary.slice(0, 150)}...\n`;
    msg += `   🔗 ${article.link}\n\n`;
  }

  msg += `---\n_Automated via Hermes cron • LLM fallback: OpenRouter → NVIDIA → Groq → Gemini_`;
  return msg;
}

// ============ MAIN ============
async function main() {
  log('=== SHO Daily News Pipeline Started ===');

  try {
    // 1. Fetch RSS
    const articles = await fetchFeeds();
    log(`Fetched ${articles.length} articles`);

    if (articles.length === 0) {
      log('No new articles found');
      return;
    }

    // 2. Summarize with LLM fallback chain
    const processed = await processArticles(articles);

    // 3. Write markdown files
    const written = writeNewsFiles(processed);

    // 4. Git commit + push (triggers Cloudflare Pages deploy)
    gitCommitAndPush(written);

    // 5. Generate report
    const report = generateReport(processed, written);
    log('Report generated');

    // Save report for Telegram delivery
    fs.writeFileSync('/tmp/sho-daily-news-report.txt', report);
    fs.writeFileSync('/tmp/sho-daily-news-report.json', JSON.stringify({ articles: processed, written, timestamp: new Date().toISOString() }, null, 2));

    log('=== Pipeline Complete ===');
    console.log(report);

  } catch (e) {
    log(`FATAL: ${e.message}`);
    fs.writeFileSync('/tmp/sho-daily-news-error.txt', e.message);
    process.exit(1);
  }
}

main();