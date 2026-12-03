// Voces del locutor (generadas con ElevenLabs, archivos en /public/voices).
// Si un archivo falta o el navegador bloquea el audio, simplemente no suena.

import { vol } from "../settings";
import { isMuted } from "./sfx";
import { duckMusic } from "./music";

export type VoiceLine =
  | "welcome"
  | "start"
  | "check"
  | "promote"
  | "eliminated"
  | "win"
  // Momentos especiales (voz "Rogelio", scripts/voices.mjs).
  | "fallen"
  | "duel"
  | "doublecheck"
  | "streak";

const cache = new Map<VoiceLine, HTMLAudioElement>();
let current: HTMLAudioElement | null = null;

function get(line: VoiceLine): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  let a = cache.get(line);
  if (!a) {
    a = new Audio(`/voices/${line}.mp3`);
    a.preload = "auto";
    cache.set(line, a);
  }
  return a;
}

export function preloadVoices(): void {
  (["welcome", "start", "check", "promote", "eliminated", "win", "fallen", "duel", "doublecheck", "streak"] as VoiceLine[]).forEach(get);
}

export function speak(line: VoiceLine, volume = 1): void {
  if (isMuted()) return;
  const a = get(line);
  if (!a) return;
  if (current && current !== a) current.pause();
  current = a;
  a.volume = Math.max(0, Math.min(1, volume * vol.voice()));
  a.currentTime = 0;
  // Baja la música mientras habla el locutor (la duración real se conoce al cargar).
  duckMusic(Number.isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 + 300 : 3000);
  a.play().catch(() => {});
}
