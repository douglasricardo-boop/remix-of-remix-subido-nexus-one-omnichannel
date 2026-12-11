# VPS de reuniões do Nexus One (LiveKit + livecoach)

Esta pasta sobe a **sala de reunião própria** do Nexus One: servidor LiveKit (vídeo), Egress
(gravação), Redis, o **worker do livecoach** (transcrição + dicas) e o Caddy (HTTPS). Telefonia
(Zadarma) **não** passa por aqui.

> Fronteira: Nexus One é produto da Viver de IA. A VPS, o domínio e as chaves são da VIA.
> Use uma VPS e uma conta Zadarma do próprio cliente, nunca as de outro cliente ou pessoais.

## 1. Máquina

| Uso | Tamanho |
|---|---|
| Até ~15 reuniões simultâneas de 2–4 pessoas, com transcrição e coach | 4 vCPU / 16 GB (ex.: Hostinger KVM 4, São Paulo) |
| Gravação em vídeo composto em escala | Egress numa segunda VPS (≈ 2 vCPU por gravação simultânea) |

Ubuntu 24.04, Docker + Compose, `gettext-base` (envsubst), SSH só por chave.

## 2. Rede e DNS

1. Registro **A** `meet.viverdeia.ai` → IP da VPS (sem proxy da Cloudflare: WebRTC não passa por ele).
2. Firewall (ufw), só estas portas:
   - `80/tcp`, `443/tcp` — Caddy (HTTPS e sinalização wss)
   - `7881/tcp` — WebRTC por TCP (fallback)
   - `50000-60000/udp` — mídia WebRTC
   - `3478/udp`, `5349/tcp` — TURN embutido (quem está atrás de firewall corporativo)
   - `22/tcp` — SSH (restrito ao IP da equipe, se possível)

## 3. Subir

```bash
git clone https://github.com/MindOpsTeam/nexus-one.git && cd nexus-one/infra/vps
cp .env.example .env && chmod 600 .env   # preencha a partir do cofre
./deploy.sh                               # renderiza os YAML, sobe e testa https://MEET_DOMAIN/health
```

Valores do `.env`:
- `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`: gere (`openssl rand -hex 16` / `openssl rand -base64 32`).
- `DEEPGRAM_API_KEY`: chave Deepgram da VIA (transcrição Nova-3 multilíngue).
- `ANTHROPIC_API_KEY` ou `OPENAI_API_KEY`: LLM rápido do coach (Haiku / GPT mini).
- `NEXUS_AGENT_SECRET`: valor do Vault `platform:agent_secret` do projeto Supabase do Nexus
  (`select public.agent_secret()` como service role). É o que autentica o worker em `/api/agent/meeting`.

## 4. Ligar no Nexus

Ajustes › Integrações › **LiveKit**:
- URL: `wss://meet.viverdeia.ai`
- API key / API secret: os mesmos do `.env`
- Gravação: “Só áudio” (padrão), “Vídeo composto” ou “Não gravar”

“Salvar e testar” chama `ListRooms`. O webhook do servidor já aponta para
`https://nexus-one-omnichannel.lovable.app/api/public/livekit` (ver `livekit.yaml.tmpl`), e o Nexus
confere a assinatura com o API secret da conta dona da sala.

## 5. Teste de ponta a ponta

1. Ajustes › Playbooks → “Usar o modelo” e salvar.
2. Ficha de um contato de teste → **Iniciar reunião** (o link do convidado vai para a área de transferência).
3. Abra o link do convidado em outra janela anônima, aceite o aviso de gravação e entre.
4. Fale “achei caro” pelo convidado → o vendedor vê a dica **Objeção: Está caro** no painel do coach
   em menos de 1 s; o convidado não vê nada.
5. Pergunte “qual o orçamento?” pelo vendedor → o item “Perguntar sobre orçamento” sai do checklist.
6. **Encerrar para todos** → em ~1 min a reunião mostra ata, próximos passos (viram tarefas), nota
   pela rubrica e a qualificação BANT gravada no negócio.

Capacidade: `lk load-test --url wss://meet.viverdeia.ai --api-key … --api-secret … --room teste --video-publishers 4 --subscribers 4`.

## 6. Operação

- Logs: `docker compose logs -f livekit nexus-worker`.
- Rotacionar chave: troque no cofre, no `.env` e em Ajustes › Integrações, depois `./deploy.sh`.
  (Chave trocada só de um lado = “liga mas não fala”.)
- Se a VPS cair, as reuniões param com aviso na sala; ligações e IA de voz (Zadarma) seguem normais.
- Gravações sem S3 ficam em `./recordings`. Para mandar ao Storage do Supabase, preencha o bloco
  `s3` em `egress.yaml.tmpl` com as credenciais S3 do projeto e rode `./deploy.sh`.
