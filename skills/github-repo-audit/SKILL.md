---
name: github-repo-audit
category: devops
description: Scans GitHub repos for uncommitted changes, open issues, stale branches, and generates a summary report
version: 1.0.0
trigger:
  type: cron
  schedule: "0 7 * * *"
  timezone: "Asia/Kolkata"
inputs:
  github_token:
    type: string
    required: true
    description: GitHub PAT with repo scope
  org:
    type: string
    required: false
    default: ""
    description: GitHub org/username (empty = authenticated user)
  exclude_repos:
    type: array
    items:
      type: string
    default: []
    description: Repo names to skip
outputs:
  summary:
    type: string
    description: Markdown summary for Telegram
  details_json:
    type: object
    description: Full audit data
---

# github-repo-audit Skill

Scans all repositories for a GitHub user/org and reports:
- Uncommitted/pushed changes (via branch comparison)
- Open issues count
- Stale branches (no commits in 30+ days)
- Repos with no recent activity (90+ days)

## Usage

```yaml
- skill: github-repo-audit
  inputs:
    github_token: ${GITHUB_TOKEN}
    org: SHO7852
```

## Output

Markdown summary sent to Telegram Home channel.