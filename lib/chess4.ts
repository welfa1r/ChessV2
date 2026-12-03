// Motor de ajedrez para 4 jugadores (tablero en cruz 14x14).
// Jugadores: 0 = Rojo (abajo), 1 = Azul (izquierda), 2 = Amarillo (arriba), 3 = Verde (derecha).
// Orden de turno en sentido horario: Rojo -> Azul -> Amarillo -> Verde.

export const SIZE = 14;
export type PieceType = "P" | "N" | "B" | "R" | "Q" | "K";
export type Player = 0 | 1 | 2 | 3;
export interface Piece {
  t: PieceType;
  o: Player;
  castleEligible?: true;
}
export type Board = (Piece | null)[][];
export interface Sq {
  r: number;
  c: number;
}
export type PromoType = "Q" | "R" | "B" | "N";
export const PROMO_TYPES: PromoType[] = ["Q", "R", "B", "N"];
export interface Move {
  from: Sq;
  to: Sq;
  // Pieza a la que corona el peón al llegar al centro (por defecto, dama).
  promo?: PromoType;
}

export const PLAYER_NAMES = ["Rojo", "Azul", "Amarillo", "Verde"] as const;
export const PLAYER_COLORS = ["#d64545", "#3b6fd6", "#d6b21f", "#2f9e5a"] as const;

// Dirección "hacia delante" de los peones de cada jugador.
const FORWARD: Sq[] = [
  { r: -1, c: 0 },
  { r: 0, c: 1 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
];

export function onBoard(r: number, c: number): boolean {
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= SIZE || c >= SIZE) return false;
  const edgeR = r < 3 || r > 10;
  const edgeC = c < 3 || c > 10;
  return !(edgeR && edgeC);
}

// Gira una casilla 90º en sentido horario n veces.
export function rotateCW(sq: Sq, n: number): Sq {
  let { r, c } = sq;
  for (let i = 0; i < ((n % 4) + 4) % 4; i++) {
    const nr = c;
    const nc = SIZE - 1 - r;
    r = nr;
    c = nc;
  }
  return { r, c };
}

const BACK_RANK: PieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];

export function initialBoard(): Board {
  const board: Board = Array.from({ length: SIZE }, () => Array<Piece | null>(SIZE).fill(null));
  for (let p = 0; p < 4; p++) {
    for (let i = 0; i < 8; i++) {
      const back = rotateCW({ r: 13, c: 3 + i }, p);
      const pawn = rotateCW({ r: 12, c: 3 + i }, p);
      const t = BACK_RANK[i];
      board[back.r][back.c] = t === "K" || t === "R" ? { t, o: p as Player, castleEligible: true } : { t, o: p as Player };
      board[pawn.r][pawn.c] = { t: "P", o: p as Player };
    }
  }
  return board;
}

function isPawnStart(p: Player, sq: Sq): boolean {
  return [sq.r === 12, sq.c === 1, sq.r === 1, sq.c === 12][p];
}

// Los peones coronan al llegar a la fila central (8ª fila desde su lado).
export function isPromotion(board: Board, m: Move): boolean {
  const piece = board[m.from.r][m.from.c];
  return !!piece && piece.t === "P" && isPromotionSquare(piece.o, m.to);
}

export function isPromotionSquare(p: Player, sq: Sq): boolean {
  return [sq.r <= 6, sq.c >= 7, sq.r >= 7, sq.c <= 6][p];
}

