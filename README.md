<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

# Nexus One

Central de atendimento e vendas: caixa única de WhatsApp oficial, Instagram, Messenger, Telegram,
redes sociais, chat do site e e-mail, com um agente de IA por canal, funil de vendas, contatos, agenda,
campanhas de e-mail e de WhatsApp e central de ligações. Uma chave só (Zernio) conecta as mensagens,
as redes, todas as contas de anúncio e a agenda do Google ou da Microsoft.

- App publicado: https://nexus-one-omnichannel.lovable.app
- Repositório: https://github.com/viverdeia-solucoes/subido-nexus (versão Subido; antes MindOpsTeam/nexus-one)
- Projeto Lovable: `a3428d01-5861-4fe2-900b-de2f8b41d7d2` · Supabase (Lovable Cloud): `imxzoctbafmtgwtttcsq`
- Fluxo: **git-first**. O código é escrito e commitado aqui; o Lovable só publica (front por publish,
  edge functions por deploy). Nunca peça ao agente do Lovable para escrever código.

## O que faz

- **Caixa única de atendimento**: WhatsApp oficial, Instagram, Messenger, Telegram, TikTok, X e as outras
  redes pela Zernio, chat do site e e-mail, com fila, atribuição, notas internas e respostas prontas.
  Alternativas ao WhatsApp pela Zernio: API da Meta direta e QR Code pela Evolution (não oficial).
- **Central "Tudo pela Zernio"** (Canais): com a chave salva, o Nexus confere na Zernio o que já está
  conectado (mensagens, redes, anúncios e agenda/e-mail) e oferece um botão para cada opção que falta;
  o cadastro e o login de cada rede, do Google e da Microsoft são feitos na própria Zernio.
- **Agentes de IA por canal**: cada canal tem o agente que o atende; base de conhecimento (RAG),
  transcrição de áudio e passagem para humano.
- **Campanhas**: e-mail marketing com "Escrever com IA" e campanhas de WhatsApp com modelo aprovado,
  agendadas; automação de comentário e story do Instagram para DM.
- **Ligações**: números, ramais, URA e gravação pela Zadarma; agente de voz pela ElevenLabs.
- **Origem de cada lead e retorno da campanha**: toda entrada grava primeiro e último toque (anúncio,
  UTM, canal); o selo de origem aparece na conversa e no contato, e o Painel e "Origem dos leads"
  mostram qual campanha trouxe venda.
- **Vendas**: funil com etapas, negócios com itens do catálogo, previsão ponderada, propostas e metas.
- **IA**: classifica cada lead (quente, morno, frio) e sugere o próximo passo. A Nexa conduz a
  configuração no primeiro acesso.
- **Captação**: formulários públicos com prova de consentimento (LGPD), links de agendamento que
  respeitam a agenda Google/Microsoft de quem atende, chat do site e leads dos anúncios da Meta.
- **Ajuda**: Central de ajuda (`/central-de-ajuda`) com busca, perguntas frequentes e guias por tarefa.
- **Gestão**: Painel (tela inicial), relatórios, qualidade do atendimento, equipe e papéis.

## O que não faz (e limites)

- **Não traz número nem conta de WhatsApp**: o cliente conecta a conta dele (de preferência pela Zernio).
  Mensagem ativa fora da janela de 24 h exige modelo aprovado pela Meta.
- **LinkedIn, Threads e YouTube: só comentários** (nenhuma API libera DM para terceiros).
- **Ligações** só com conta de telefonia do próprio cliente (Zadarma) e, para voz com IA, a conta
  ElevenLabs dele. Sem essas chaves, as telas de ligação ficam desligadas. A Zadarma é a telefonia única:
  números, ramais, URA, gravação, ligação do agente de voz (tronco SIP) e SMS.
- **Agenda do Google ou da Microsoft** só pela Zernio, ligada à pessoa pelo mesmo e-mail do login.
  Não há mais conexão direta pelo Google Cloud ou pelo Azure.
- **Retirados por decisão**: assinatura pela ZapSign, Cloudflare Turnstile, agenda Google/Microsoft
  direta e as entradas diretas do Meta Lead Ads e do Google Ads (os anúncios entram pela Zernio).
- **Reunião com transcrição e dicas ao vivo** depende de LiveKit (conta do cliente em Integrações) e
  de um worker que roda fora do Lovable (`worker/`); sem ele a sala funciona, mas sem transcrição.
- **IA embutida**: o padrão é a IA do Lovable (Opus 5.5 responde, embeddings do RAG e transcrição),
  sem chave nenhuma, consumindo crédito do workspace Lovable do cliente. Chave própria (OpenAI ou
  Anthropic) é opcional. Deepgram também é opcional: só separa quem falou na gravação da ligação.
- **Não é SaaS multi-empresa**: cada cliente recebe o próprio projeto por remix, com banco próprio.
  O primeiro usuário que se cadastra vira dono; os demais entram por convite.
- **Recursos extras** (campanhas de e-mail, treino, biblioteca, Pergunte ao Nexus) vêm desligados
  em Ajustes › Recursos extras.
- Lovable Cloud: servidor frio pode levar 3–5 s na primeira tela do dia.

## Instalação de cada cliente (remix)

