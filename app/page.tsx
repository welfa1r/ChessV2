"use client";

import { getToken, readStoredValue } from "@/lib/browserStorage";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Starfield from "@/components/menu/Starfield";
import BoardIntro from "@/components/menu/BoardIntro";
import { isMuted, setMuted, sfx, unlockAudio } from "@/components/fx/sfx";
import { preloadVoices, speak } from "@/components/fx/voice";

import VolumeControl from "@/components/VolumeControl";
import { RHYTHMS, MODE_NAMES, type Rhythm } from "@/lib/modes";
import type { Mode } from "@/lib/chess4";

type Phase = "gate" | "intro" | "menu";

const KINGS = [
  { color: "#d64545", name: "Rojo" },
  { color: "#3b6fd6", name: "Azul" },
  { color: "#d6b21f", name: "Amarillo" },
  { color: "#2f9e5a", name: "Verde" },
];

export default function Home() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("gate");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>("ffa");
  const [rhythm, setRhythm] = useState<Rhythm>("rapid");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [rules, setRules] = useState(false);
  const [muted, setMutedState] = useState(false);

  useEffect(() => {
    setMutedState(isMuted());
    preloadVoices();
    // Si ya viste la intro en esta pestaña, vamos directos al menú.
    try {
      if (readStoredValue(sessionStorage, "chess-v2-intro") === "1") setPhase("menu");
    } catch {}
  }, []);

  function enter() {
    unlockAudio();
    setPhase("intro");
    try {
      sessionStorage.setItem("chess-v2-intro", "1");
    } catch {}
    sfx.start();
    // Narrador: "Cuatro reinos. Un solo trono. Solo uno quedará en pie." mientras llegan los ejércitos.
    setTimeout(() => speak("welcome"), 300);
    setTimeout(() => setPhase((p) => (p === "intro" ? "menu" : p)), 6400);
  }

  async function create() {
    unlockAudio();
    sfx.click();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-player-token": getToken() },
        body: JSON.stringify({ name, mode, rhythm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      try { localStorage.setItem("chess-v2-name", name.trim()); } catch {}
      speak("start");
      router.push(`/room/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear la sala.");
      setBusy(false);
    }
  }

  return (
    <main
      className={`menu phase-${phase}`}
      onPointerDown={unlockAudio}
      onClick={() => phase === "intro" && setPhase("menu")}
    >
      <Starfield />
      <div className="beams" aria-hidden>
        {KINGS.map((k, i) => (
          <span key={i} style={{ "--c": k.color, "--r": `${i * 90 + 45}deg` } as React.CSSProperties} />
        ))}
      </div>
      <BoardIntro mode={phase} />

      <button
        className="mute menuMute"
        title={muted ? "Activar sonido" : "Silenciar"}
        onClick={(e) => {
          e.stopPropagation();
          setMuted(!muted);
          setMutedState(!muted);
        }}
      >
        {muted ? "🔇" : "🔊"}
      </button>

      {phase === "gate" && (
        <button className="gate" onClick={enter}>
          <span className="gateCrown">♚</span>
          <span className="gateText">Pulsa para entrar</span>
        </button>
      )}

      {phase !== "gate" && (
        <section className="hero">
          <h1 className="title">
            <span className="titleMain">Chess</span>{" "}
            <span className="titleTwo">V2</span>
          </h1>
          <p className="tagline">
            <span>Cuatro reinos.</span> <span>Un solo trono.</span>
          </p>
          {phase === "intro" && <p className="skip">Pulsa para saltar</p>}
        </section>
      )}

      {phase === "menu" && (
        <nav className="menuPanel">
          {creating ? (
            <form className="rulesCard controls" onSubmit={e => { e.preventDefault(); void create(); }}>
              <label htmlFor="host-name">Nombre del anfitrión</label>
              <input id="host-name" autoComplete="nickname" autoFocus maxLength={20} required value={name} onChange={e => setName(e.target.value)} />
              <label htmlFor="game-mode">Modalidad</label>
                <select id="game-mode" value={mode} onChange={e => setMode(e.target.value as Mode)}>
                  {Object.entries(MODE_NAMES).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              <label htmlFor="game-rhythm">Tiempo por jugador</label>
                <select id="game-rhythm" value={rhythm} onChange={e => setRhythm(e.target.value as Rhythm)}>
                  {Object.entries(RHYTHMS).map(([v,r]) => <option key={v} value={v}>{r.label}</option>)}
                </select>
              <button className="bigBtn" disabled={busy || !name.trim()}>{busy ? "Creando…" : "Crear sala de espera"}</button>
              <button type="button" className="ghostBtn" disabled={busy} onClick={() => { setCreating(false); setError(""); }}>Cancelar</button>
            </form>
          ) : <button className="bigBtn" onClick={() => { setCreating(true); setError(""); }}>⚔ Crear partida</button>}
          {error && <p role="alert">{error}</p>}
          <form
            className="joinRow"
            onSubmit={(e) => {
              e.preventDefault();
              const id = code.trim().split(/[?#]/)[0].replace(/\/+$/, "").split("/").pop();
              if (!id || !/^[a-z0-9]{6}$/i.test(id)) { setError("Introduce el código de seis letras y números de la sala."); return; }
              if (id) {
                sfx.click();
                router.push(`/room/${id}`);
              }
            }}
          >
            <input aria-label="Código o enlace de la sala" placeholder="Código o enlace de la sala" required value={code} onChange={(e) => setCode(e.target.value)} />
            <button type="submit" className="midBtn">
              Unirse
            </button>
          </form>
          <button
            className="ghostBtn"
            onClick={() => {
              sfx.click();
              setRules(!rules);
            }}
          >
            {rules ? "Cerrar reglas" : "Cómo se juega"}
          </button>

          {rules && (
            <section className="rulesCard">
              <ul>
                <li>Tablero en cruz de 14×14. Juegan Rojo, Azul, Amarillo y Verde, en ese orden.</li>
                <li>Las piezas se mueven como en el ajedrez normal.</li>
                <li>Individual por puntos: cuatro jugadores. Suma puntos por capturas, mates y jaques múltiples. La coronación en octava es a dama y vale un punto al capturarla.</li>
                <li>Equipos: rojo y amarillo contra azul y verde. Se corona en la undécima fila. El mate, abandono o tiempo agotado decide la partida por equipos. El ahogado da tablas.</li>
                <li>Eliminación: de dos a cuatro jugadores. Gana el último reino en pie.</li>
              </ul>
            </section>
          )}

          <VolumeControl />
          <div className="kingdoms">
            {KINGS.map((k) => (
              <span key={k.name} style={{ "--c": k.color } as React.CSSProperties}>
                ♚ {k.name}
              </span>
            ))}
          </div>
        </nav>
      )}
    </main>
  );
}
