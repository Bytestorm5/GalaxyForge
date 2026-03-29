#!/bin/bash
# Run this ON THE SERVER (as root) to install Docker and prep the deploy dir.
# ssh root@167.172.227.119 'bash -s' < deploy/server-init.sh
set -e

apt-get update -q
apt-get install -y ca-certificates curl gnupg git rsync

# Docker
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

mkdir -p /opt/galaxyforge
echo "Server ready. Run deploy.sh from your local machine."
