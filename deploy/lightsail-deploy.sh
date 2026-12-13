#!/usr/bin/env bash
set -euo pipefail

request=${SSH_ORIGINAL_COMMAND:-${1:-}}
if [[ ! "$request" =~ ^registry-env:([0-9a-f]{40}):(sha256:[0-9a-f]{64}):(sha256:[0-9a-f]{64})$ ]]; then
  echo 'Expected a registry deployment request with a commit SHA and two image digests.' >&2
  exit 2
fi

revision=${BASH_REMATCH[1]}
app_image="ghcr.io/kimkhun/camdx-app@${BASH_REMATCH[2]}"
web_image="ghcr.io/kimkhun/camdx-web@${BASH_REMATCH[3]}"

cd "$HOME/Camdx"
exec 9>"$HOME/.camdx-deploy.lock"
echo 'Checking deploy lock'
flock --exclusive --timeout 300 9

if [[ "$(git branch --show-current)" != main || -n "$(git status --porcelain)" ]]; then
  echo 'Deployment requires a clean main checkout in ~/Camdx.' >&2
  exit 1
fi

echo 'Checking the requested revision against origin/main'
git fetch origin main
if [[ "$(git rev-parse FETCH_HEAD)" != "$revision" ]]; then
  echo "Skipping $revision because origin/main now points to a newer revision."
  exit 0
fi

umask 077
if ! IFS= read -r registry_user || ! IFS= read -r registry_token ||
   [[ -z "$registry_user" || -z "$registry_token" ]]; then
  echo 'GitHub Container Registry credentials are missing from the deployment request.' >&2
  exit 1
fi

docker_config=$(mktemp -d "$HOME/.camdx-docker.XXXXXX")
trap 'rm -rf -- "$docker_config"' EXIT
candidate_env=$(mktemp "$HOME/.camdx-env.XXXXXX")
trap 'rm -rf -- "$docker_config"; rm -f -- "$candidate_env"' EXIT
cat > "$candidate_env"
if ! grep -Eq '^[[:space:]]*(export[[:space:]]+)?[A-Za-z_][A-Za-z0-9_]*[[:space:]]*=' "$candidate_env"; then
  echo 'LIGHTSAIL_ENV must contain the complete server .env file.' >&2
  exit 1
fi
printf '\nCAMDX_APP_IMAGE=%s\nCAMDX_WEB_IMAGE=%s\n' "$app_image" "$web_image" >> "$candidate_env"
unset CAMDX_APP_IMAGE CAMDX_WEB_IMAGE

docker_cmd=(sudo -n docker --config "$docker_config")
compose_project=("${docker_cmd[@]}" compose --project-name born-registered -f compose.yaml)
compose=("${compose_project[@]}" --env-file "$candidate_env")
current_compose=("${compose_project[@]}" --env-file .env)

echo 'Authenticating to GitHub Container Registry'
printf '%s\n' "$registry_token" | "${docker_cmd[@]}" login ghcr.io --username "$registry_user" --password-stdin
unset registry_token

previous=$(git rev-parse HEAD)
git merge --ff-only "$revision"

if ! "${compose[@]}" config --quiet >/dev/null 2>&1; then
  echo 'Compose rejected the environment or configuration. Check LIGHTSAIL_ENV against .env.example.' >&2
  git reset --keep "$previous"
  exit 1
fi

echo 'Pulling the published backend and frontend images'
if ! "${compose[@]}" pull --policy missing keygen web; then
  echo 'Could not pull the published images. The running containers were left in place.' >&2
  git reset --keep "$previous"
  exit 1
fi

echo 'Applying Compose changes and waiting for services'
if ! "${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 180 ||
   ! curl --fail --silent --show-error --retry 10 --retry-delay 2 --retry-all-errors \
     --max-time 5 --output /dev/null http://127.0.0.1:8088/api/registry/public/statistics ||
   ! mv -- "$candidate_env" .env; then
  echo 'Deployment failed. Restoring the earlier checkout and containers.' >&2
  git reset --keep "$previous"
  "${current_compose[@]}" up -d --no-build --pull never --wait --wait-timeout 180 || true
  exit 1
fi

echo "Deployed $revision"
