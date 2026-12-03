export const RHYTHMS = {
  bullet: { label: "1 min", minutes: 1, increment: 0, delay: 0 },
  blitz: { label: "3 min", minutes: 3, increment: 0, delay: 0 },
  five: { label: "5 min", minutes: 5, increment: 0, delay: 0 },
  rapid: { label: "10 min", minutes: 10, increment: 0, delay: 0 },
  long: { label: "15 min + 10 s", minutes: 15, increment: 10, delay: 0 },
  delay: { label: "1 min · 15 s de demora", minutes: 1, increment: 0, delay: 15 },
} as const;
export type Rhythm = keyof typeof RHYTHMS;
export const MODE_NAMES = { classic: "Eliminación", ffa: "Individual por puntos", teams: "Equipos 2 contra 2" } as const;
