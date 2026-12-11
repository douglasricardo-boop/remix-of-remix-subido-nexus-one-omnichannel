// Vídeo composto feito pelo worker (o egress do LiveKit Cloud exige S3/GCS/Azure próprios).
// Cada câmera vira segmentos MP4 com o horário de parede de cada quadro (nova resolução abre
// segmento novo). No fim, os segmentos são montados em grade sobre fundo preto, cada um no seu
// horário, com o áudio misturado do Recorder por cima.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { join } from "node:path";

import { VideoBufferType, VideoStream, type RemoteTrack } from "@livekit/rtc-node";

import { gridLayout } from "../../src/features/meetings/recording-layout.ts";

const FPS = 8; // reunião: rosto e tela legíveis, CPU baixa
const CELL_W = 640;
const CELL_H = 360;
const MIN_SIDE = 64;

interface Segment {
  file: string;
  lane: number;
  startMs: number;
  endMs: number;
  proc: ChildProcessWithoutNullStreams;
  done: Promise<void>;
}

function waitExit(proc: ChildProcessWithoutNullStreams): Promise<void> {
  return new Promise((resolve) => proc.once("close", () => resolve()));
}

export class VideoRecorder {
  private segments: Segment[] = [];
  private lanes = new Map<string, number>();

  constructor(
    private readonly dir: Promise<string>,
    private readonly openedAt: number,
  ) {}

  private async open(lane: number, w: number, h: number): Promise<Segment> {
    const file = join(await this.dir, `v${lane}-${this.segments.length}.mp4`);
    // horário de parede na entrada: pausa de câmera e queda de quadros não desalinham o vídeo
    const proc = spawn("ffmpeg", [
      ...["-loglevel", "error", "-use_wallclock_as_timestamps", "1"],
      ...["-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", `${w}x${h}`, "-i", "pipe:0"],
      ...["-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p"],
      ...["-fps_mode", "vfr", "-y", file],
    ]);
    proc.stderr.on("data", (d: Buffer) => console.error("[vídeo] ffmpeg", d.toString().trim()));
    const seg: Segment = {
      file,
      lane,
      startMs: Date.now(),
      endMs: Date.now(),
      proc,
      done: waitExit(proc),
    };
    this.segments.push(seg);
    console.info(`[vídeo] faixa ${lane}: segmento ${w}x${h}`);
    return seg;
  }

  /** Começa a gravar a câmera (ou tela) de um participante. */
  async add(trackSid: string, track: RemoteTrack): Promise<void> {
    if (this.lanes.has(trackSid)) return;
    const lane = this.lanes.size;
    this.lanes.set(trackSid, lane);
    let cur: Segment | null = null;
    let size = "";
    let lastWrite = 0;
    for await (const ev of new VideoStream(track)) {
      const now = Date.now();
      if (now - lastWrite < 1000 / FPS) continue;
      lastWrite = now;
      const frame =
        ev.frame.type === VideoBufferType.I420 ? ev.frame : ev.frame.convert(VideoBufferType.I420);
      const w = frame.width - (frame.width % 2);
      const h = frame.height - (frame.height % 2);
      if (w !== frame.width || h !== frame.height) continue; // I420 ímpar não entra no rawvideo
      if (w < MIN_SIDE || h < MIN_SIDE) continue; // quadro de câmera desligando (2×2) abriria segmento à toa
      if (!cur || `${w}x${h}` !== size) {
        if (cur) cur.proc.stdin.end();
        cur = await this.open(lane, w, h);
        size = `${w}x${h}`;
      }
      const seg: Segment = cur;
      if (seg.proc.stdin.writable) seg.proc.stdin.write(frame.data);
      seg.endMs = now;
    }
    if (cur) cur.proc.stdin.end();
  }

  get empty(): boolean {
    return this.segments.length === 0;
  }

  /** Monta a grade com o áudio misturado e devolve o MP4 final (ou null). */
  async finish(audioFile: string | null, totalSec: number): Promise<string | null> {
    for (const s of this.segments) if (s.proc.stdin.writable) s.proc.stdin.end();
    await Promise.all(this.segments.map((s) => s.done));
    const segs = this.segments.filter((s) => s.endMs > s.startMs);
    if (!segs.length) return null;
    const layout = gridLayout(this.lanes.size, CELL_W, CELL_H);
    const out = join(await this.dir, "reuniao.mp4");
    const inputs = segs.flatMap((s) => ["-i", s.file]);
    const audioIdx = segs.length;
    if (audioFile) inputs.push("-i", audioFile);
    const parts = [`color=c=black:s=${layout.width}x${layout.height}:r=${FPS}:d=${totalSec}[b0]`];
    segs.forEach((s, i) => {
      const off = Math.max(0, (s.startMs - this.openedAt) / 1000).toFixed(3);
      const end = Math.max(0, (s.endMs - this.openedAt) / 1000).toFixed(3);
      const cell = layout.cells[s.lane]!;
      parts.push(
        `[${i}:v]scale=${CELL_W}:${CELL_H}:force_original_aspect_ratio=decrease,` +
          `pad=${CELL_W}:${CELL_H}:(ow-iw)/2:(oh-ih)/2,setpts=PTS-STARTPTS+${off}/TB[v${i}]`,
        `[b${i}][v${i}]overlay=${cell.x}:${cell.y}:eof_action=pass:enable='between(t,${off},${end})'[b${i + 1}]`,
      );
    });
    const args = [
      ...["-loglevel", "error", ...inputs],
      ...["-filter_complex", parts.join(";"), "-map", `[b${segs.length}]`],
      ...(audioFile ? ["-map", `${audioIdx}:a`, "-c:a", "aac", "-b:a", "64k"] : []),
      ...["-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p"],
      ...["-movflags", "+faststart", "-t", String(totalSec), "-y", out],
    ];
    const proc = spawn("ffmpeg", args);
    proc.stderr.on("data", (d: Buffer) => console.error("[vídeo] grade", d.toString().trim()));
    const code: number = await new Promise((resolve) => proc.once("close", (c) => resolve(c ?? 1)));
    return code === 0 ? out : null;
  }
}
