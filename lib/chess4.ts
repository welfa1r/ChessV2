// Motor de ajedrez para 4 jugadores (tablero en cruz 14x14).
// Jugadores: 0 = Rojo (abajo), 1 = Azul (izquierda), 2 = Amarillo (arriba), 3 = Verde (derecha).
// Orden de turno en sentido horario: Rojo -> Azul -> Amarillo -> Verde.

export const SIZE = 14;
export type Mode = "classic" | "ffa" | "teams";
const PLAYERS: Player[] = [0, 1, 2, 3];
export type PieceType = "P" | "N" | "B" | "R" | "Q" | "K";
export type Player = 0 | 1 | 2 | 3;
export interface Piece {
  t: PieceType;
  o: Player;
  castleEligible?: true;
  dead?: true;
  promoted?: true;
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
export function isPromotion(board: Board, m: Move, mode?: Mode): boolean {
  const piece = board[m.from.r][m.from.c];
  return !!piece && piece.t === "P" && isPromotionSquare(piece.o, m.to, mode);
}

export function isPromotionSquare(p: Player, sq: Sq, mode?: Mode): boolean {
  if (mode === "teams") return [sq.r <= 3, sq.c >= 10, sq.r >= 10, sq.c <= 3][p];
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
      if (!p || p.dead || !by.includes(p.o)) continue;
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

export function inCheck(board: Board, p: Player, alive: boolean[], mode?: Mode): boolean {
  const k = findKing(board, p);
  return !!k && isAttacked(board, k, PLAYERS.filter(o => o !== p && (alive[o] || mode === "ffa") && !(mode === "teams" && o % 2 === p % 2)));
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

function castleMoves(board: Board, from: Sq, owner: Player, alive: boolean[], mode?: Mode): Sq[] {
  const home = (file: number) => rotateCW({ r: 13, c: file }, owner);
  if (!same(from, home(7)) || inCheck(board, owner, alive, mode)) return [];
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
    if (clear && !inCheck(applyMove(board, { from, to: transit }).board, owner, alive, mode))
      moves.push(home(7 + 2 * step));
  }
  return moves;
}

export function applyMove(board: Board, m: Move, passes: PawnPass[] = [], mode?: Mode): { board: Board; captured: Piece | null } {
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
  next[m.to.r][m.to.c] = piece.t === "P" && isPromotionSquare(piece.o, m.to, mode) ? { t: mode === "ffa" ? "Q" : m.promo ?? "Q", o: piece.o, ...(mode === "ffa" && { promoted: true }) } : { t: piece.t, o: piece.o, ...(piece.promoted && { promoted: true }) };
  return { board: next, captured };
}

export function legalMovesFrom(board: Board, from: Sq, alive: boolean[], passes: PawnPass[] = [], mode?: Mode): Sq[] {
  const piece = board[from.r][from.c];
  if (!piece || piece.dead || !alive[piece.o]) return [];
  const candidates = pseudoMoves(board, from);
  if (piece.t === "K" && piece.castleEligible) candidates.push(...castleMoves(board, from, piece.o, alive, mode));
  if (piece.t === "P") {
    for (const to of pawnAttacks(piece.o, from)) {
      if (onBoard(to.r, to.c) && passedPawn(board, { from, to }, passes)) candidates.push(to);
    }
  }
  return candidates.filter(to => {
    const target = board[to.r][to.c];
    if (mode === "teams" && (target?.t === "K" || target?.o === (piece.o + 2) % 4 ||
      passedPawn(board, { from, to }, passes)?.owner === (piece.o + 2) % 4)) return false;
    const result = applyMove(board, { from, to }, passes, mode);
    let boardAfter = result.board;
    if (result.captured?.t === "K" && !result.captured.dead) {
      const owner = result.captured.o;
      boardAfter = mode === "ffa"
        ? boardAfter.map(row => row.map(x => x?.o === owner ? { ...x, dead: true } : x))
        : removePieces(boardAfter, owner);
    }
    return !inCheck(boardAfter, piece.o, alive, mode);
  });
}

export function hasLegalMove(board: Board, p: Player, alive: boolean[], passes: PawnPass[] = [], mode?: Mode): boolean {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const x = board[r][c];
    if (x && x.o === p && legalMovesFrom(board, { r, c }, alive, passes, mode).length) return true;
  }
  return false;
}

export function removePieces(board: Board, p: Player): Board {
  return board.map((row) => row.map((x) => (x && x.o === p ? null : x)));
}

// ----- Estado de la partida -----

export interface GameState {
  mode?: Mode;
  scores?: number[];
  outcome?: { winners: Player[]; reason: string };
  wandering?: Player[];
  quietPlies?: number;
  repetitions?: Record<string, number>;
  board: Board;
  turn: Player;
  alive: boolean[];
  winner: Player | null;
  passes?: PawnPass[];
  lastMove: (Move & { captureAt?: Sq }) | null;
  log: string[];
}

export function newGame(seated: boolean[], mode: Mode = "classic"): GameState {
  let board = initialBoard();
  const alive = seated.slice();
  for (let p = 0; p < 4; p++) if (!alive[p]) board = removePieces(board, p as Player);
  const first = ([0, 1, 2, 3] as Player[]).find((p) => alive[p]) ?? 0;
  const g: GameState = { mode, ...(mode === "ffa" && { scores: [0, 0, 0, 0] }), board, turn: first, alive, winner: null, lastMove: null, log: ["Empieza la partida."] };
  if (mode !== "classic") g.repetitions = { [positionKey(g)]: 1 };
  return g;
}

function eliminate(g: GameState, p: Player, why: string): void {
  if (!g.alive[p]) return;
  g.alive[p] = false;
  if (g.mode === "ffa") {
    const wanders = why === "abandona" || why === "tiempo agotado";
    g.wandering = (g.wandering ?? []).filter(o => o !== p);
    if (wanders) g.wandering.push(p);
    g.board = g.board.map(row => row.map(x => x?.o === p && !(wanders && x.t === "K") ? { ...x, dead: true } : x));
  } else g.board = removePieces(g.board, p);
  g.log.push(`${PLAYER_NAMES[p]} queda eliminado (${why}).`);
}

function positionKey(g: GameState): string {
  const ranks = g.board.map(row => row.map(p => p ? p.o + p.t + (p.dead ? "d" : "") + (p.castleEligible ? "c" : "") + (p.promoted ? "p" : "") : ".").join("")).join("/");
  const passes = (g.passes ?? []).filter(pass => {
    // Solo importa el derecho si algún rival aún puede ejercerlo antes de que caduque.
    for (let i = 0; i < 4; i++) {
      const p = ((g.turn + i) % 4) as Player;
      if (p === pass.owner) break;
      if (!g.alive[p]) continue;
      for (const delta of pawnAttacks(p, {r:0, c:0})) {
        const r = pass.skipped.r - delta.r, c = pass.skipped.c - delta.c;
        const piece = g.board[r]?.[c];
        if (piece?.o === p && piece.t === "P" && !(g.mode === "teams" && p % 2 === pass.owner % 2)) return true;
      }
    }
    return false;
  });
  return JSON.stringify([ranks, g.turn, g.alive, passes, [...(g.wandering ?? [])].sort()]);
}

function finish(g: GameState, winners: Player[], reason: string) {
  g.outcome = { winners, reason };
  g.winner = winners.length === 1 ? winners[0] : null;
  g.log.push(reason);
}

function finishPoints(g: GameState, reason: string) {
  const high = Math.max(...g.scores!);
  finish(g, PLAYERS.filter(p => g.scores![p] === high), reason);
}

function teamWins(g: GameState, loser: Player, reason: string) {
  finish(g, PLAYERS.filter(p => p % 2 !== loser % 2), reason);
}

function adjudicateDraw(g: GameState, irreversible: boolean) {
  if (!g.mode || g.mode === "classic" || g.outcome) return;
  g.quietPlies = irreversible ? 0 : (g.quietPlies ?? 0) + 1;
  const key = positionKey(g);
  g.repetitions = irreversible ? {} : { ...g.repetitions };
  const n = g.repetitions[key] = (g.repetitions[key] ?? 0) + 1;
  const pieces = g.board.flat();
  const material = pieces.filter(p => p && !p.dead && p.t !== "K");
  const bishops = g.board.flatMap((row, r) => row.flatMap((p,c) => p?.t === "B" ? [(r+c)%2] : []));
  const twoKings = pieces.filter(p => p?.t === "K").length === 2;
  const insufficient = !pieces.some(p => p?.dead) && (material.length === 0 ||
    (twoKings && ((material.length === 1 && material[0]?.t === "N") ||
      (material.length === bishops.length && new Set(bishops).size === 1))));
  const reason = n >= 3 ? "Triple repetición" : insufficient ? "Material insuficiente" :
    g.quietPlies >= 50 * g.alive.filter(Boolean).length ? "Regla de cincuenta jugadas" : null;
  if (!reason) return;
  if (g.scores) {
    for (const p of PLAYERS) if (g.alive[p]) g.scores[p] += 10;
    finishPoints(g, reason);
  } else finish(g, [], reason);
}

function attackers(g: GameState, p: Player): Player[] {
  const king = findKing(g.board, p);
  return king ? PLAYERS.filter(o => o !== p && g.alive[o] && isAttacked(g.board, king, [o])) : [];
}

function awardMate(g: GameState, p: Player, from: Player) {
  const checking = attackers(g, p);
  if (!checking.length) {
    if (!g.wandering?.includes(p)) g.scores![p] += 20;
    for (const o of PLAYERS) if (o !== p && g.alive[o]) g.scores![o] += 10;
  } else {
    for (let i = 0; i < 4; i++) {
      const o = ((4 + from - i) % 4) as Player;
      if (checking.includes(o)) { g.scores![o] += 20; break; }
    }
  }
}

function checkWinner(g: GameState): boolean {
  const left = ([0, 1, 2, 3] as Player[]).filter((p) => g.alive[p]);
  if (g.outcome) return true;
  if (left.length === 1 && g.scores) {
    g.scores[left[0]] += 20 * (g.wandering?.length ?? 0);
    finishPoints(g, "Fin de la partida por puntos.");
    return true;
  }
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
    if (!g.alive[p]) {
      if (g.wandering?.includes(p)) {
        const king = findKing(g.board, p);
        const live = g.alive.slice();
        live[p] = true;
        const moves = king ? legalMovesFrom(g.board, king, live, [], "ffa").filter(s => g.board[s.r][s.c]?.t !== "K" && Math.abs(king.r-s.r) <= 1 && Math.abs(king.c-s.c) <= 1) : [];
        if (king && moves.length) {
          const to = moves[Math.floor(Math.random() * moves.length)];
          g.board = applyMove(g.board, { from: king, to }).board;
        } else {
          awardMate(g, p, from);
          g.wandering = g.wandering.filter(o => o !== p);
          if (king) g.board = g.board.map((row,r) => row.map((x,c) => r===king.r && c===king.c && x ? {...x,dead:true} : x));
        }
      }
      continue;
    }
    g.passes = g.passes?.filter(pass => pass.owner !== p && g.alive[pass.owner]);
    if (hasLegalMove(g.board, p, g.alive, g.passes, g.mode)) {
      g.turn = p;
      if (inCheck(g.board, p, g.alive, g.mode)) g.log.push(`${PLAYER_NAMES[p]} está en jaque.`);
      return;
    }
    if (g.mode === "teams") {
      if (inCheck(g.board, p, g.alive, g.mode)) teamWins(g, p, "Jaque mate por equipos");
      else finish(g, [], "Tablas por ahogado");
      return;
    }
    if (g.scores) awardMate(g, p, from);
    eliminate(g, p, inCheck(g.board, p, g.alive, g.mode) ? "jaque mate" : "ahogado");
  }
  checkWinner(g);
}

