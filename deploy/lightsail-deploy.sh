#!/usr/bin/env bash
set -euo pipefail

revision=${SSH_ORIGINAL_COMMAND:-${1:-}}
if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Expected the 40-character commit SHA validated by GitHub Actions.' >&2
  exit 2
fi

cd "$HOME/Camdx"
exec 9>"$HOME/.camdx-deploy.lock"
flock --exclusive --timeout 300 9

if [[ "$(git branch --show-current)" != main || -n "$(git status --porcelain)" ]]; then
  echo 'Deployment requires a clean main checkout in ~/Camdx.' >&2
  exit 1
fi

git fetch origin main
if [[ "$(git rev-parse FETCH_HEAD)" != "$revision" ]]; then
  echo "Skipping $revision because origin/main now points to a newer revision."
  exit 0
fi

previous=$(git rev-parse HEAD)
compose=(sudo -n docker compose --env-file .env)
git merge --ff-only "$revision"

if ! "${compose[@]}" config --quiet; then
  git reset --keep "$previous"
  exit 1
fi

# Stop existing services to leave room for sequential builds on the 512 MB VM.
"${compose[@]}" stop
if ! "${compose[@]}" build keygen || ! "${compose[@]}" build web; then
  echo 'Build failed. Restoring the earlier checkout and restarting existing containers.' >&2
  git reset --keep "$previous"
  "${compose[@]}" start
  exit 1
fi

"${compose[@]}" up -d --no-build --wait --wait-timeout 180
curl --fail --silent --show-error --retry 10 --retry-delay 2 --retry-all-errors \
  --max-time 5 --output /dev/null http://127.0.0.1:8088/api/registry/public/statistics
echo "Deployed $revision"
