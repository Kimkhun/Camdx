#!/usr/bin/env bash
set -euo pipefail

request=${SSH_ORIGINAL_COMMAND:-${1:-}}
revision=${request#env:}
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
compose_project=(sudo -n docker compose --project-name born-registered -f compose.yaml)
current_compose=("${compose_project[@]}" --env-file .env)
compose=("${current_compose[@]}")
candidate_env=
trap 'if [[ -n "$candidate_env" ]]; then rm -f -- "$candidate_env"; fi' EXIT

if [[ "$request" == env:* ]]; then
  candidate_env=$(mktemp "$HOME/.camdx-env.XXXXXX")
  cat > "$candidate_env"
  if ! grep -Eq '^[[:space:]]*(export[[:space:]]+)?[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=' "$candidate_env"; then
    echo 'LIGHTSAIL_ENV must contain the complete server .env file.' >&2
    exit 2
  fi
  compose=("${compose_project[@]}" --env-file "$candidate_env")
fi

git merge --ff-only "$revision"

if ! "${compose[@]}" config --quiet >/dev/null 2>&1; then
  echo 'Compose rejected the environment or configuration. Check LIGHTSAIL_ENV against .env.example.' >&2
  git reset --keep "$previous"
  exit 1
fi

# Stop existing services to leave room for sequential builds on the 512 MB VM.
"${current_compose[@]}" stop
if ! "${compose[@]}" build keygen || ! "${compose[@]}" build web; then
  echo 'Build failed. Restoring the earlier checkout and restarting existing containers.' >&2
  git reset --keep "$previous"
  "${current_compose[@]}" start
  exit 1
fi

"${compose[@]}" up -d --no-build --wait --wait-timeout 180
curl --fail --silent --show-error --retry 10 --retry-delay 2 --retry-all-errors \
  --max-time 5 --output /dev/null http://127.0.0.1:8088/api/registry/public/statistics
if [[ -n "$candidate_env" ]]; then
  mv -- "$candidate_env" .env
  candidate_env=
fi
echo "Deployed $revision"
