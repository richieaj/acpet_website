#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 22.04/24.04 server (AWS EC2 or Google Compute Engine).
# Run from the project folder after cloning:   sudo bash deploy/setup-server.sh
# Installs Docker, creates the content folders, and adds a daily database backup at 02:30.
set -euo pipefail

cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"

if ! command -v docker >/dev/null; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

# The app runs as uid 1000 inside the container; it must be able to write its content.
mkdir -p data public/wp-content public/_opt
chown -R 1000:1000 data public/wp-content public/_opt

# Let the login user run docker without sudo (takes effect at next login).
if [ -n "${SUDO_USER:-}" ]; then usermod -aG docker "$SUDO_USER"; fi

# A 1 GB swap file keeps small servers (1-2 GB RAM) from running out of memory during image builds.
if ! swapon --show | grep -q .; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

cat > /etc/cron.d/acpet-backup <<EOF
30 2 * * * root cd $APP_DIR && docker compose exec -T app npm run backup >> /var/log/acpet-backup.log 2>&1
EOF

if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
  if [ -n "${SUDO_USER:-}" ]; then chown "$SUDO_USER" .env; fi
  echo "Created .env from .env.example. Fill it in (see the Deployment guide in docs/, step 4) before starting the site."
fi

echo
echo "Done. Next: fill in .env, unpack the content file, then:  docker compose up -d --build"
