import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type Board,
  SIZE,
  findKing,
  initialBoard,
  legalMovesFrom,
  makeMove,
  newGame,
  onBoard,
  resign,
  type GameState,
  type Player,
} from "./chess4.ts";

const ALL = [true, true, true, true];
const empty = (): Board => Array.from({ length: SIZE }, () => Array(SIZE).fill(null));

test("el tablero en cruz tiene 160 casillas", () => {
  let n = 0;
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (onBoard(r, c)) n++;
  assert.equal(n, 160);
});

test("posición inicial: 64 piezas y un rey por jugador", () => {
  const b = initialBoard();
  assert.equal(b.flat().filter(Boolean).length, 64);
  for (const p of [0, 1, 2, 3] as Player[]) assert.ok(findKing(b, p));
  assert.deepEqual(findKing(b, 0), { r: 13, c: 7 });
  assert.equal(b[12][3]?.t, "P");
  assert.equal(b[3][1]?.t, "P"); // peón azul
});

test("peones avanzan 1 o 2 en su dirección", () => {
  const b = initialBoard();
  assert.equal(legalMovesFrom(b, { r: 12, c: 5 }, ALL).length, 2); // rojo hacia arriba
  const blue = legalMovesFrom(b, { r: 5, c: 1 }, ALL);
  assert.deepEqual(blue.map((s) => s.c).sort(), [2, 3]); // azul hacia la derecha
});

test("no se puede mover fuera de turno", () => {
  const g = newGame(ALL);
  const res = makeMove(g, 1, { from: { r: 5, c: 1 }, to: { r: 5, c: 2 } });
  assert.equal(res.ok, false);
});

test("el turno gira Rojo -> Azul -> Amarillo -> Verde", () => {
  let g = newGame(ALL);
  const moves = [
    { from: { r: 12, c: 7 }, to: { r: 11, c: 7 } },
    { from: { r: 7, c: 1 }, to: { r: 7, c: 2 } },
    { from: { r: 1, c: 7 }, to: { r: 2, c: 7 } },
    { from: { r: 4, c: 12 }, to: { r: 4, c: 11 } },
  ];
  const turns: number[] = [];
  for (const m of moves) {
    turns.push(g.turn);
    const res = makeMove(g, g.turn, m);
    assert.ok(res.ok, JSON.stringify(res));
    g = res.state;
  }
  assert.deepEqual(turns, [0, 1, 2, 3]);
  assert.equal(g.turn, 0);
});

test("no puedes dejar a tu rey en jaque", () => {
  const b = empty();
  b[13][7] = { t: "K", o: 0 };
  b[12][7] = { t: "R", o: 0 };
  b[5][7] = { t: "R", o: 2 };
  b[0][6] = { t: "K", o: 2 };
  const moves = legalMovesFrom(b, { r: 12, c: 7 }, [true, false, true, false]);
  assert.ok(moves.every((s) => s.c === 7)); // la torre clavada solo se mueve en su columna
});

test("jaque mate elimina al jugador y quita sus piezas", () => {
  const b = empty();
  b[13][7] = { t: "K", o: 0 };
  b[12][6] = { t: "P", o: 0 };
  b[12][7] = { t: "P", o: 0 };
  b[12][8] = { t: "P", o: 0 };
  b[0][6] = { t: "K", o: 2 };
  b[5][3] = { t: "R", o: 2 };
  b[3][0] = { t: "K", o: 1 };
  const g: GameState = { board: b, turn: 2, alive: [true, true, true, false], winner: null, lastMove: null, log: [] };
  const res = makeMove(g, 2, { from: { r: 5, c: 3 }, to: { r: 13, c: 3 } });
  assert.ok(res.ok);
  assert.equal(res.state.alive[0], false);
  assert.equal(findKing(res.state.board, 0), null);
  assert.equal(res.state.turn, 1);
});

test("si quedan dos y uno abandona, gana el otro", () => {
  const g = newGame([true, false, true, false]);
  assert.equal(g.turn, 0);
  const after = resign(g, 0);
  assert.equal(after.winner, 2);
});

test("los peones coronan a dama en la fila central", () => {
  const b = empty();
  b[13][7] = { t: "K", o: 0 };
  b[0][6] = { t: "K", o: 2 };
  b[3][0] = { t: "K", o: 1 };
  b[7][4] = { t: "P", o: 0 };
  const g: GameState = { board: b, turn: 0, alive: [true, true, true, false], winner: null, lastMove: null, log: [] };
  const res = makeMove(g, 0, { from: { r: 7, c: 4 }, to: { r: 6, c: 4 } });
  assert.ok(res.ok);
  assert.equal(res.state.board[6][4]?.t, "Q");
});

test("se puede elegir la pieza al coronar", () => {
  const b: Board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  b[13][7] = { t: "K", o: 0 };
  b[0][6] = { t: "K", o: 2 };
  b[7][4] = { t: "P", o: 0 };
  const g: GameState = { board: b, turn: 0, alive: [true, false, true, false], winner: null, lastMove: null, log: [] };
  const res = makeMove(g, 0, { from: { r: 7, c: 4 }, to: { r: 6, c: 4 }, promo: "N" });
  assert.ok(res.ok);
  assert.equal(res.state.board[6][4]?.t, "N");
});
