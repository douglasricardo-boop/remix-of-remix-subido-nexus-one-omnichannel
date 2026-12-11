// Cliente da porta do agente no Nexus One (/api/agent/meeting), autenticado por x-agent-secret.
import type { PlaybookContent } from "../../src/features/playbooks/types.ts";

const BASE = (process.env["NEXUS_URL"] ?? "https://nexus-one-omnichannel.lovable.app").replace(
  /\/$/,
  "",
);
const SECRET = process.env["NEXUS_AGENT_SECRET"] ?? "";

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}/api/agent/meeting`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-agent-secret": SECRET },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(`nexus ${body["action"]} ${res.status}: ${j.error ?? ""}`);
  return j;
}

export interface MeetingContext {
  meeting: { id: string; account_id: string; title: string; status: string };
  seller_identity: string | null;
  record?: boolean;
  record_mode?: "audio" | "video" | "off";
  seller_name: string | null;
  playbook: PlaybookContent;
  contact: { name: string | null; company: string | null } | null;
  deal: { title: string; value: number } | null;
  catalog: { name: string; price: number; billing: string }[];
}

export function getContext(room: string) {
  return call<MeetingContext>({ action: "context", room });
}

export interface Segment {
  identity: string;
  name: string;
  is_seller: boolean;
  text: string;
  start_ms: number;
  end_ms: number;
}

export function postTranscript(room: string, segments: Segment[]) {
  return call<{ saved: number }>({ action: "transcript", room, segments });
}

export function postTips(
  room: string,
  tips: { kind: string; title: string; body: string; playbook_item?: string; source: string }[],
) {
  return call<{ saved: number }>({ action: "tips", room, tips });
}

/** Sinal de vida do worker (sem ele por 3 min, a plataforma abre alerta). */
export function heartbeat(instance: string, meta: Record<string, string | number | boolean>) {
  return call<{ ok: boolean }>({ action: "heartbeat", instance, meta });
}

export function coachTips(
  room: string,
  recent: { speaker: "vendedor" | "cliente"; text: string }[],
  covered: string[],
) {
  return call<{ tips: { kind: string; title: string; body: string }[] }>({
    action: "coach",
    room,
    recent: recent.slice(-12),
    covered,
  });
}

export function recordingUpload(room: string, ext: "ogg" | "mp4" = "ogg") {
  return call<{ path: string; url: string }>({ action: "recording_upload", room, ext });
}

export function recordingDone(room: string, path: string, seconds: number) {
  return call<{ ok: boolean }>({ action: "recording_done", room, path, seconds });
}
