"use client";

import { useEffect, useState } from "react";
import { QUALITY, getSettings, setSettings, type Quality, type Settings } from "./settings";
import { isMuted, setMuted, sfx, unlockAudio } from "./fx/sfx";
import { speak } from "./fx/voice";
import "./settings.css";

const SLIDERS: { key: "master" | "music" | "sfx" | "voice"; label: string; icon: string }[] = [
  { key: "master", label: "General", icon: "🔊" },
  { key: "music", label: "Música", icon: "🎵" },
  { key: "sfx", label: "Efectos", icon: "💥" },
  { key: "voice", label: "Locutor", icon: "🎙" },
];

// Botón de engranaje + ventana de ajustes. Se usa en el menú y en la sala.
export default function SettingsButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [s, setS] = useState<Settings | null>(null);
  const [muted, setM] = useState(false);

  useEffect(() => {
    if (!open) return;
    setS(getSettings());
    setM(isMuted());
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);

  const patch = (p: Partial<Settings>) => setS(setSettings(p));

  return (
    <>
      <button
        className={`settingsBtn ${className}`}
        title="Ajustes"
        aria-label="Ajustes"
        onClick={(e) => {
          e.stopPropagation();
          unlockAudio();
          setOpen(true);
        }}
      >
        ⚙
      </button>
      {open && s && (
        <div className="settingsBack" onClick={() => setOpen(false)}>
          <section className="settingsCard" role="dialog" aria-label="Ajustes" onClick={(e) => e.stopPropagation()}>
            <header>
              <h2>Ajustes</h2>
              <button className="settingsClose" onClick={() => setOpen(false)} aria-label="Cerrar">
                ✕
              </button>
            </header>

            <h3>Calidad gráfica</h3>
            <div className="qualityRow">
              {(Object.keys(QUALITY) as Quality[]).map((q) => (
                <button
                  key={q}
                  className={s.quality === q ? "on" : ""}
                  onClick={() => {
                    sfx.click();
                    patch({ quality: q });
                  }}
                >
                  <strong>{QUALITY[q].label}</strong>
                  <small>{QUALITY[q].hint}</small>
                </button>
              ))}
            </div>

            <h3>
              Sonido
              <label className="muteToggle">
                <input
                  type="checkbox"
                  checked={muted}
                  onChange={(e) => {
                    setMuted(e.target.checked);
                    setM(e.target.checked);
                  }}
                />
                Silenciar todo
              </label>
            </h3>
            {SLIDERS.map((sl) => (
              <label key={sl.key} className={`volRow ${muted ? "dim" : ""}`}>
                <span>
                  {sl.icon} {sl.label}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(s[sl.key] * 100)}
                  onChange={(e) => patch({ [sl.key]: Number(e.target.value) / 100 })}
                  // Al soltar, una muestra del canal para oír cómo queda
                  onPointerUp={() => (sl.key === "voice" ? speak("start") : sfx.click())}
                />
                <output>{Math.round(s[sl.key] * 100)}</output>
              </label>
            ))}
            <p className="settingsNote">Se guardan en este navegador.</p>
          </section>
        </div>
      )}
    </>
  );
}
