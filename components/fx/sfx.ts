import { readStoredValue } from "@/lib/browserStorage";
// Efectos de sonido sintetizados con Web Audio (sin archivos de audio).

let ctx: AudioContext | null = null;
let muted = false;
let level = 1;
let master: GainNode | null = null;
export const getVolume = () => level;
export function setVolume(value: number) {
  level = Math.max(0, Math.min(1, value));
  if (master) master.gain.value = muted ? 0 : level;
  try { localStorage.setItem("chess-v2-volume", String(level)); } catch {}
  window.dispatchEvent(new Event("chess-v2-volume"));
}

try {
  const stored = Number(localStorage.getItem("chess-v2-volume") ?? 1);
  if (Number.isFinite(stored)) level = Math.min(1, Math.max(0, stored));
  muted = typeof localStorage !== "undefined" && readStoredValue(localStorage, "chess-v2-muted") === "1";
} catch {}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(v: boolean): void {
  muted = v;
  if (master) master.gain.value = v ? 0 : level;
  try {
    localStorage.setItem("chess-v2-muted", v ? "1" : "0");
  } catch {}
  // Avisa a la música de fondo (components/fx/music.ts) para que se silencie también.
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("chess-v2-mute", { detail: v }));
}

// Los navegadores solo dejan sonar audio después de un clic: llamar en el primer gesto.
export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : level;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}

function audio(): AudioContext | null {
  if (muted || !ctx || ctx.state !== "running") return null;
  return ctx;
}

function tone(
  freq: number,
  start: number,
  dur: number,
  opts: { type?: OscillatorType; vol?: number; slideTo?: number } = {},
): void {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  const vol = opts.vol ?? 0.2;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master!);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(start: number, dur: number, vol = 0.25, filterFreq = 1800): void {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + start;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = filterFreq;
  const gain = a.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master!);
  src.start(t0);
}

export const sfx = {
  // Golpe de madera al dejar una pieza.
  move() {
    noise(0, 0.08, 0.35, 900);
    tone(180, 0, 0.09, { type: "triangle", vol: 0.25, slideTo: 90 });
  },
  // Choque más fuerte con un "crack".
  capture() {
    noise(0, 0.18, 0.5, 3000);
    tone(260, 0, 0.15, { type: "square", vol: 0.12, slideTo: 60 });
    tone(120, 0.02, 0.2, { type: "triangle", vol: 0.3, slideTo: 50 });
  },
  // Dos notas de alarma.
  check() {
    tone(880, 0, 0.12, { type: "square", vol: 0.1 });
    tone(660, 0.13, 0.18, { type: "square", vol: 0.1 });
  },
  // Arpegio ascendente brillante.
  promote() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.07, 0.25, { type: "triangle", vol: 0.15 }));
  },
  // Caída grave.
  eliminated() {
    tone(392, 0, 0.25, { type: "sawtooth", vol: 0.1, slideTo: 196 });
    tone(294, 0.25, 0.3, { type: "sawtooth", vol: 0.1, slideTo: 147 });
    tone(196, 0.55, 0.6, { type: "sawtooth", vol: 0.12, slideTo: 60 });
    noise(0.55, 0.4, 0.2, 400);
  },
  // Fanfarria de victoria.
  win() {
    const notes = [523, 523, 523, 659, 784, 659, 784, 1047];
    const times = [0, 0.12, 0.24, 0.36, 0.6, 0.78, 0.9, 1.1];
    notes.forEach((f, i) => tone(f, times[i], i === notes.length - 1 ? 0.8 : 0.18, { type: "triangle", vol: 0.18 }));
    notes.forEach((f, i) => tone(f / 2, times[i], 0.2, { type: "sine", vol: 0.1 }));
  },
  // Campanita: te toca.
  yourTurn() {
    tone(1047, 0, 0.3, { vol: 0.12 });
    tone(1568, 0.08, 0.4, { vol: 0.08 });
  },
  // Clic suave de interfaz.
  click() {
    tone(1200, 0, 0.04, { type: "triangle", vol: 0.06 });
  },
  join() {
    tone(660, 0, 0.12, { vol: 0.12 });
    tone(990, 0.1, 0.18, { vol: 0.12 });
  },
  start() {
    [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.1, 0.3, { type: "triangle", vol: 0.15 }));
    noise(0.4, 0.3, 0.15, 5000);
  },
};
