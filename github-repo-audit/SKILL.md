---
name: github-repo-audit
description: Scans GitHub repos for uncommitted changes, open issues, stale branches, and security alerts. Runs daily via cron.
category: devops
version: 1.0.0
---

# GitHub Repo Audit Skill

Scans all repos in the authenticated user's account/organization and reports:
- Uncommitted/pushed changes (via branch comparison)
- Open issues and PRs
- Stale branches (no commits in 30+ days)
- Security alerts (Dependabot)
- Repo metadata (stars, forks, size, last push)

## Configuration

Set via environment variables or skill config:
- GITHUB_AUDIT_ORG - optional org name (defaults to authenticated user)
- GITHUB_AUDIT_EXCLUDE - comma-separated repo names to skip
- GITHUB_AUDIT_STALE_DAYS - days before branch considered stale (default: 30)
- TELEGRAM_CHAT_ID - where to send summary (required for cron)

## Usage

```bash
# Direct execution
hermes skill run github-repo-audit

# Via cron (configured separately)
# Runs daily at 7 AM IST
```

## Output

Sends a formatted Telegram message with:
- Summary stats across all repos
- Repos with uncommitted changes
- Open issues/PRs count per repo
- Stale branches list
- Security alerts

## Dependencies

- GitHub CLI (gh) or Composio GitHub tools
- Hermes cronjob_manage for scheduling
- Telegram delivery via Hermes default channel