#!/usr/bin/env bash
# Sobe/atualiza a mídia de reuniões na VPS. Rode dentro de infra/vps na VPS (ou via ssh do CI).
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "Falta o .env (copie de .env.example e preencha a partir do cofre)." >&2
  exit 1
fi
chmod 600 .env
mkdir -p recordings

# LiveKit e Egress não leem variáveis de ambiente no YAML: renderiza os modelos com o .env.
set -a
. ./.env
set +a
command -v envsubst >/dev/null || { echo "Instale o envsubst (apt install gettext-base)." >&2; exit 1; }
envsubst < livekit.yaml.tmpl > livekit.yaml
envsubst < egress.yaml.tmpl > egress.yaml
chmod 600 livekit.yaml egress.yaml

docker compose pull redis livekit egress caddy
docker compose build nexus-worker
docker compose up -d

# Prova de vida: a sinalização responde pelo domínio público.
for i in $(seq 1 20); do
  if curl -fsS "https://${MEET_DOMAIN}/health" >/dev/null 2>&1; then
    echo "ok: https://${MEET_DOMAIN} respondendo"
    docker compose ps
    exit 0
  fi
  sleep 3
done
echo "LiveKit não respondeu em https://${MEET_DOMAIN}/health" >&2
docker compose logs --tail=80 livekit caddy >&2
exit 1