const KNIGHT = [
  [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1],
];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Movimientos sin comprobar si el propio rey queda en jaque.
export function pseudoMoves(board: Board, from: Sq): Sq[] {
  const piece = board[from.r][from.c];
  if (!piece) return [];
  const out: Sq[] = [];
  const canLand = (r: number, c: number) => {
    if (!onBoard(r, c)) return false;
    const t = board[r][c];
    return !t || t.o !== piece.o;
  };
  const slide = (dirs: number[][]) => {
    for (const [dr, dc] of dirs) {
      let r = from.r + dr;
      let c = from.c + dc;
      while (onBoard(r, c)) {
        const t = board[r][c];
        if (t) {
          if (t.o !== piece.o) out.push({ r, c });
          break;
        }
        out.push({ r, c });
        r += dr;
        c += dc;
      }
    }
  };
  switch (piece.t) {
    case "N":
      for (const [dr, dc] of KNIGHT) if (canLand(from.r + dr, from.c + dc)) out.push({ r: from.r + dr, c: from.c + dc });
      break;
    case "K":
      for (const [dr, dc] of [...DIAG, ...ORTHO]) if (canLand(from.r + dr, from.c + dc)) out.push({ r: from.r + dr, c: from.c + dc });
      break;
    case "B":
      slide(DIAG);
      break;
    case "R":
      slide(ORTHO);
      break;
    case "Q":
      slide([...DIAG, ...ORTHO]);
      break;
    case "P": {
      const f = FORWARD[piece.o];
      const r1 = from.r + f.r;
      const c1 = from.c + f.c;
      if (onBoard(r1, c1) && !board[r1][c1]) {
        out.push({ r: r1, c: c1 });
        const r2 = r1 + f.r;
        const c2 = c1 + f.c;
        if (isPawnStart(piece.o, from) && onBoard(r2, c2) && !board[r2][c2]) out.push({ r: r2, c: c2 });
      }
      for (const sq of pawnAttacks(piece.o, from)) {
        if (!onBoard(sq.r, sq.c)) continue;
        const t = board[sq.r][sq.c];
        if (t && t.o !== piece.o) out.push(sq);
      }
      break;
    }
  }
  return out;
}

function pawnAttacks(p: Player, from: Sq): Sq[] {
  const f = FORWARD[p];
  if (f.r !== 0) return [{ r: from.r + f.r, c: from.c - 1 }, { r: from.r + f.r, c: from.c + 1 }];
  return [{ r: from.r - 1, c: from.c + f.c }, { r: from.r + 1, c: from.c + f.c }];
}

// ¿Ataca alguna pieza de `by` la casilla `sq`?
export function isAttacked(board: Board, sq: Sq, by: Player[]): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = board[r][c];
      if (!p || !by.includes(p.o)) continue;
      if (p.t === "P") {
        if (pawnAttacks(p.o, { r, c }).some((a) => a.r === sq.r && a.c === sq.c)) return true;
        continue;
      }
      if (pseudoMoves(board, { r, c }).some((m) => m.r === sq.r && m.c === sq.c)) return true;
    }
  }
  return false;
}

export function findKing(board: Board, p: Player): Sq | null {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const x = board[r][c];
    if (x && x.o === p && x.t === "K") return { r, c };
  }
  return null;
}

export function opponents(p: Player, alive: boolean[]): Player[] {
  return ([0, 1, 2, 3] as Player[]).filter((o) => o !== p && alive[o]);
}

export function inCheck(board: Board, p: Player, alive: boolean[]): boolean {
  const k = findKing(board, p);
  return !!k && isAttacked(board, k, opponents(p, alive));
}

interface PawnPass {
  owner: Player;
  skipped: Sq;
  pawn: Sq;
}

const same = (a: Sq, b: Sq) => a.r === b.r && a.c === b.c;

function passedPawn(board: Board, m: Move, passes: PawnPass[]) {
  const piece = board[m.from.r][m.from.c];
  if (piece?.t !== "P" || board[m.to.r][m.to.c]) return;
  return passes.find(p => p.owner !== piece.o && same(p.skipped, m.to)
    && board[p.pawn.r][p.pawn.c]?.t === "P" && board[p.pawn.r][p.pawn.c]?.o === p.owner
    && pawnAttacks(piece.o, m.from).some(sq => same(sq, m.to)));
}

