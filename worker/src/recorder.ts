// Gravação da reunião feita pelo próprio worker (o LiveKit Cloud só grava com S3/GCS/Azure próprios).
// Cada faixa de áudio vira um OGG/Opus pelo ffmpeg; no fim, as faixas são alinhadas pelo horário
// de entrada (adelay) e misturadas num arquivo só, que sobe para o bucket privado do Nexus.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AudioStream, type RemoteTrack } from "@livekit/rtc-node";

const SAMPLE_RATE = 16_000; // voz; 16 kHz mono a 24 kbps dá ~180 KB por minuto
const BITRATE = "24k";

interface Lane {
  file: string;
  startedAt: number;
  proc: ChildProcessWithoutNullStreams;
  done: Promise<void>;
}

function waitExit(proc: ChildProcessWithoutNullStreams): Promise<void> {
  return new Promise((resolve) => proc.once("close", () => resolve()));
}

export class Recorder {
  private lanes = new Map<string, Lane>();
  readonly dir: Promise<string> = mkdtemp(join(tmpdir(), "nexus-rec-"));
  readonly openedAt = Date.now();

  /** Começa a gravar uma faixa (uma por track sid; reconexão abre outra faixa). */
  async add(trackSid: string, track: RemoteTrack): Promise<void> {
    if (this.lanes.has(trackSid)) return;
    const file = join(await this.dir, `${this.lanes.size}.ogg`);
    const proc = spawn(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-f",
        "s16le",
        "-ar",
        String(SAMPLE_RATE),
        "-ac",
        "1",
        "-i",
        "pipe:0",
      ].concat(["-c:a", "libopus", "-b:a", BITRATE, "-application", "voip", "-y", file]),
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    proc.stderr.on("data", (d: Buffer) => console.error("[gravação] ffmpeg", d.toString().trim()));
    const lane: Lane = { file, startedAt: Date.now(), proc, done: waitExit(proc) };
    this.lanes.set(trackSid, lane);
    const audio = new AudioStream(track, SAMPLE_RATE, 1);
    void (async () => {
      for await (const frame of audio) {
        if (proc.stdin.writable)
          proc.stdin.write(
            Buffer.from(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength),
          );
      }
      proc.stdin.end();
    })().catch(() => proc.stdin.end());
  }

  get empty(): boolean {
    return this.lanes.size === 0;
  }

  /** Fecha as faixas e devolve o arquivo misturado (ou null se ninguém falou). */
  async finish(): Promise<{ file: string; seconds: number } | null> {
    const lanes = [...this.lanes.values()];
    for (const l of lanes) if (l.proc.stdin.writable) l.proc.stdin.end();
    await Promise.all(lanes.map((l) => l.done));
    const ok: Lane[] = [];
    for (const l of lanes) if ((await stat(l.file).catch(() => null))?.size) ok.push(l);
    if (!ok.length) return null;
    const out = join(await this.dir, "reuniao.ogg");
    const inputs = ok.flatMap((l) => ["-i", l.file]);
    const delays = ok
      .map((l, i) => {
        const ms = Math.max(0, l.startedAt - this.openedAt);
        return `[${i}]adelay=${ms}|${ms}[a${i}]`;
      })
      .join(";");
    const mix = `${delays};${ok.map((_, i) => `[a${i}]`).join("")}amix=inputs=${ok.length}:normalize=0`;
    const proc = spawn("ffmpeg", [
      "-loglevel",
      "error",
      ...inputs,
      "-filter_complex",
      mix,
      "-c:a",
      "libopus",
      "-b:a",
      BITRATE,
      "-y",
      out,
    ]);
    proc.stderr.on("data", (d: Buffer) => console.error("[gravação] mix", d.toString().trim()));
    const code: number = await new Promise((resolve) => proc.once("close", (c) => resolve(c ?? 1)));
    if (code !== 0) return null;
    return { file: out, seconds: Math.round((Date.now() - this.openedAt) / 1000) };
  }

  async cleanup(): Promise<void> {
    await rm(await this.dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
