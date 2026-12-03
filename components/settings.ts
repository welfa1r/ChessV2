// Ajustes del jugador (calidad gráfica y volúmenes). Se guardan en este navegador.
// Quien los use escucha el evento "chess-v2-settings" para aplicarlos al momento.

export type Quality = "baja" | "media" | "alta" | "ultra";

export interface Settings {
  quality: Quality;
  master: number; // 0..1
  music: number;
  sfx: number;
  voice: number;
}

export const DEFAULTS: Settings = { quality: "alta", master: 0.9, music: 0.7, sfx: 0.9, voice: 1 };
const KEY = "chess-v2-settings";
const EVT = "chess-v2-settings";

let cache: Settings | null = null;

export function getSettings(): Settings {
  if (cache) return cache;
  let s = { ...DEFAULTS };
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (raw) s = { ...s, ...JSON.parse(raw) };
  } catch {}
  cache = s;
  return s;
}

export function setSettings(patch: Partial<Settings>): Settings {
  const s = { ...getSettings(), ...patch };
  cache = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVT, { detail: s }));
  return s;
}

export function onSettings(cb: (s: Settings) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const h = (e: Event) => cb((e as CustomEvent<Settings>).detail);
  window.addEventListener(EVT, h);
  return () => window.removeEventListener(EVT, h);
}

// Volumen final de cada canal (general × canal).
export const vol = {
  music: () => getSettings().master * getSettings().music,
  sfx: () => getSettings().master * getSettings().sfx,
  voice: () => getSettings().master * getSettings().voice,
};

// Lo que cambia cada nivel de calidad en el tablero 3D.
export const QUALITY: Record<Quality, { label: string; hint: string; pixelRatio: number; shadows: boolean; bloom: boolean; particles: number }> = {
  baja: { label: "Baja", hint: "Para portátiles o PCs sin tarjeta gráfica", pixelRatio: 0.75, shadows: false, bloom: false, particles: 0.35 },
  media: { label: "Media", hint: "Equilibrada", pixelRatio: 1, shadows: true, bloom: true, particles: 0.6 },
  alta: { label: "Alta", hint: "Recomendada", pixelRatio: 1.5, shadows: true, bloom: true, particles: 1 },
  ultra: { label: "Ultra", hint: "Máxima nitidez para GPUs potentes", pixelRatio: 2, shadows: true, bloom: true, particles: 1.3 },
};

// Nombre del jugador (el mismo que usa la sala).
export function getPlayerName(): string {
  try {
    return localStorage.getItem("chess-v2-name") ?? localStorage.getItem("chess2-name") ?? "";
  } catch {
    return "";
  }
}
export function setPlayerName(n: string) {
  try {
    localStorage.setItem("chess-v2-name", n.trim().slice(0, 20));
  } catch {}
}
