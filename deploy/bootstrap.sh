#!/bin/bash
# GalaxyForge server bootstrap — runs once on first boot.
# Server ONLY pulls pre-built images; it never builds anything.
set -euo pipefail

# Install Docker
curl -fsSL https://get.docker.com | sh

# Create deploy directory
mkdir -p /opt/galaxyforge

echo "Bootstrap complete. Waiting for first GitHub Actions deploy."
