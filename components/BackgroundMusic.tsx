"use client";

// Música de fondo según la página: "menu" en el inicio y "game" dentro de una sala.
// Arranca con el primer gesto del usuario (los navegadores bloquean el audio antes).

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { setMusicIntensity, setMusicTrack, unlockMusic } from "./fx/music";

export default function BackgroundMusic() {
  const path = usePathname();

  useEffect(() => {
    setMusicTrack(path === "/" ? "menu" : path?.startsWith("/room/") ? "game" : null);
    setMusicIntensity(false); // el duelo final solo dura dentro de su partida
  }, [path]);

  useEffect(() => {
    const unlock = () => unlockMusic();
    const opts = { once: true, capture: true } as const;
    window.addEventListener("pointerdown", unlock, opts);
    window.addEventListener("keydown", unlock, opts);
    return () => {
      window.removeEventListener("pointerdown", unlock, opts);
      window.removeEventListener("keydown", unlock, opts);
    };
  }, []);

  return null;
}
