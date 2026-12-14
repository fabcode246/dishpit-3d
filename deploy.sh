#!/usr/bin/env bash
# Publish the static build to Cloudflare Pages.
#
# There is no server: the page, style.css, src/ and vendor/three.module.js are
# all a browser needs.  This stages just those into .deploy/ and uploads it.
#
#   ./deploy.sh                      first run: creates the project (asks you to log in)
#   ./deploy.sh --branch main        deploy as a production build
#
# Needs a Cloudflare account: `npx wrangler login` once, or set CLOUDFLARE_API_TOKEN.
set -euo pipefail
cd "$(dirname "$0")"

OUT=.deploy
rm -rf "$OUT"
mkdir -p "$OUT"

# Only what the browser asks for.  No tests, tools, screenshots or serve.sh.
rsync -a index.html style.css _headers src vendor "$OUT"/
printf 'staged %s\n' "$(du -sh "$OUT" | cut -f1)"

exec npx --yes wrangler@latest pages deploy "$OUT" \
  --project-name=dishpit-3d \
  --commit-dirty=true \
  "$@"
