#!/usr/bin/env bash
# Einmalige Grundeinrichtung des Servers (Ubuntu 24.04 LTS), als root ausfuehren.
# Idempotent: darf mehrfach laufen.
#   sudo ./bootstrap-server.sh <betriebsbenutzer>
set -euo pipefail

BENUTZER="${1:?Betriebsbenutzer angeben, z. B. rebell}"
export DEBIAN_FRONTEND=noninteractive

echo "== Pakete und automatische Sicherheits-Updates"
apt-get update -q
apt-get install -y -q unattended-upgrades apt-listchanges fail2ban ufw ca-certificates curl gnupg age gettext-base jq
cat >/etc/apt/apt.conf.d/52rebell-unattended <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
CONF
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF

echo "== Docker Engine aus dem offiziellen Repository"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    >/etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
cat >/etc/docker/daemon.json <<'CONF'
{ "log-driver": "local", "log-opts": { "max-size": "20m", "max-file": "5" }, "live-restore": true }
CONF
systemctl restart docker

echo "== SOPS"
if ! command -v sops >/dev/null; then
  SOPS_VERSION="v3.10.2"   # vor dem Ausrollen aktuelle Version pruefen
  curl -fsSL -o /usr/local/bin/sops "https://github.com/getsops/sops/releases/download/${SOPS_VERSION}/sops-${SOPS_VERSION}.linux.amd64"
  chmod +x /usr/local/bin/sops
fi

echo "== Betriebsbenutzer ${BENUTZER}"
id "$BENUTZER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$BENUTZER"
usermod -aG docker,sudo "$BENUTZER"
install -d -m 0755 -o "$BENUTZER" -g "$BENUTZER" /opt/rebell /var/lib/rebell /var/lib/rebell/metrics

echo "== SSH: nur Schluessel, kein root-Login mit Passwort"
cat >/etc/ssh/sshd_config.d/10-rebell.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
MaxAuthTries 3
CONF
systemctl reload ssh

echo "== Firewall (zusaetzlich zur Hetzner Firewall in der Console)"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
# Hinweis: Docker veroeffentlicht Ports an ufw vorbei. Darum binden alle internen
# Dienste in compose.yaml an 127.0.0.1; massgebend ist die Hetzner Firewall.

echo "== fail2ban fuer SSH"
systemctl enable --now fail2ban

echo "Fertig. Weiter mit «scripts/deploy.sh alle» als ${BENUTZER}."
