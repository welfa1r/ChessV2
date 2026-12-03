"use client";

import { readStoredValue } from "@/lib/browserStorage";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Starfield from "@/components/menu/Starfield";
import BoardIntro from "@/components/menu/BoardIntro";
import { isMuted, setMuted, sfx, unlockAudio } from "@/components/fx/sfx";
import { preloadVoices, speak } from "@/components/fx/voice";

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
    speak("start");
    const res = await fetch("/api/rooms", { method: "POST" });
    const { id } = await res.json();
    router.push(`/room/${id}`);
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
          <button className="bigBtn" onClick={create} disabled={busy} onMouseEnter={() => sfx.click()}>
            <span>⚔</span> {busy ? "Abriendo sala…" : "Crear partida"}
          </button>
          <form
            className="joinRow"
            onSubmit={(e) => {
              e.preventDefault();
              const id = code.trim().split("/").pop();
              if (id) {
                sfx.click();
                router.push(`/room/${id}`);
              }
            }}
          >
            <input placeholder="Código o enlace de una sala" value={code} onChange={(e) => setCode(e.target.value)} />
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
