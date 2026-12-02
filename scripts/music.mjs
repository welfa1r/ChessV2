// Genera la música de fondo con ElevenLabs Music y la guarda en public/music/.
// Uso: node scripts/music.mjs            (genera las que falten)
//      node scripts/music.mjs --force    (regenera todas)
// Necesita ELEVENLABS_API_KEY en .env (no se sube al repo).
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";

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

// El reproductor (components/fx/music.ts) hace un fundido cruzado al dar la vuelta,
// así que basta con que el final sea tranquilo y en la misma tonalidad que el inicio.
const TRACKS = {
  menu: {
    ms: 80_000,
    prompt:
      "Original epic orchestral and choir instrumental for the title screen of a fantasy strategy board game: " +
      "four kingdoms competing for a single throne. Majestic brass fanfares, soaring strings, deep timpani, " +
      "wordless choir pads (ooh/aah only, no lyrics, no words). Slow build, heroic and regal, D minor. " +
      "Seamless loop: the ending must settle back into the same calm pad and key as the opening so it can repeat.",
  },
  game: {
    ms: 100_000,
    prompt:
      "Original tense, strategic instrumental background music for a four-player chess match. " +
      "Soft steady percussion pulse, low staccato strings, subtle synth arpeggio and gentle brass swells, " +
      "focused and thoughtful, never tiring, medium-low intensity so it sits under sound effects. " +
      "No vocals, no lyrics. Constant tempo around 96 BPM in A minor. " +
      "Seamless loop: end on the same pulse and key as the beginning so it can repeat without a gap.",
  },
};

mkdirSync(new URL("../public/music/", import.meta.url), { recursive: true });
const force = process.argv.includes("--force");

for (const [name, { ms, prompt }] of Object.entries(TRACKS)) {
  const file = new URL(`../public/music/${name}.mp3`, import.meta.url);
  if (existsSync(file) && !force) continue;
  console.log("generando", name, ms / 1000, "s…");
  const r = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {
    method: "POST",
    headers: { "xi-api-key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, music_length_ms: ms, model_id: "music_v1", force_instrumental: true }),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status} ${(await r.text()).slice(0, 400)}`);
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  console.log("ok", name, statSync(file).size, "bytes");
}
