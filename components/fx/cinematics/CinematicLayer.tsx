"use client";

import { useEffect, useState } from "react";
import { findCinematic } from "./registry";
import type { CinematicEvent } from "./types";

// Capa a pantalla completa que reproduce la cinemática que toque.
// Mientras no haya ninguna registrada (ver registry.ts) no pinta nada.
export function CinematicLayer({ event, color }: { event: (CinematicEvent & { key: number }) | null; color: string }) {
  const [active, setActive] = useState<(CinematicEvent & { key: number }) | null>(null);

  useEffect(() => {
    if (event && findCinematic(event)) setActive(event);
  }, [event]);

  const cinematic = active ? findCinematic(active) : undefined;

  useEffect(() => {
    if (!cinematic) return;
    const t = setTimeout(() => setActive(null), cinematic.maxDuration);
    return () => clearTimeout(t);
  }, [cinematic, active]);

  if (!active || !cinematic) return null;
  const { Component } = cinematic;
  return (
    <div className="cinematic" key={active.key}>
      <Component event={active} color={color} onDone={() => setActive(null)} />
    </div>
  );
}
