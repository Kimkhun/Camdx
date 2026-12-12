#!/usr/bin/env bash
set -euo pipefail

request=${SSH_ORIGINAL_COMMAND:-${1:-}}
mode=build
with_env=false

case "$request" in
  load-images:*)
    mode=load-images
    revision=${request#load-images:}
    ;;
  prebuilt-env:*)
    mode=prebuilt
    with_env=true
    revision=${request#prebuilt-env:}
    ;;
  prebuilt:*)
    mode=prebuilt
    revision=${request#prebuilt:}
    ;;
  env:*)
    with_env=true
    revision=${request#env:}
    ;;
  *)
    revision=$request
    ;;
esac

if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Expected the 40-character commit SHA validated by GitHub Actions.' >&2
  exit 2
fi

cd "$HOME/Camdx"
exec 9>"$HOME/.camdx-deploy.lock"
echo "Checking deploy lock for $mode"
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

docker_cmd=()
if sudo -n docker info >/dev/null 2>&1; then
  docker_cmd=(sudo -n docker)
elif docker info >/dev/null 2>&1; then
  docker_cmd=(docker)
fi

restore_rollback_images() {
  [[ ${#docker_cmd[@]} -gt 0 ]] || return 0
  "${docker_cmd[@]}" tag born-registered-app:rollback born-registered-app:latest >/dev/null 2>&1 || true
  "${docker_cmd[@]}" tag born-registered-web:rollback born-registered-web:latest >/dev/null 2>&1 || true
  "${docker_cmd[@]}" rmi born-registered-app:rollback born-registered-web:rollback >/dev/null 2>&1 || true
}

compose_project=(sudo -n docker compose --project-name born-registered -f compose.yaml)
current_compose=("${compose_project[@]}" --env-file .env)

if [[ "$mode" == load-images ]]; then
  if [[ ${#docker_cmd[@]} -eq 0 ]]; then
    echo 'Docker daemon access for image loading is unavailable for this user.' >&2
    exit 3
  fi

  "${docker_cmd[@]}" tag born-registered-app:latest born-registered-app:rollback >/dev/null 2>&1 || true
  "${docker_cmd[@]}" tag born-registered-web:latest born-registered-web:rollback >/dev/null 2>&1 || true

  echo 'Loading prebuilt images. Existing containers will keep running.'
  if ! gzip -dc | "${docker_cmd[@]}" load; then
    echo 'Failed to load prebuilt Docker images; restoring previous image tags.' >&2
    restore_rollback_images
    exit 1
  fi
  exit 0
fi

previous=$(git rev-parse HEAD)
compose=("${current_compose[@]}")
candidate_env=
trap 'if [[ -n "$candidate_env" ]]; then rm -f -- "$candidate_env"; fi' EXIT

if [[ "$with_env" == true ]]; then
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
  if [[ "$mode" == prebuilt ]]; then
    restore_rollback_images
  fi
  exit 1
fi

if [[ "$mode" == prebuilt ]]; then
  echo 'Applying Compose changes and waiting for services'
  if ! "${compose[@]}" up -d --no-build --wait --wait-timeout 180 ||
     ! curl --fail --silent --show-error --retry 10 --retry-delay 2 --retry-all-errors \
       --max-time 5 --output /dev/null http://127.0.0.1:8088/api/registry/public/statistics; then
    echo 'Prebuilt deployment failed. Restoring the earlier checkout and containers.' >&2
    git reset --keep "$previous"
    restore_rollback_images
    "${current_compose[@]}" up -d --no-build --wait --wait-timeout 180 || true
    exit 1
  fi

  if [[ ${#docker_cmd[@]} -gt 0 ]]; then
    "${docker_cmd[@]}" rmi born-registered-app:rollback born-registered-web:rollback >/dev/null 2>&1 || true
    "${docker_cmd[@]}" image prune -f >/dev/null 2>&1 || true
  fi
else
  # Fallback path when prebuilt images were not loaded: stop services to leave room for sequential builds on 512 MB.
  echo 'Building on the server. Stopping services to free memory.'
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
fi

if [[ -n "$candidate_env" ]]; then
  mv -- "$candidate_env" .env
  candidate_env=
fi
echo "Deployed $revision"
