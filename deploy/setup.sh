#!/bin/bash
# GalaxyForge server bootstrap script
# Run once on a fresh Ubuntu 24.04 droplet as root:
#   curl -sL https://raw.githubusercontent.com/your-repo/main/deploy/setup.sh | bash

set -e

echo "==> Installing Docker..."
apt-get update -q
apt-get install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -q
apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
systemctl enable --now docker

echo "==> Installing Git..."
apt-get install -y git

echo "==> Cloning GalaxyForge..."
git clone https://github.com/bytestorm/GalaxyForge /opt/galaxyforge
cd /opt/galaxyforge

echo "==> Copying .env..."
cp deploy/.env.example deploy/.env
echo ""
echo "⚠️  Edit deploy/.env now — add your MONGO_URI and SECRET_KEY:"
echo "    nano /opt/galaxyforge/deploy/.env"
echo ""
echo "Then start the stack with:"
echo "    cd /opt/galaxyforge && docker compose -f deploy/docker-compose.yml up -d"
