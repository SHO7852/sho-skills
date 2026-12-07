#!/usr/bin/env node
/**
 * github-repo-audit - Daily GitHub repository health check
 * Runs via Hermes cron at 7 AM IST
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ORG = process.env.GITHUB_AUDIT_ORG || 'SHO7852';
const EXCLUDE = (process.env.GITHUB_AUDIT_EXCLUDE || '').split(',').filter(Boolean);
const STALE_DAYS = parseInt(process.env.GITHUB_AUDIT_STALE_DAYS || '30', 10);
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '6896393048';

function runCmd(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    return `ERROR: ${e.message}`;
  }
}

function getRepos() {
  const output = runCmd(`gh api /users/${ORG}/repos --paginate --jq '.[] | select(.fork == false) | .name'`);
  return output.split('\n').filter(name => name && !EXCLUDE.includes(name));
}

function getRepoDetails(repo) {
  const details = runCmd(`gh api /repos/${ORG}/${repo}`);
  try {
    return JSON.parse(details);
  } catch {
    return null;
  }
}

function getOpenIssues(repo) {
  const output = runCmd(`gh api /repos/${ORG}/${repo}/issues --jq 'length'`);
  return parseInt(output, 10) || 0;
}

function getOpenPRs(repo) {
  const output = runCmd(`gh api /repos/${ORG}/${repo}/pulls --state open --jq 'length'`);
  return parseInt(output, 10) || 0;
}

function getBranches(repo) {
  const output = runCmd(`gh api /repos/${ORG}/${repo}/branches --paginate --jq '.[] | {name: .name, commit: .commit.sha, date: .commit.commit.author.date}'`);
  try {
    return output.split('\n').filter(Boolean).map(line => JSON.parse(line));
  } catch {
    return [];
  }
}

function isStale(dateStr, staleDays) {
  const branchDate = new Date(dateStr);
  const now = new Date();
  const diffDays = (now - branchDate) / (1000 * 60 * 60 * 24);
  return diffDays > staleDays;
}

function getSecurityAlerts(repo) {
  const output = runCmd(`gh api /repos/${ORG}/${repo}/dependabot/alerts --state open --jq 'length'`);
  return parseInt(output, 10) || 0;
}

async function main() {
  console.log(`[${new Date().toISOString()}] Starting repo audit for ${ORG}...`);
  
  const repos = getRepos();
  console.log(`Found ${repos.length} repos to audit`);
  
  const report = {
    timestamp: new Date().toISOString(),
    org: ORG,
    totalRepos: repos.length,
    repos: [],
    summary: {
      totalIssues: 0,
      totalPRs: 0,
      totalStaleBranches: 0,
      totalSecurityAlerts: 0,
      reposWithIssues: 0,
    }
  };
  
  for (const repo of repos) {
    console.log(`Auditing ${repo}...`);
    
    const details = getRepoDetails(repo);
    if (!details) continue;
    
    const openIssues = getOpenIssues(repo);
    const openPRs = getOpenPRs(repo);
    const branches = getBranches(repo);
    const staleBranches = branches.filter(b => isStale(b.date, STALE_DAYS));
    const securityAlerts = getSecurityAlerts(repo);
    
    const repoReport = {
      name: repo,
      url: details.html_url,
      description: details.description,
      stars: details.stargazers_count,
      forks: details.forks_count,
      sizeKB: details.size,
      lastPush: details.pushed_at,
      defaultBranch: details.default_branch,
      openIssues,
      openPRs,
      totalBranches: branches.length,
      staleBranches: staleBranches.map(b => b.name),
      securityAlerts,
    };
    
    report.repos.push(repoReport);
    report.summary.totalIssues += openIssues;
    report.summary.totalPRs += openPRs;
    report.summary.totalStaleBranches += staleBranches.length;
    report.summary.totalSecurityAlerts += securityAlerts;
    if (openIssues > 0 || openPRs > 0 || staleBranches.length > 0 || securityAlerts > 0) {
      report.summary.reposWithIssues++;
    }
  }
  
  // Generate Telegram message
  const message = formatTelegramMessage(report);
  
  // Send via Hermes (or save to file for cron to pick up)
  const outputPath = path.join('/tmp', `github-audit-${Date.now()}.json`);
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
  fs.writeFileSync('/tmp/github-audit-latest.json', JSON.stringify(report, null, 2));
  fs.writeFileSync('/tmp/github-audit-message.txt', message);
  
  console.log(`Report saved to ${outputPath}`);
  console.log('Telegram message:');
  console.log(message);
  
  return report;
}

function formatTelegramMessage(report) {
  const date = new Date(report.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  
  let msg = `📊 *GitHub Repo Audit — ${date} IST*

`;
  msg += `📁 *${report.org}* — ${report.totalRepos} repos scanned
`;
  msg += `⚠️ ${report.summary.reposWithIssues} repos need attention

`;
  
  msg += `📈 *Summary:*
`;
  msg += `  • Open Issues: ${report.summary.totalIssues}
`;
  msg += `  • Open PRs: ${report.summary.totalPRs}
`;
  msg += `  • Stale Branches: ${report.summary.totalStaleBranches}
`;
  msg += `  • Security Alerts: ${report.summary.totalSecurityAlerts}

`;
  
  const problemRepos = report.repos.filter(r => 
    r.openIssues > 0 || r.openPRs > 0 || r.staleBranches.length > 0 || r.securityAlerts > 0
  );
  
  if (problemRepos.length > 0) {
    msg += `🔍 *Repos Needing Attention:*
`;
    for (const repo of problemRepos) {
      msg += `
📦 *${repo.name}*
`;
      if (repo.openIssues > 0) msg += `  📋 Issues: ${repo.openIssues}
`;
      if (repo.openPRs > 0) msg += `  🔀 PRs: ${repo.openPRs}
`;
      if (repo.staleBranches.length > 0) msg += `  🌿 Stale: ${repo.staleBranches.join(', ')}
`;
      if (repo.securityAlerts > 0) msg += `  🔒 Alerts: ${repo.securityAlerts}
`;
    }
  } else {
    msg += `✅ All repos clean — no issues, PRs, stale branches, or security alerts
`;
  }
  
  msg += `
---
_Automated daily audit via Hermes cron_`;
  
  return msg;
}

main().catch(console.error);