function castleMoves(board: Board, from: Sq, owner: Player, alive: boolean[]): Sq[] {
  const home = (file: number) => rotateCW({ r: 13, c: file }, owner);
  if (!same(from, home(7)) || inCheck(board, owner, alive)) return [];
  const moves: Sq[] = [];
  for (const file of [3, 10]) {
    const corner = home(file);
    const rook = board[corner.r][corner.c];
    if (rook?.t !== "R" || rook.o !== owner || !rook.castleEligible) continue;
    const step = Math.sign(file - 7);
    let clear = true;
    for (let i = 7 + step; i !== file; i += step) {
      const sq = home(i);
      if (board[sq.r][sq.c]) clear = false;
    }
    const transit = home(7 + step);
    if (clear && !inCheck(applyMove(board, { from, to: transit }).board, owner, alive))
      moves.push(home(7 + 2 * step));
  }
  return moves;
}

export function applyMove(board: Board, m: Move, passes: PawnPass[] = []): { board: Board; captured: Piece | null } {
  const next = board.map((row) => row.slice());
  const piece = next[m.from.r][m.from.c]!;
  const captureAt = passedPawn(board, m, passes)?.pawn ?? m.to;
  const captured = next[captureAt.r][captureAt.c];
  next[captureAt.r][captureAt.c] = null;
  if (piece.t === "K" && (Math.abs(m.from.r - m.to.r) === 2 || Math.abs(m.from.c - m.to.c) === 2)) {
    const short = same(m.to, rotateCW({ r: 13, c: 9 }, piece.o));
    const corner = rotateCW({ r: 13, c: short ? 10 : 3 }, piece.o);
    next[corner.r][corner.c] = null;
    next[(m.from.r + m.to.r) / 2][(m.from.c + m.to.c) / 2] = { t: "R", o: piece.o };
  }
  next[m.from.r][m.from.c] = null;
  next[m.to.r][m.to.c] = piece.t === "P" && isPromotionSquare(piece.o, m.to) ? { t: m.promo ?? "Q", o: piece.o } : { t: piece.t, o: piece.o };
  return { board: next, captured };
}

export function legalMovesFrom(board: Board, from: Sq, alive: boolean[], passes: PawnPass[] = []): Sq[] {
  const piece = board[from.r][from.c];
  if (!piece || !alive[piece.o]) return [];
  const candidates = pseudoMoves(board, from);
  if (piece.t === "K" && piece.castleEligible) candidates.push(...castleMoves(board, from, piece.o, alive));
  if (piece.t === "P") {
    for (const to of pawnAttacks(piece.o, from)) {
      if (onBoard(to.r, to.c) && passedPawn(board, { from, to }, passes)) candidates.push(to);
    }
  }
  return candidates.filter(to => {
    const result = applyMove(board, { from, to }, passes);
    const boardAfter = result.captured?.t === "K" ? removePieces(result.board, result.captured.o) : result.board;
    return !inCheck(boardAfter, piece.o, alive);
  });
}

export function hasLegalMove(board: Board, p: Player, alive: boolean[], passes: PawnPass[] = []): boolean {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const x = board[r][c];
    if (x && x.o === p && legalMovesFrom(board, { r, c }, alive, passes).length) return true;
  }
  return false;
}

export function removePieces(board: Board, p: Player): Board {
  return board.map((row) => row.map((x) => (x && x.o === p ? null : x)));
}

// ----- Estado de la partida -----

export interface GameState {
  board: Board;
  turn: Player;
  alive: boolean[];
  winner: Player | null;
  passes?: PawnPass[];
  lastMove: (Move & { captureAt?: Sq }) | null;
  log: string[];
}

export function newGame(seated: boolean[]): GameState {
  let board = initialBoard();
  const alive = seated.slice();
  for (let p = 0; p < 4; p++) if (!alive[p]) board = removePieces(board, p as Player);
  const first = ([0, 1, 2, 3] as Player[]).find((p) => alive[p]) ?? 0;
  return { board, turn: first, alive, winner: null, lastMove: null, log: ["Empieza la partida."] };
}

function eliminate(g: GameState, p: Player, why: string): void {
  if (!g.alive[p]) return;
  g.alive[p] = false;
  g.board = removePieces(g.board, p);
  g.log.push(`${PLAYER_NAMES[p]} queda eliminado (${why}).`);
}

