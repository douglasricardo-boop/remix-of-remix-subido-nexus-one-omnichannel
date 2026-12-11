// Agente do livecoach (LiveKit Agents, Node). Entra em toda sala "nx-*" como participante agente:
// 1) assina o áudio de cada pessoa e transcreve em streaming (Deepgram Nova-3, multilíngue);
// 2) publica legenda na sala (tópico lk.transcription) e grava a transcrição no Nexus;
// 3) roda o motor do coach (palavras-chave < 1 s + LLM a cada ~10 s) e manda as dicas
//    por data channel SÓ para a identidade do vendedor (tópico "coach").
import { hostname } from "node:os";
import { fileURLToPath } from "node:url";

import { type JobContext, WorkerOptions, cli, defineAgent, inference, stt } from "@livekit/agents";
import * as deepgram from "@livekit/agents-plugin-deepgram";
import {
  AudioStream,
  RoomEvent,
  TrackKind,
  type RemoteParticipant,
  type RemoteTrack,
} from "@livekit/rtc-node";

import {
  INITIAL_STATE,
  pendingItems,
  processUtterance,
  progress,
  type CoachState,
  type CoachTip,
} from "../../src/features/coach/engine.ts";
import { llmTips } from "./llm.ts";
import { Recorder } from "./recorder.ts";
import { VideoRecorder } from "./video-recorder.ts";
import {
  getContext,
  heartbeat,
  postTips,
  postTranscript,
  type MeetingContext,
  type Segment,
  recordingDone,
  recordingUpload,
} from "./nexus.ts";

const LLM_EVERY_MS = 10_000;
// a LLM reescreve a mesma dica com outras palavras: um tipo só volta depois deste intervalo
const LLM_KIND_COOLDOWN_MS = 2 * 60_000;

export default defineAgent({
  entry: async (ctx: JobContext) => {
    // antes do connect() o ctx.room ainda não tem nome; o do job já vem preenchido
    const room = ctx.job.room?.name ?? ctx.room.name ?? "";
    if (!/^nx-[a-f0-9]{20}$/.test(room)) return; // sala de fora do Nexus
    await ctx.connect();
    let meeting: MeetingContext;
    try {
      meeting = await getContext(room);
    } catch (err) {
      console.error(`[coach] sem contexto para ${room}`, err);
      return;
    }
    const seller = meeting.seller_identity;
    const startedAt = Date.now();
    let state: CoachState = INITIAL_STATE;
    let lastLlm = 0;
    const llmFired = new Map<string, number>();
    const lastKeywordKind = new Map<string, number>();
    const recent: { speaker: "vendedor" | "cliente"; text: string }[] = [];
    let buffer: Segment[] = [];
    const encoder = new TextEncoder();

    const flush = async () => {
      if (buffer.length === 0) return;
      const batch = buffer;
      buffer = [];
      await postTranscript(room, batch).catch((e) => console.error("[coach] transcrição", e));
    };
    const flushTimer = setInterval(() => void flush(), 2_000);
    const recorder = meeting.record ? new Recorder() : null;
    const video =
      recorder && meeting.record_mode === "video"
        ? new VideoRecorder(recorder.dir, recorder.openedAt)
        : null;
    ctx.addShutdownCallback(async () => {
      clearInterval(flushTimer);
      await flush();
      if (recorder && (!recorder.empty || (video && !video.empty)))
        await saveRecording(room, recorder, video);
    });

    const sendCoach = async (
      tips: CoachTip[] | { kind: string; title: string; body: string }[],
      source: "keyword" | "llm",
    ) => {
      if (!seller) return;
      const payload = {
        tips,
        checklist: {
          covered: state.covered,
          pending: pendingItems(state, meeting.playbook).map((p) => ({
            id: p.id,
            label: p.label,
            phase: p.phase,
          })),
          progress: progress(state, meeting.playbook),
        },
      };
      await ctx.room.localParticipant
        ?.publishData(encoder.encode(JSON.stringify(payload)), {
          reliable: true,
          destination_identities: [seller],
          topic: "coach",
        })
        .catch((e: unknown) => console.error("[coach] data channel", e));
      if (tips.length)
        await postTips(
          room,
          tips.map((t) => ({ ...t, source })),
        ).catch((e) => console.error("[coach] dicas", e));
    };

    const onFinal = async (
      who: RemoteParticipant,
      text: string,
      startMs: number,
      endMs: number,
    ) => {
      const isSeller = who.identity === seller || who.identity.startsWith("user-");
      buffer.push({
        identity: who.identity,
        name: who.name || who.identity,
        is_seller: isSeller,
        text,
        start_ms: startMs,
        end_ms: endMs,
      });
      recent.push({ speaker: isSeller ? "vendedor" : "cliente", text });
      if (recent.length > 30) recent.shift();
      await ctx.room.localParticipant
        ?.sendText(text, {
          topic: "lk.transcription",
          attributes: { "lk.participant_identity": who.identity, "lk.transcription_final": "true" },
        })
        .catch(() => undefined);

      const r = processUtterance(state, meeting.playbook, { text, isSeller, startMs, endMs });
      state = r.state;
      for (const t of r.tips) lastKeywordKind.set(t.kind, Date.now());
      await sendCoach(r.tips, "keyword");

      if (Date.now() - lastLlm >= LLM_EVERY_MS) {
        lastLlm = Date.now();
        llmTips(room, meeting.playbook, recent, state)
          .then((tips) => {
            const now = Date.now();
            const fresh = tips.filter((t) => {
              const last = llmFired.get(t.kind) ?? lastKeywordKind.get(t.kind);
              return last === undefined || now - last >= LLM_KIND_COOLDOWN_MS;
            });
            for (const t of fresh) llmFired.set(t.kind, now);
            return fresh.length ? sendCoach(fresh, "llm") : undefined;
          })
          .catch((e) => console.error("[coach] llm", e));
      }
    };

    const transcribe = async (track: RemoteTrack, who: RemoteParticipant) => {
      if (who.identity.startsWith("agent")) return;
      // Com DEEPGRAM_API_KEY usa a conta Deepgram; sem ela, o LiveKit Inference (mesmo Nova-3,
      // cobrado na conta LiveKit e autenticado pelas chaves do próprio worker).
      const engine: stt.STT = process.env["DEEPGRAM_API_KEY"]
        ? new deepgram.STT({
            model: "nova-3",
            language: "multi",
            smartFormat: true,
            punctuate: true,
          })
        : new inference.STT({ model: "deepgram/nova-3", language: "multi" });
      const stream = engine.stream();
      const audio = new AudioStream(track);
      void (async () => {
        for await (const frame of audio) stream.pushFrame(frame);
      })();
      for await (const ev of stream) {
        if (ev.type !== stt.SpeechEventType.FINAL_TRANSCRIPT) continue;
        const alt = ev.alternatives?.[0];
        const text = alt?.text?.trim();
        if (!text) continue;
        const startMs = Math.round((alt?.startTime ?? 0) * 1000 || Date.now() - startedAt);
        const endMs = Math.round((alt?.endTime ?? 0) * 1000 || Date.now() - startedAt);
        await onFinal(who, text, startMs, endMs);
      }
    };

    // uma faixa por sid, venha do evento ou da varredura inicial (assinada antes do ouvinte existir)
    const seen = new Set<string>();
    const onTrack = (track: RemoteTrack, who: RemoteParticipant) => {
      const sid = track.sid ?? `${who.identity}-${track.kind}-${Date.now()}`;
      if (seen.has(sid)) return;
      seen.add(sid);
      const human = !who.identity.startsWith("agent");
      if (track.kind === TrackKind.KIND_VIDEO) {
        if (video && human) {
          console.info(`[vídeo] gravando ${who.identity}`);
          void video.add(sid, track).catch((e) => console.error("[vídeo] faixa", e));
        }
        return;
      }
      if (track.kind !== TrackKind.KIND_AUDIO) return;
      void transcribe(track, who).catch((e) => console.error("[coach] stt", e));
      if (recorder && human)
        void recorder.add(sid, track).catch((e) => console.error("[gravação] faixa", e));
    };
    ctx.room.on(
      RoomEvent.TrackSubscribed,
      (track: RemoteTrack, _pub: unknown, who: RemoteParticipant) => onTrack(track, who),
    );
    for (const who of ctx.room.remoteParticipants.values())
      for (const pub of who.trackPublications.values())
        if (pub.track) onTrack(pub.track as RemoteTrack, who);
    console.info(`[coach] na sala ${room} (${meeting.meeting.title}); vendedor: ${seller ?? "—"}`);
  },
});