1. Remixe o projeto e publique. As migrations criam o banco inteiro, sem dado de ninguém.
2. No painel do Lovable do remix: **Cloud › Users › Authentication settings › Email**, desligue
   **Auto-confirm email** (o cadastro passa a confirmar o e-mail) e salve. Em **Advanced › Redirect
   URLs**, confira que o endereço publicado aparece com `/**`.
3. Cadastre-se primeiro: a primeira conta vira dona e a Nexa abre a configuração. Depois disso o
   cadastro é só por convite. Rotinas, segredos internos e o endereço do app se configuram sozinhos.
4. As chaves de terceiros (Zernio, Resend e as opcionais) entram pelo painel do próprio app.

## Ferramentas e variáveis

| Onde                       | O quê                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lovable Cloud (automático) | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `LOVABLE_API_KEY`. Nada a preencher                                                                                                                                                                                                                                        |
| Opcional no servidor       | `APP_BASE_URL` (URL pública, se não for a do Lovable), `META_GRAPH_VERSION` (padrão do código), `VAPID_SUBJECT` (contato do Web Push)                                                                                                                                                                                                               |
| Cofre (Vault), por conta   | Toda chave de terceiro, cadastrada pelo dono em **Ajustes › Integrações** ou **Canais**. Obrigatórias: Zernio (mensagens, redes, anúncios, agenda) e Resend (e-mail). Opcionais: ElevenLabs, Zadarma, LiveKit, Deepgram, Asaas, Composio, RD Station CRM/HubSpot, Flow CRM, Amazon SES, Evolution, Meta (API direta), OpenAI/Anthropic (IA própria) |
| Cofre (Vault), plataforma  | Segredos internos `platform:*` (cron, agente, links de e-mail, VAPID). Criados sozinhos por `garantir_plataforma()` no primeiro login do dono                                                                                                                                                                                                       |

Nenhuma chave de terceiro fica em secret do Lovable, em `VITE_*`, em coluna de tabela ou no código.

## Estrutura

| Pasta                                  | O que tem                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/routes`                           | Rotas (TanStack Router, por arquivo). `_app` é o layout autenticado                             |
| `src/features/<área>`                  | Inbox, CRM, contatos, agenda, painel, canais, ajustes: hooks de dados em `api.ts` e componentes |
| `src/components/{brand,common,layout}` | Logos oficiais das redes, avatar com selo de canal, chip de temperatura, shell                  |
| `src/lib`                              | Sessão, conta ativa, chamadas às edge functions, formatação pt-BR, mídia                        |
| `supabase/migrations`                  | Schema completo, em ordem. **Toda mudança de banco entra aqui**                                 |
| `supabase/functions`                   | Webhooks (Evolution, Zernio, Meta), envio, canais, IA e `_shared`                               |
| `supabase/tests`                       | Prova de RLS como usuário autenticado                                                           |
| `docs/FRONTEND.md`                     | Contrato do front: tokens visuais, dados, padrões                                               |

## Rodar e verificar

```bash
bun install
bun run dev                 # http://localhost:5173
bunx tsc --noEmit           # tipos (tsconfig estrito)
bunx vitest run             # testes do front
bun run build               # build de produção
cd supabase/functions && deno test --allow-env && for f in */index.ts; do deno check "$f"; done
```

A prova de RLS (`supabase/tests/rls_isolamento.sql`) roda no SQL do projeto e termina com uma exceção
que traz o resultado e desfaz tudo. Cada item mostra `obtido(esperado)`.

## Conectar canais

Tudo é feito na tela **Canais** por um administrador. Segredos vão para o Vault (`secret_set`), nunca
para `channels.config` ou para o código.

| Canal                                                   | Como                                                                                                                                                                                                           |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WhatsApp oficial (recomendado)                          | Salve a chave da Zernio no passo 1 de Canais e clique em conectar: a Meta confirma o número na página da Zernio. O webhook é registrado sozinho, com segredo por conta                                         |
| Instagram, Messenger, Telegram, redes, anúncios, agenda | Na Central "Tudo pela Zernio", logo abaixo da chave: um botão por opção, que abre o cadastro da própria Zernio. Conta de anúncio e caixa de agenda/e-mail não viram canal de atendimento                       |
| WhatsApp pela API da Meta direta                        | Informe Phone Number ID, WABA ID, token permanente e App Secret. A tela devolve a URL do webhook (`/functions/v1/webhook-whatsapp?c=<canal>`) e o Verify Token para colar no painel da Meta (campo `messages`) |
| WhatsApp por QR                                         | Configure o servidor Evolution (URL https + chave global) em Integrações. Cada instância nasce com webhook próprio protegido por segredo e pode ter um vendedor dono. Grupos entram na caixa                   |
| LinkedIn, Threads, YouTube                              | Só comentários (nenhuma API libera DM para terceiros)                                                                                                                                                          |

IA: por padrão usa a IA embutida do Lovable (AI Gateway do projeto). Com chave própria (OpenAI ou
Anthropic, em Integrações), a conta passa a usar o provedor dela. Toda chamada fica em `llm_calls`.

## Papéis

| Papel               | Vê                                                                       |
| ------------------- | ------------------------------------------------------------------------ |
| Dono, administrador | Tudo, inclusive integrações e equipe                                     |
| Gestor              | Tudo da operação; edita funis                                            |
| Atendente           | Canais compartilhados e conversas atribuídas                             |
| Vendedor            | Só os próprios canais, contatos sem dono ou dele, e os próprios negócios |
