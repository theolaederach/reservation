#!/usr/bin/env bash
# Post the report of the Claude review, and fail when no review took place.
#
# Environment:
# REPORT: JSON report of the review.
# CONCLUSION: result of the review step, empty when the action skipped itself.
# PR_NUMBER, HEAD_SHA, GH_REPO, GH_TOKEN: pull request to comment.
set -euo pipefail

# The action refuses to run on a pull request that changes its workflow, and on forks
if [[ -z "${CONCLUSION:-}" ]]; then
  echo "::warning::Claude did not run, so this pull request was not reviewed."
  exit 0
fi

if ! jq -e '.files_reviewed and .findings and .summary' <<<"${REPORT:-}" >/dev/null 2>&1; then
  echo "::error::Claude returned no report, so this pull request was not reviewed."
  exit 1
fi

changed="$(gh api --paginate "repos/$GH_REPO/pulls/$PR_NUMBER/files" --jq '.[].filename' | jq -R . | jq -s .)"
read_count="$(jq --argjson changed "$changed" '[.files_reviewed[] | select(IN($changed[]))] | unique | length' <<<"$REPORT")"
if [[ "$read_count" -eq 0 ]]; then
  echo "::error::Claude read none of the changed files, so this pull request was not reviewed."
  exit 1
fi

# shellcheck disable=SC2016 # the dollar signs belong to jq
body="$(jq -r --argjson changed "$changed" --arg sha "$HEAD_SHA" '
  (.files_reviewed | map(select(IN($changed[]))) | unique) as $read
  | ($changed - $read) as $unread
  | "## Claude review\n\n\(.summary)\n\n"
  + (if (.findings | length) == 0 then "No problem found.\n"
     else "### Problems\n\n" + (.findings | map("- **\(.severity)** `\(.file):\(.line)`: \(.problem)") | join("\n")) + "\n" end)
  + "\n<details><summary>Files read: \($read | length) of \($changed | length)</summary>\n\n"
  + ($read | map("- `\(.)`") | join("\n"))
  + (if ($unread | length) > 0 then "\n\nNot read:\n\n" + ($unread | map("- `\(.)`") | join("\n")) else "" end)
  + "\n\n</details>\n\nCommit \($sha)"
' <<<"$REPORT")"

# A new push updates the report instead of adding another one
gh pr comment "$PR_NUMBER" --edit-last --create-if-none --body-file - <<<"$body"
