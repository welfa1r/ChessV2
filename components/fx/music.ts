// Música de fondo (generada con ElevenLabs Music, archivos en /public/music, ver scripts/music.mjs).
// - Dos pistas: "menu" y "game". Al cambiar de una a otra hay un fundido cruzado de 1,5 s.
// - Cada pista se repite sin corte: 2 s antes del final arranca otra copia y se funden.
// - Volumen bajo (0,22) y "ducking": baja un 60 % mientras habla el locutor o hay una cinemática.
// - Respeta el botón de silencio (isMuted / evento "chess-v2-mute" de sfx.ts).
// - Los navegadores no dejan sonar audio hasta el primer gesto: arranca con unlockMusic().

import { isMuted } from "./sfx";
import { vol } from "../settings";

export type MusicTrack = "menu" | "game";

const BASE = 0.22;
const DUCK = 0.4; // 60 % menos
const SWITCH_S = 1.5;
const LOOP_XFADE_S = 2;
const TICK_MS = 50;

interface Voice {
  el: HTMLAudioElement;
  track: MusicTrack;
  gain: number; // 0..1, fundidos de esta copia
  target: number;
  rate: number; // cambio de gain por segundo
  looped: boolean; // ya lanzó su relevo
}

let wanted: MusicTrack | null = null;
let intense = false; // duelo final: algo más alta y más rápida
let unlocked = false;
let muted = false;
let duckUntil = 0;
let duck = 1;
let voices: Voice[] = [];
let timer: ReturnType<typeof setInterval> | null = null;

function startVoice(track: MusicTrack, fadeS: number): void {
  const el = new Audio(`/music/${track}.mp3`);
  el.preload = "auto";
  el.volume = 0;
  const v: Voice = { el, track, gain: 0, target: 1, rate: 1 / Math.max(0.01, fadeS), looped: false };
  voices.push(v);
  el.play().catch(() => {
    // Si el navegador aún no deja reproducir, se reintenta con el siguiente gesto.
    voices = voices.filter((x) => x !== v);
    unlocked = false;
  });
}

function fadeOut(v: Voice, s: number): void {
  v.target = 0;
  v.rate = 1 / Math.max(0.01, s);
}

function tick(): void {
  const dt = TICK_MS / 1000;
  const now = performance.now();
  const duckTarget = now < duckUntil ? DUCK : 1;
  duck += (duckTarget - duck) * Math.min(1, dt * 6);

  for (const v of voices) {
    // Relevo para el bucle sin corte.
    const d = v.el.duration;
    if (!v.looped && v.target > 0 && Number.isFinite(d) && d > LOOP_XFADE_S * 2 && v.el.currentTime >= d - LOOP_XFADE_S) {
      v.looped = true;
      fadeOut(v, LOOP_XFADE_S);
      if (wanted === v.track && !muted) startVoice(v.track, LOOP_XFADE_S);
    }
    const step = v.rate * dt;
    v.gain = v.gain < v.target ? Math.min(v.target, v.gain + step) : Math.max(v.target, v.gain - step);
    v.el.volume = Math.max(0, Math.min(1, (intense ? BASE * 1.35 : BASE) * 1.6 * vol.music() * duck * v.gain));
    const rate = intense ? 1.08 : 1;
    if (v.el.playbackRate !== rate) {
      v.el.preservesPitch = true;
      v.el.playbackRate = rate;
    }
  }
  // Fuera las copias que ya se apagaron.
  voices = voices.filter((v) => {
    if (v.target === 0 && v.gain === 0) {
      v.el.pause();
      v.el.src = "";
      return false;
    }
    return true;
  });
}

function sync(fadeS = SWITCH_S): void {
  if (typeof window === "undefined") return;
  timer ??= setInterval(tick, TICK_MS);
  const play = unlocked && !muted ? wanted : null;
  for (const v of voices) if (v.track !== play && v.target > 0) fadeOut(v, fadeS);
  if (play && !voices.some((v) => v.track === play && v.target > 0)) startVoice(play, fadeS);
}

/** Qué pista debe sonar ahora (null = ninguna). */
export function setMusicTrack(track: MusicTrack | null): void {
  wanted = track;
  sync();
}

/** Llamar en el primer gesto del usuario. */
export function unlockMusic(): void {
  if (unlocked) return;
  unlocked = true;
  sync();
}

/** Baja la música un 60 % durante ms (locutor, cinemáticas). */
export function duckMusic(ms: number): void {
  if (typeof performance === "undefined") return;
  duckUntil = Math.max(duckUntil, performance.now() + ms);
}

/** Duelo final (quedan 2 reinos): la música sube un poco de volumen y de ritmo. */
export function setMusicIntensity(on: boolean): void {
  intense = on;
}

/** Sincroniza con el botón de silencio. */
export function setMusicMuted(v: boolean): void {
  muted = v;
  sync(0.4);
}

if (typeof window !== "undefined") {
  muted = isMuted();
  // Solo en desarrollo: estado de la música para pruebas automáticas.
  if (process.env.NODE_ENV !== "production")
    (window as unknown as { __music: () => unknown }).__music = () => ({
      wanted,
      unlocked,
      muted,
      duck: +duck.toFixed(2),
      playing: voices.map((v) => ({ track: v.track, gain: +v.gain.toFixed(2), volume: +v.el.volume.toFixed(3), paused: v.el.paused, t: +v.el.currentTime.toFixed(1) })),
    });
  window.addEventListener("chess-v2-mute", (e) => setMusicMuted((e as CustomEvent<boolean>).detail));
}