function checkWinner(g: GameState): boolean {
  const left = ([0, 1, 2, 3] as Player[]).filter((p) => g.alive[p]);
  if (left.length === 1) {
    g.winner = left[0];
    g.log.push(`¡${PLAYER_NAMES[left[0]]} gana la partida!`);
    return true;
  }
  return false;
}

// Pasa el turno al siguiente jugador vivo y elimina a quien no pueda mover.
function advanceTurn(g: GameState, from: Player): void {
  let p = from;
  for (let i = 0; i < 8; i++) {
    if (checkWinner(g)) return;
    p = ((p + 1) % 4) as Player;
    if (!g.alive[p]) continue;
    g.passes = g.passes?.filter(pass => pass.owner !== p && g.alive[pass.owner]);
    if (hasLegalMove(g.board, p, g.alive, g.passes)) {
      g.turn = p;
      if (inCheck(g.board, p, g.alive)) g.log.push(`${PLAYER_NAMES[p]} está en jaque.`);
      return;
    }
    eliminate(g, p, inCheck(g.board, p, g.alive) ? "jaque mate" : "ahogado");
  }
  checkWinner(g);
}

export type MoveResult = { ok: true; state: GameState } | { ok: false; error: string };

export function makeMove(state: GameState, player: Player, m: Move): MoveResult {
  if (state.winner !== null) return { ok: false, error: "La partida ha terminado." };
  if (state.turn !== player) return { ok: false, error: "No es tu turno." };
  if (!m?.from || !m.to || !onBoard(m.from.r, m.from.c) || !onBoard(m.to.r, m.to.c))
    return { ok: false, error: "Casilla no válida." };
  const piece = state.board[m.from.r][m.from.c];
  if (!piece || piece.o !== player) return { ok: false, error: "Esa pieza no es tuya." };
  const legal = legalMovesFrom(state.board, m.from, state.alive, state.passes);
  if (!legal.some((s) => s.r === m.to.r && s.c === m.to.c)) return { ok: false, error: "Movimiento ilegal." };
  if (m.promo !== undefined && (!PROMO_TYPES.includes(m.promo) || !isPromotion(state.board, m))) return { ok: false, error: "Pieza de coronación no válida." };

  const g: GameState = { ...state, alive: state.alive.slice(), log: state.log.slice() };
  const { board, captured } = applyMove(state.board, m, state.passes);
  g.board = board;
  const pass = passedPawn(state.board, m, state.passes ?? []);
  g.lastMove = { from: m.from, to: m.to, ...(pass && { captureAt: pass.pawn }) };
  g.passes = (state.passes ?? []).filter(p => !same(p.pawn, pass?.pawn ?? m.to));
  if (piece.t === "P" && (Math.abs(m.from.r - m.to.r) === 2 || Math.abs(m.from.c - m.to.c) === 2)) {
    g.passes.push({ owner: player, pawn: m.to, skipped: { r: (m.from.r + m.to.r) / 2, c: (m.from.c + m.to.c) / 2 } });
  }
  const moved = board[m.to.r][m.to.c]!;
  if (piece.t === "P" && moved.t !== "P") g.log.push(`${PLAYER_NAMES[player]} corona un peón.`);
  if (captured && captured.t === "K") eliminate(g, captured.o, `${PLAYER_NAMES[player]} le captura el rey`);
  advanceTurn(g, player);
  g.log = g.log.slice(-30);
  return { ok: true, state: g };
}

export function resign(state: GameState, player: Player): GameState {
  if (state.winner !== null || !state.alive[player]) return state;
  const g: GameState = { ...state, alive: state.alive.slice(), log: state.log.slice() };
  eliminate(g, player, "abandona");
  if (!checkWinner(g)) {
    if (g.turn === player) advanceTurn(g, player);
    else if (!hasLegalMove(g.board, g.turn, g.alive, g.passes)) {
      const stalled = g.turn;
      eliminate(g, stalled, inCheck(g.board, stalled, g.alive) ? "jaque mate" : "ahogado");
      advanceTurn(g, stalled);
    }
  }
  return g;
}
