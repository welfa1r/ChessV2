// Genera las voces del narrador con ElevenLabs y las guarda en public/voices/.
// Uso: node scripts/voices.mjs            (genera las que falten)
//      node scripts/voices.mjs --list     (lista las voces de tu cuenta)
//      node scripts/voices.mjs --force    (regenera todas)
// Necesita ELEVENLABS_API_KEY en .env (no se sube al repo).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+\s*=/.test(l))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);
const KEY = env.ELEVENLABS_API_KEY;
if (!KEY) throw new Error("Falta ELEVENLABS_API_KEY en .env");

// Voz del narrador (grave, épica). Cámbiala por otra de tu cuenta si quieres.
const VOICE_ID = process.env.VOICE_ID || env.ELEVENLABS_VOICE_ID || "gAbH1UmAjr4woIHKYwgX"; // "Rogelio", latino, grave y teatral

// Solo la línea de bienvenida sale de este script; el resto de voces de public/voices se generaron aparte.
export const LINES = {
  welcome: "Cuatro reinos. Un solo trono. Solo uno quedará en pie.",
  // Momentos especiales de la partida (ver useGameFx).
  fallen: "¡Un reino ha caído!",
  duel: "Solo quedan dos. ¡Duelo final!",
  doublecheck: "¡Doble jaque!",
  streak: "¡Imparable!",
};

const api = (path, init = {}) =>
  fetch(`https://api.elevenlabs.io${path}`, { ...init, headers: { "xi-api-key": KEY, ...(init.headers || {}) } });

if (process.argv.includes("--list")) {
  const r = await api("/v1/voices");
  const { voices } = await r.json();
  for (const v of voices) console.log(v.voice_id, "|", v.name, "|", v.labels?.accent ?? "", v.labels?.description ?? "", v.labels?.gender ?? "");
  process.exit(0);
}

const out = new URL("../public/voices/", import.meta.url);
mkdirSync(out, { recursive: true });
const force = process.argv.includes("--force");

for (const [name, text] of Object.entries(LINES)) {
  const file = new URL(`${name}.mp3`, out);
  if (existsSync(file) && !force) continue;
  const r = await api(`/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.55, use_speaker_boost: true },
    }),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status} ${await r.text()}`);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  console.log("ok", name);
}
