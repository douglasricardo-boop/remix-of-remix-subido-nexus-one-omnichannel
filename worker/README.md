# nexus-worker (livecoach)

Agente LiveKit (Node, `@livekit/agents` 1.9) que entra em toda sala `nx-*` do Nexus One:

1. Assina o áudio de cada participante e transcreve em streaming (Deepgram Nova-3, `language: multi`).
2. Publica a legenda na sala (`lk.transcription`, com `lk.participant_identity` de quem falou) e grava
   a transcrição em `/api/agent/meeting` (`action: transcript`) a cada 2 s.
3. Roda o motor do coach (`src/features/coach/engine.ts`, o mesmo testado no vitest do app):
   gatilhos por palavra-chave (< 1 s) e LLM rápido a cada ~10 s.
4. Manda as dicas e o checklist por data channel **só para a identidade do vendedor** (tópico `coach`)
   e grava cada dica em `coach_tips` (reserva para a tela e revisão do gestor).

Rodar local (com um LiveKit `--dev`): `npm ci && LIVEKIT_URL=ws://127.0.0.1:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret DEEPGRAM_API_KEY=… NEXUS_URL=… NEXUS_AGENT_SECRET=… npm run dev`.

Sem `DEEPGRAM_API_KEY` a transcrição usa o **LiveKit Inference** (`deepgram/nova-3`, cobrado na conta
LiveKit). Sem `ANTHROPIC_API_KEY`/`OPENAI_API_KEY` as dicas por IA vêm de `/api/agent/meeting`
(`action: coach`), pelo provedor da conta ou pelo gateway do workspace. Uma mesma dica da IA só se
repete depois de 2 minutos.

## Saúde

- **Sinal de vida:** o processo principal manda `action: heartbeat` para `/api/agent/meeting` a cada 60 s
  (instância = `HOSTNAME`). Passou de 3 minutos sem sinal, o pg_cron (`nexus-health`, função
  `public.check_service_heartbeats`) abre alerta em `platform_alerts`, mostra em `/api/health`
  (`services["livecoach-worker"].age_s` e `degraded: true`) e manda e-mail para `platform:alert_email`
  quando o Vault também tem `platform:resend_api_key` (remetente opcional em `platform:alert_from`).
  Quando volta, o alerta fecha sozinho e sai outro e-mail. Worker aposentado: apague as linhas dele em
  `service_heartbeats`, senão o alerta fica aberto.
- **HTTP do framework:** em produção (`start`) o `@livekit/agents` sobe um servidor na porta **8081**:
  `GET /` responde 200 quando o worker está saudável e 503 quando não (o `HEALTHCHECK` do
  `Dockerfile` usa esta rota); `GET /worker` devolve o estado em JSON. Em `dev` a porta é aleatória.
  O framework não tem rota `/health`: aponte o monitor externo para `/`.

Produção: **LiveKit Cloud Agents** (agente `CA_2c8iVokXuuVF`, região `us-east`, id em `livekit.toml`).
Publicar uma versão nova: `LIVEKIT_URL=… LIVEKIT_API_KEY=… LIVEKIT_API_SECRET=… NEXUS_AGENT_SECRET=… ./worker/deploy-cloud.sh`.
Status e logs: `lk agent status` e `lk agent logs` de dentro de `worker/`. Alternativa self-hosted: `infra/vps/docker-compose.yml`.
Não roda no Lovable.
