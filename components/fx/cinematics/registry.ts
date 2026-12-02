import { Summon } from "./Summon";
import type { Cinematic, CinematicEvent } from "./types";

// PENDIENTE: registrar aquí las cinemáticas cuando estén hechas, por ejemplo:
//
//   import { QueenSummon } from "./QueenSummon";
//   export const CINEMATICS: Cinematic[] = [
//     { id: "queen-summon", matches: (e) => e.kind === "promotion" && e.to === "Q", maxDuration: 2500, Component: QueenSummon },
//   ];
//
// Ideas: "invocación" al coronar, ataque al capturar una dama o torre, alarma de jaque,
// destrucción del ejército al eliminar a un jugador, pantalla de victoria.
// Recursos (imágenes, vídeos .webm, sonidos) en /public/fx/.
export const CINEMATICS: Cinematic[] = [
  // Invocación al coronar y al ganar (pieza que cae girando + anillo renderizado con Blender).
  { id: "summon-promotion", matches: (e) => e.kind === "promotion", maxDuration: 2700, Component: Summon },
  { id: "summon-win", matches: (e) => e.kind === "win", maxDuration: 3200, Component: Summon },
];

export function findCinematic(e: CinematicEvent): Cinematic | undefined {
  return CINEMATICS.find((c) => c.matches(e));
}
