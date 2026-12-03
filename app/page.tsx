"use client";

import { readStoredValue } from "@/lib/browserStorage";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Starfield from "@/components/menu/Starfield";
import MenuBoard3D from "@/components/menu/MenuBoard3D";
import { isMuted, setMuted, sfx, unlockAudio } from "@/components/fx/sfx";
import { preloadVoices, speak } from "@/components/fx/voice";
import SettingsButton from "@/components/SettingsPanel";
import { getPlayerName, setPlayerName } from "@/components/settings";

// Saca el código de sala de lo que pegue el jugador: un código suelto o un enlace /room/xxxxxx.
function parseRoomCode(raw: string): string | null {
  const t = raw.trim().toLowerCase();
  const m = t.match(/room\/([a-z0-9]{4,12})/) ?? t.match(/^([a-z0-9]{4,12})$/);
  return m ? m[1] : null;
}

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
  const [code, setCode] = useState("");
  const [rules, setRules] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [name, setName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const roomCode = parseRoomCode(code);

  useEffect(() => {
    setMutedState(isMuted());
    preloadVoices();
    const n = getPlayerName();
    setName(n);
    setEditingName(!n);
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
    speak("start");
    const res = await fetch("/api/rooms", { method: "POST" });
    const { id } = await res.json();
    // ?auto: al llegar a la sala te sienta solo, con tu nombre
    router.push(`/room/${id}?auto=1`);
  }

  async function join() {
    if (!roomCode) {
      setJoinErr("Escribe el código de 6 letras o pega el enlace que te pasaron.");
      return;
    }
    unlockAudio();
    sfx.click();
    setBusy(true);
    const res = await fetch(`/api/rooms/${roomCode}`, { cache: "no-store" }).catch(() => null);
    if (!res || !res.ok) {
      setBusy(false);
      setJoinErr("No existe ninguna sala con ese código. Revisa que esté bien escrito.");
      return;
    }
    router.push(`/room/${roomCode}?auto=1`);
  }

  function saveName(e?: React.FormEvent) {
    e?.preventDefault();
    const n = name.trim();
    if (!n) return;
    setPlayerName(n);
    setName(n);
    setEditingName(false);
    sfx.click();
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
      <MenuBoard3D mode={phase} />

      <div className="menuTopRight">
      <SettingsButton />
      <button
        className="mute"
        title={muted ? "Activar sonido" : "Silenciar"}
        onClick={(e) => {
          e.stopPropagation();
          setMuted(!muted);
          setMutedState(!muted);
        }}
      >
        {muted ? "🔇" : "🔊"}
      </button>
      </div>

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

      {phase === "menu" && editingName && (
        <form className="nameCard" onSubmit={saveName} onClick={(e) => e.stopPropagation()}>
          <span className="nameCrown">♚</span>
          <h2>¿Cómo te llamas, monarca?</h2>
          <p>Es el nombre que verán los demás reinos.</p>
          <input
            autoFocus
            maxLength={20}
            placeholder="Tu nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="bigBtn" disabled={!name.trim()}>
            Continuar
          </button>
        </form>
      )}

      {phase === "menu" && !editingName && (
        <nav className="menuPanel" onClick={(e) => e.stopPropagation()}>
          <p className="hello">
            Hola, <strong>{name}</strong>
            <button className="linkBtn" onClick={() => setEditingName(true)}>
              cambiar
            </button>
          </p>

          <button className="bigBtn" onClick={create} disabled={busy} onMouseEnter={() => sfx.click()}>
            <span>⚔</span> {busy ? "Abriendo sala…" : "Crear partida"}
          </button>
          <p className="hint">Abre una sala, te sienta y te da un código para invitar a tus amigos.</p>

          <div className="orSep">
            <span>o únete a la de un amigo</span>
          </div>

          <form
            className="joinRow"
            onSubmit={(e) => {
              e.preventDefault();
              join();
            }}
          >
            <input
              placeholder="Código (ej. k7m2qp) o enlace"
              value={code}
              aria-invalid={!!code && !roomCode}
              onChange={(e) => {
                setCode(e.target.value);
                setJoinErr(null);
              }}
            />
            {!code && (
              <button
                type="button"
                className="midBtn"
                title="Pegar del portapapeles"
                onClick={async () => {
                  try {
                    setCode(await navigator.clipboard.readText());
                  } catch {}
                }}
              >
                📋 Pegar
              </button>
            )}
            <button type="submit" className="midBtn joinGo" disabled={busy || !roomCode}>
              Unirse
            </button>
          </form>
          {joinErr && <p className="joinErr">{joinErr}</p>}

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
                <li>Al llegar al centro del tablero, los peones coronan: eliges dama, torre, alfil o caballo.</li>
                <li>Jaque mate o sin jugadas: quedas eliminado y tus piezas desaparecen.</li>
                <li>Si te capturan el rey, también quedas eliminado.</li>
                <li>Gana el último reino en pie.</li>
              </ul>
            </section>
          )}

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