/** Mistura as faixas, sobe pelo upload assinado do Nexus e registra na reunião. */
async function saveRecording(room: string, recorder: Recorder, video: VideoRecorder | null) {
  try {
    const audio = await recorder.finish();
    const seconds = audio?.seconds ?? Math.round((Date.now() - recorder.openedAt) / 1000);
    const mp4 = video && !video.empty ? await video.finish(audio?.file ?? null, seconds) : null;
    if (video)
      console.info(
        `[vídeo] faixas: ${video.empty ? "nenhuma" : "ok"} · mp4: ${mp4 ? "sim" : "não"}`,
      );
    const out = mp4 ? { file: mp4, seconds } : audio;
    if (!out) return;
    const { readFile } = await import("node:fs/promises");
    const { path, url } = await recordingUpload(room, mp4 ? "mp4" : "ogg");
    const res = await fetch(url, {
      method: "PUT",
      headers: { "content-type": mp4 ? "video/mp4" : "audio/ogg" },
      body: new Uint8Array(await readFile(out.file)),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`upload ${res.status}`);
    await recordingDone(room, path, out.seconds);
    console.info(`[gravação] ${room}: ${out.seconds}s salvos`);
  } catch (e) {
    console.error("[gravação] falhou", e);
  } finally {
    await recorder.cleanup();
  }
}

// Sinal de vida a cada 60 s, só no processo principal (os processos de job importam este mesmo
// arquivo com outro argv). Sem sinal por 3 min, a plataforma abre alerta (service_heartbeats).
const HEARTBEAT_MS = 60_000;
if (["start", "dev", "connect"].includes(process.argv[2] ?? "")) {
  const instance = process.env["HOSTNAME"] || hostname();
  const beat = () =>
    heartbeat(instance, {
      pid: process.pid,
      uptime_s: Math.round(process.uptime()),
      mode: process.argv[2] ?? "",
    }).catch((e) => console.error("[worker] sinal de vida", e));
  void beat();
  setInterval(() => void beat(), HEARTBEAT_MS).unref();
}

// encerramento com folga: a grade do vídeo composto é codificada depois que a sala fecha
cli.runApp(
  new WorkerOptions({ agent: fileURLToPath(import.meta.url), shutdownProcessTimeout: 10 * 60_000 }),
);
