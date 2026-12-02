// Estructura para animaciones "cinemáticas" a pantalla completa, al estilo de las
// invocaciones y ataques de los juegos de cartas digitales (referencia: Yu-Gi-Oh! Master Duel).
// PENDIENTE: crear las animaciones. Usar arte, vídeo y sonido propios, no recursos del juego original.

import type { PieceType, Player, Sq } from "@/lib/chess4";

// Momentos de la partida que pueden lanzar una cinemática.
export type CinematicEvent =
  | { kind: "start" }
  | { kind: "capture"; attacker: PieceType; victim: PieceType; by: Player; victimOwner: Player; at: Sq }
  | { kind: "check"; target: Player }
  | { kind: "promotion"; to: PieceType; by: Player; at: Sq }
  | { kind: "eliminated"; player: Player }
  | { kind: "win"; player: Player };

export interface CinematicProps {
  event: CinematicEvent;
  color: string; // color del jugador protagonista
  onDone: () => void; // llamar al terminar para devolver el control al tablero
}

export interface Cinematic {
  id: string;
  // Devuelve true si esta cinemática quiere encargarse del evento.
  matches: (e: CinematicEvent) => boolean;
  // Duración máxima en ms (por seguridad, se corta si no llama a onDone).
  maxDuration: number;
  Component: React.ComponentType<CinematicProps>;
}
