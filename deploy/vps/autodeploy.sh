#!/usr/bin/env bash
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$DEPLOY_DIR/.." && pwd)"
COMPOSE=(docker compose -f "$DEPLOY_DIR/docker-compose.vps.yml")

write_image() { printf 'GRC_IMAGE=%s\n' "$1" > "$DEPLOY_DIR/.env"; }

SHA="$(git -c safe.directory="$REPO_DIR" -C "$REPO_DIR" rev-parse HEAD)"
TAG="grc:${SHA:0:12}"
RUNNING="$(docker inspect grc-web --format '{{.Config.Image}}' 2>/dev/null || true)"

if [ "$RUNNING" = "$TAG" ]; then
  echo "grc-web already runs $TAG"
  write_image "$TAG"
  exit 0
fi

if [ "$(cat "$DEPLOY_DIR/.deploy-failed" 2>/dev/null)" = "$SHA" ]; then
  echo "${SHA:0:12} failed to deploy before; keeping ${RUNNING:-nothing} (delete deploy/.deploy-failed to retry)"
  write_image "${RUNNING:-$TAG}"
  exit 0
fi

echo "main is ${SHA:0:12}, running ${RUNNING:-nothing}: deploying"
GRC_IMAGE="$TAG" "${COMPOSE[@]}" build web
GRC_IMAGE="$TAG" "${COMPOSE[@]}" up -d web || echo "starting grc-web on $TAG failed" >&2

for _ in $(seq 1 30); do
  STATUS="$(docker inspect grc-web --format '{{.State.Health.Status}}' 2>/dev/null || true)"
  if [ "$STATUS" = "healthy" ]; then
    write_image "$TAG"
    rm -f "$DEPLOY_DIR/.deploy-failed"
    echo "deployed $TAG"
    exit 0
  fi
  sleep 5
done

echo "$SHA" > "$DEPLOY_DIR/.deploy-failed"
echo "grc-web did not become healthy on $TAG (last status: ${STATUS:-none})" >&2
if [ -n "$RUNNING" ]; then
  echo "rolling back to $RUNNING" >&2
  GRC_IMAGE="$RUNNING" "${COMPOSE[@]}" up -d web || echo "rollback of grc-web failed" >&2
  write_image "$RUNNING"
fi
exit 1