export type MoveResult = { ok: true; state: GameState } | { ok: false; error: string };

export function makeMove(state: GameState, player: Player, m: Move): MoveResult {
  if (state.outcome || state.winner !== null) return { ok: false, error: "La partida ha terminado." };
  if (state.turn !== player) return { ok: false, error: "No es tu turno." };
  if (!m?.from || !m.to || !onBoard(m.from.r, m.from.c) || !onBoard(m.to.r, m.to.c))
    return { ok: false, error: "Casilla no válida." };
  const piece = state.board[m.from.r][m.from.c];
  if (!piece || piece.o !== player) return { ok: false, error: "Esa pieza no es tuya." };
  const legal = legalMovesFrom(state.board, m.from, state.alive, state.passes, state.mode);
  if (!legal.some((s) => s.r === m.to.r && s.c === m.to.c)) return { ok: false, error: "Movimiento ilegal." };
  if (m.promo !== undefined && (!PROMO_TYPES.includes(m.promo) || (state.mode === "ffa" && m.promo !== "Q") || !isPromotion(state.board, m, state.mode))) return { ok: false, error: "Pieza de coronación no válida." };

  const g: GameState = { ...state, scores: state.scores?.slice(), alive: state.alive.slice(), log: state.log.slice() };
  const { board, captured } = applyMove(state.board, m, state.passes, state.mode);
  g.board = board;
  const pass = passedPawn(state.board, m, state.passes ?? []);
  g.lastMove = { from: m.from, to: m.to, ...(pass && { captureAt: pass.pawn }) };
  g.passes = (state.passes ?? []).filter(p => !same(p.pawn, pass?.pawn ?? m.to));
  if (piece.t === "P" && (Math.abs(m.from.r - m.to.r) === 2 || Math.abs(m.from.c - m.to.c) === 2)) {
    g.passes.push({ owner: player, pawn: m.to, skipped: { r: (m.from.r + m.to.r) / 2, c: (m.from.c + m.to.c) / 2 } });
  }
  const moved = board[m.to.r][m.to.c]!;
  if (piece.t === "P" && moved.t !== "P") g.log.push(`${PLAYER_NAMES[player]} corona un peón.`);
  if (g.scores) {
    if (captured && !captured.dead) {
      const values = { P: 1, N: 3, B: 5, R: 5, Q: 9, K: 20 };
      g.scores[player] += captured.promoted ? 1 : values[captured.t];
    }
    const checks = PLAYERS.filter(o => {
      const k = findKing(board, o);
      const old = findKing(state.board, o);
      return o !== player && g.alive[o] && k && isAttacked(board,k,[player]) && !(old && isAttacked(state.board,old,[player]));
    }).length;
    if (checks >= 2) g.scores[player] += moved.t === "Q" ? (checks === 2 ? 1 : 5) : (checks === 2 ? 5 : 20);
    if (captured?.t === "K") g.wandering = g.wandering?.filter(o => o !== captured.o);
  }
  if (captured && !captured.dead && captured.t === "K") eliminate(g, captured.o, `${PLAYER_NAMES[player]} le captura el rey`);
  advanceTurn(g, player);
  adjudicateDraw(g, !!captured || piece.t === "P");
  g.log = g.log.slice(-30);
  return { ok: true, state: g };
}

