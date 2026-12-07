# github-repo-audit

```bash
# Install dependencies
npm install -g @github/cli  # or use Composio tools
```

## Development

```bash
# Test locally
export GITHUB_AUDIT_ORG=SHO7852
export GITHUB_AUDIT_STALE_DAYS=30
node index.js
```

## Cron Setup

```bash
# Via Hermes cronjob_manage
cronjob_manage create --name github-repo-audit-daily \
  --schedule "0 7 * * *" \
  --timezone "Asia/Kolkata" \
  --command "hermes skill run github-repo-audit"
```