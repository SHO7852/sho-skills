#!/usr/bin/env python3
"""
GitHub Repo Audit Skill

Scans GitHub repositories and generates audit report.
"""
import os
import json
import sys
from datetime import datetime, timezone, timedelta
from typing import Dict, List, Any
import subprocess


def run_gh_cmd(args: List[str]) -> str:
    """Run gh CLI command and return stdout."""
    cmd = ["gh"] + args
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"gh command failed: {result.stderr}")
    return result.stdout.strip()


def get_repos(org: str = "") -> List[Dict[str, Any]]:
    """Get list of repositories for user/org."""
    if org:
        args = ["repo", "list", org, "--json", "name,owner,updatedAt,isPrivate,isFork,defaultBranchRef"]
    else:
        args = ["repo", "list", "--json", "name,owner,updatedAt,isPrivate,isFork,defaultBranchRef"]
    output = run_gh_cmd(args)
    return json.loads(output) if output else []


def get_repo_details(owner: str, repo: str) -> Dict[str, Any]:
    """Get detailed repo info including issues, branches."""
    issues_out = run_gh_cmd(["issue", "list", "--repo", f"{owner}/{repo}", "--state", "open", "--json", "number,title,createdAt"])
    issues = json.loads(issues_out) if issues_out else []
    
    branches_out = run_gh_cmd(["api", f"repos/{owner}/{repo}/branches", "--paginate", "--jq", ".[] | {name: .name, lastCommit: .commit.commit.author.date}"])
    branches = []
    for line in branches_out.split('\n'):
        if line.strip():
            branches.append(json.loads(line))
    
    return {
        "open_issues": len(issues),
        "issues": issues,
        "branches": branches
    }


def analyze_repo(owner: str, repo: str, default_branch: str) -> Dict[str, Any]:
    """Analyze a single repository."""
    details = get_repo_details(owner, repo)
    
    now = datetime.now(timezone.utc)
    stale_threshold = now - timedelta(days=30)
    inactive_threshold = now - timedelta(days=90)
    
    stale_branches = []
    for branch in details["branches"]:
        if branch.get("lastCommit"):
            try:
                last_commit = datetime.fromisoformat(branch["lastCommit"].replace('Z', '+00:00'))
                if last_commit < stale_threshold and branch["name"] != default_branch:
                    stale_branches.append(branch["name"])
            except:
                pass
    
    last_update = datetime.fromisoformat(details.get("updatedAt", now.isoformat()).replace('Z', '+00:00'))
    is_inactive = last_update < inactive_threshold
    
    return {
        "repo": f"{owner}/{repo}",
        "open_issues": details["open_issues"],
        "stale_branches": stale_branches,
        "stale_branch_count": len(stale_branches),
        "is_inactive": is_inactive,
        "last_update": last_update.isoformat(),
    }


def main():
    github_token = os.environ.get("GITHUB_TOKEN")
    org = os.environ.get("ORG", "")
    exclude_repos = json.loads(os.environ.get("EXCLUDE_REPOS", "[]"))
    
    if not github_token:
        print("ERROR: GITHUB_TOKEN not set", file=sys.stderr)
        sys.exit(1)
    
    os.environ["GH_TOKEN"] = github_token
    
    print(f"Auditing repos for {org or 'authenticated user'}...")
    
    repos = get_repos(org)
    print(f"Found {len(repos)} repositories")
    
    results = []
    for repo in repos:
        name = repo["name"]
        if name in exclude_repos:
            continue
        owner = repo["owner"]["login"]
        default_branch = repo.get("defaultBranchRef", {}).get("name", "main")
        
        try:
            analysis = analyze_repo(owner, name, default_branch)
            results.append(analysis)
            print(f"  OK {owner}/{name}")
        except Exception as e:
            print(f"  ERR {owner}/{name}: {e}", file=sys.stderr)
            results.append({
                "repo": f"{owner}/{name}",
                "error": str(e)
            })
    
    total_repos = len(results)
    total_issues = sum(r.get("open_issues", 0) for r in results)
    total_stale_branches = sum(r.get("stale_branch_count", 0) for r in results)
    inactive_repos = [r for r in results if r.get("is_inactive")]
    error_repos = [r for r in results if "error" in r]
    
    summary_lines = [
        f"# GitHub Repo Audit - {datetime.now().strftime('%Y-%m-%d %H:%M IST')}",
        f"",
        f"Total repos scanned: {total_repos}",
        f"Open issues: {total_issues}",
        f"Stale branches: {total_stale_branches}",
        f"Inactive repos (90+ days): {len(inactive_repos)}",
        f"Errors: {len(error_repos)}",
        f""
    ]
    
    if total_issues > 0:
        summary_lines.append("## Open Issues by Repo")
        for r in results:
            if r.get("open_issues", 0) > 0:
                summary_lines.append(f"- {r['repo']}: {r['open_issues']} issues")
        summary_lines.append("")
    
    if total_stale_branches > 0:
        summary_lines.append("## Stale Branches (30+ days, non-main)")
        for r in results:
            if r.get("stale_branch_count", 0) > 0:
                for branch in r.get("stale_branches", []):
                    summary_lines.append(f"- {r['repo']}: {branch}")
        summary_lines.append("")
    
    if inactive_repos:
        summary_lines.append("## Inactive Repos (90+ days)")
        for r in inactive_repos:
            summary_lines.append(f"- {r['repo']} - last update: {r['last_update'][:10]}")
        summary_lines.append("")
    
    if error_repos:
        summary_lines.append("## Errors")
        for r in error_repos:
            summary_lines.append(f"- {r['repo']}: {r['error']}")
        summary_lines.append("")
    
    summary = "\n".join(summary_lines)
    
    print("---SUMMARY---")
    print(summary)
    print("---DETAILS---")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