export function resign(state: GameState, player: Player, reason: "abandona" | "tiempo agotado" = "abandona"): GameState {
  if (state.outcome || state.winner !== null || !state.alive[player]) return state;
  const g: GameState = { ...state, scores: state.scores?.slice(), alive: state.alive.slice(), log: state.log.slice() };
  if (g.mode === "teams") {
    teamWins(g, player, PLAYER_NAMES[player] + ": " + reason);
    return g;
  }
  eliminate(g, player, reason);
  if (!checkWinner(g)) {
    if (g.turn === player) advanceTurn(g, player);
    else if (g.mode !== "ffa" && !hasLegalMove(g.board, g.turn, g.alive, g.passes, g.mode)) {
      const stalled = g.turn;
      eliminate(g, stalled, inCheck(g.board, stalled, g.alive) ? "jaque mate" : "ahogado");
      advanceTurn(g, stalled);
    }
  }
  return g;
}

export function canClaimVictory(g: GameState, player: Player): boolean {
  if (!g.scores || g.outcome || !g.alive[player]) return false;
  const others = PLAYERS.filter(p => p !== player && g.alive[p]);
  return others.length === 1 && g.scores[player] > g.scores[others[0]] + 20;
}

export function claimPoints(g: GameState, player: Player): GameState {
  if (!canClaimVictory(g, player)) throw new Error("No se puede reclamar la victoria.");
  const next = { ...g, scores: g.scores!.slice(), log: g.log.slice() };
  const opponent = PLAYERS.find(p => p !== player && g.alive[p])!;
  next.scores[opponent] += 20;
  finishPoints(next, PLAYER_NAMES[player] + " reclama el resultado por puntos.");
  return next;
}
