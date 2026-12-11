# Worker do livecoach. Contexto de build = raiz do repositório (usa o motor em src/features/coach).
FROM node:22-slim
# o rtc-node (Rust) valida o TLS pelos certificados do sistema, que a imagem slim não traz;
# o ffmpeg grava a reunião (src/recorder.ts)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker/package.json worker/package-lock.json worker/
RUN cd worker && npm ci --no-audit --no-fund
COPY worker/ worker/
COPY src/features/coach/engine.ts src/features/coach/engine.ts
COPY src/features/playbooks/types.ts src/features/playbooks/types.ts
COPY src/features/meetings/recording-layout.ts src/features/meetings/recording-layout.ts
# o motor vem de fora do pacote do worker: sem isto o Node o carrega como CommonJS e perde os exports
RUN echo '{"type":"module"}' > /app/package.json
WORKDIR /app/worker
ENV NODE_ENV=production
# o @livekit/agents responde GET / na 8081 em modo start (200 saudável, 503 não)
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:8081/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "tsx", "src/main.ts", "start"]
