# github-repo-audit

Scans GitHub repositories for:
- Open issues
- Stale branches (30+ days no commits)
- Inactive repos (90+ days no updates)
- Errors during scan

## Schedule
Runs daily at 7:00 AM IST via Hermes cron.

## Inputs
- `GITHUB_TOKEN` - GitHub PAT with repo scope
- `ORG` - GitHub org/username (optional)
- `EXCLUDE_REPOS` - JSON array of repo names to skip

## Output
Markdown summary to Telegram Home channel.