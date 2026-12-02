"use client";

import { useEffect, useState } from "react";
import { findCinematic } from "./registry";
import { duckMusic } from "../music";
import type { CinematicEvent } from "./types";

// Capa a pantalla completa que reproduce la cinemática que toque.
// Mientras no haya ninguna registrada (ver registry.ts) no pinta nada.
// delay: en el tablero 3D primero se ve el golpe de rayo sobre la casilla y luego la cinemática.
export function CinematicLayer({
  event,
  color,
  delay = 0,
  skip,
}: {
  event: (CinematicEvent & { key: number }) | null;
  color: string;
  delay?: number;
  // Eventos que ya resuelve otro sistema (el tablero 3D) y no deben salir a pantalla completa.
  skip?: (e: CinematicEvent) => boolean;
}) {
  const [active, setActive] = useState<(CinematicEvent & { key: number }) | null>(null);

  useEffect(() => {
    if (!event) return;
    const c = skip?.(event) ? undefined : findCinematic(event);
    // La música baja mientras dura el efecto (también los que no tienen cinemática a pantalla completa).
    if (event.kind !== "start") duckMusic(delay + (c ? c.maxDuration : 1800));
    if (!c) return;
    if (!delay) return setActive(event);
    const t = setTimeout(() => setActive(event), delay);
    return () => clearTimeout(t);
  }, [event]); // eslint-disable-line react-hooks/exhaustive-deps

  const cinematic = active && !skip?.(active) ? findCinematic(active) : undefined;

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
