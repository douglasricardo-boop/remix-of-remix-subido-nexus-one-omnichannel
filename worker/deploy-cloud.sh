#!/usr/bin/env bash
# Publica o worker no LiveKit Cloud Agents. O LiveKit monta a imagem a partir de UMA pasta com o
# Dockerfile na raiz; o worker usa o motor do app (src/features/coach), então a pasta é montada aqui.
# Uso: LIVEKIT_URL=wss://… LIVEKIT_API_KEY=… LIVEKIT_API_SECRET=… NEXUS_AGENT_SECRET=… ./worker/deploy-cloud.sh
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
: "${LIVEKIT_URL:?}" "${LIVEKIT_API_KEY:?}" "${LIVEKIT_API_SECRET:?}" "${NEXUS_AGENT_SECRET:?}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/worker" "$stage/src/features/coach" "$stage/src/features/playbooks"
cp -R "$root/worker/src" "$root/worker/package.json" "$root/worker/package-lock.json" "$root/worker/tsconfig.json" "$stage/worker/"
cp "$root/src/features/coach/engine.ts" "$stage/src/features/coach/"
cp "$root/src/features/playbooks/types.ts" "$stage/src/features/playbooks/"
mkdir -p "$stage/src/features/meetings"
cp "$root/src/features/meetings/recording-layout.ts" "$stage/src/features/meetings/"
cp "$root/worker/Dockerfile" "$stage/Dockerfile"
# o lk só reconhece a pasta como projeto de agente com package.json + lock na raiz
cp "$root/worker/package.json" "$root/worker/package-lock.json" "$stage/"
[ -f "$root/worker/livekit.toml" ] && cp "$root/worker/livekit.toml" "$stage/livekit.toml"

# arquivo fora da pasta enviada; uma variável por linha (a lista por vírgula do lk mistura os valores)
secrets_file="$(mktemp)"
trap 'rm -rf "$stage" "$secrets_file"' EXIT
{
  echo "NEXUS_AGENT_SECRET=$NEXUS_AGENT_SECRET"
  echo "NEXUS_URL=${NEXUS_URL:-https://nexus-one-omnichannel.lovable.app}"
  [ -n "${DEEPGRAM_API_KEY:-}" ] && echo "DEEPGRAM_API_KEY=$DEEPGRAM_API_KEY"
  true
} >"$secrets_file"

# roda de dentro da pasta montada para o lk não ler o .env do app
cd "$stage"
if [ -f livekit.toml ]; then
  lk agent update-secrets --secrets-file "$secrets_file" .
  lk agent deploy --secrets-file "$secrets_file" .
else
  lk agent create --region "${LIVEKIT_AGENT_REGION:-us-east}" --secrets-file "$secrets_file" .
  cp livekit.toml "$root/worker/livekit.toml" # guarda o id do agente para os próximos deploys
fi
