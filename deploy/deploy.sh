#!/bin/bash
# Run from your local machine to deploy to the droplet via rsync+SSH
# Usage: bash deploy/deploy.sh [server_ip]
set -e

SERVER="${1:-167.172.227.119}"
REMOTE_DIR="/opt/galaxyforge"

echo "==> Syncing code to $SERVER..."
rsync -avz --exclude='.git' --exclude='node_modules' --exclude='__pycache__' \
    --exclude='*.pyc' --exclude='.next' --exclude='venv' --exclude='api_venv' \
    ./ root@$SERVER:$REMOTE_DIR/

echo "==> Building and restarting containers..."
ssh root@$SERVER "cd $REMOTE_DIR && docker compose -f deploy/docker-compose.yml up -d --build"

echo "==> Done. App running at http://$SERVER"
