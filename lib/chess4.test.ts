import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type Board,
  canClaimVictory,
  claimPoints,
  SIZE,
  findKing,
  initialBoard,
  legalMovesFrom,
  makeMove,
  newGame,
  onBoard,
  resign,
  rotateCW,
  type Move,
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

function play(g: GameState, move: Move): GameState {
  const result = makeMove(g, g.turn, move);
  assert.ok(result.ok, JSON.stringify(result));
  return result.state;
}

function kingsOnly(): GameState {
  const g = newGame(ALL);
  g.board = g.board.map(row => row.map(piece => piece?.t === "K" ? piece : null));
  return g;
}

test("enroque corto y largo desde los cuatro lados", () => {
  for (const owner of [0, 1, 2, 3] as Player[]) {
    for (const short of [true, false]) {
      const g = kingsOnly();
      g.turn = owner;
      const home = (file: number) => rotateCW({ r: 13, c: file }, owner);
      const corner = home(short ? 10 : 3);
      g.board[corner.r][corner.c] = { o: owner, t: "R", castleEligible: true };
      const to = home(short ? 9 : 5);
      const rook = home(short ? 8 : 6);
      const after = play(g, { from: home(7), to });
      assert.deepEqual(after.board[to.r][to.c], { o: owner, t: "K" });
      assert.deepEqual(after.board[rook.r][rook.c], { o: owner, t: "R" });
      assert.equal(after.board[corner.r][corner.c], null);
      assert.equal(g.board[corner.r][corner.c]?.t, "R");
    }
  }
});

test("el rey no puede enrocar desde, por o hacia jaque ni recuperar derechos", () => {
  const g = kingsOnly();
  const move = { from: { r: 13, c: 7 }, to: { r: 13, c: 9 } };
  g.board[13][10] = { t: "R", o: 0, castleEligible: true };
  for (const file of [7, 8, 9]) {
    g.board[10][file] = { t: "R", o: 2 };
    assert.equal(makeMove(g, 0, move).ok, false);
    g.board[10][file] = null;
  }
  g.board[13][8] = { t: "N", o: 0 };
  assert.equal(makeMove(g, 0, move).ok, false);
  g.board[13][8] = null;
  g.board[13][10] = { t: "R", o: 0 };
  assert.equal(makeMove(g, 0, move).ok, false);
});

test("captura al paso tras turnos intermedios y caducidad al completar la vuelta", () => {
  const g = kingsOnly();
  g.board[12][8] = { t: "P", o: 0 };
  g.board[10][9] = { t: "P", o: 3 };
  let next = play(g, { from: { r: 12, c: 8 }, to: { r: 10, c: 8 } });
  next = play(next, { from: { r: 7, c: 0 }, to: { r: 6, c: 0 } });
  next = play(next, { from: { r: 0, c: 6 }, to: { r: 0, c: 7 } });
  const capture = { from: { r: 10, c: 9 }, to: { r: 11, c: 8 } };
  const after = play(next, capture);
  assert.equal(after.board[10][8], null);
  assert.deepEqual(after.board[11][8], { t: "P", o: 3 });
  assert.deepEqual(after.lastMove?.captureAt, { r: 10, c: 8 });
  next = play(next, { from: { r: 6, c: 13 }, to: { r: 5, c: 13 } });
  assert.deepEqual(next.passes, []);
});

test("la captura al paso no puede descubrir un ataque al propio rey", () => {
  const g = kingsOnly();
  g.board[6][13] = null;
  g.board[10][10] = { t: "K", o: 3 };
  g.board[10][9] = { t: "P", o: 3 };
  g.board[10][8] = { t: "P", o: 0 };
  g.board[10][6] = { t: "R", o: 0 };
  g.passes = [{ owner: 0, skipped: { r: 11, c: 8 }, pawn: { r: 10, c: 8 } }];
  g.turn = 3;
  assert.equal(makeMove(g, 3, { from: { r: 10, c: 9 }, to: { r: 11, c: 8 } }).ok, false);
});

test("rechaza coordenadas fraccionarias y coronaciones fuera de la octava fila", () => {
  const g = newGame(ALL);
  assert.equal(makeMove(g, 0, { from: { r: 12.5, c: 5 }, to: { r: 11, c: 5 } }).ok, false);
  assert.equal(makeMove(g, 0, { from: { r: 12, c: 5 }, to: { r: 11, c: 5 }, promo: "Q" }).ok, false);
});

test("en equipos un aliado no amenaza al rey ni puede ser capturado", () => {
  const g = kingsOnly();
  g.mode = "teams";
  g.board[10][7] = { o: 2, t: "R" };
  g.board[11][6] = { o: 0, t: "B" };
  const bishop = { r: 11, c: 6 };
  assert.equal(makeMove(g, 0, { from: bishop, to: { r: 10, c: 7 } }).ok, false);
  assert.ok(makeMove(g, 0, { from: bishop, to: { r: 10, c: 5 } }).ok);
  assert.deepEqual(resign(g, 2).outcome?.winners, [1, 3]);
});

test("en equipos se puede elegir caballo en la undécima y en FFA la dama coronada vale un punto", () => {
  const g = kingsOnly();
  g.mode = "teams";
  g.board[4][4] = { o: 0, t: "P" };
  assert.equal(play(g, { from:{r:4,c:4}, to:{r:3,c:4}, promo:"N" }).board[3][4]?.t,"N");
  g.mode = "ffa";
  g.scores = [0,0,0,0];
  g.board[7][4] = { o:0,t:"P" };
  g.board[6][2] = { o:1,t:"R" };
  const next = play(g,{from:{r:7,c:4},to:{r:6,c:4}});
  assert.equal(next.board[6][4]?.promoted,true);
  assert.equal(play(next,{from:{r:6,c:2},to:{r:6,c:4}}).scores?.[1],1);
  next.board[6][4]!.dead=true;
  assert.equal(play(next,{from:{r:6,c:2},to:{r:6,c:4}}).scores?.[1],0);
});

test("FFA mantiene el ejército inactivo y los puntos pueden ganar desde un puesto eliminado", () => {
  let g = newGame(ALL, "ffa");
  g.scores = [65,0,0,0];
  g = resign(g, 0);
  assert.equal(g.board[12][5]?.dead,true);
  assert.equal(g.board[13][7]?.dead,undefined);
  g = resign(g,1);
  g = resign(g,2);
  assert.deepEqual(g.outcome?.winners,[0]);
  assert.equal(g.scores?.[3],60);
});

test("una tercera posición idéntica termina en tablas para ambos equipos", () => {
  let g = newGame(ALL, "teams");
  for (let cycle = 0; cycle < 2; cycle++) {
    for (const returning of [false,true]) {
      for (const p of [0,1,2,3] as Player[]) {
        const home = rotateCW({r:13,c:4},p);
        const away = rotateCW({r:11,c:5},p);
        g = play(g, {from:returning ? away : home, to:returning ? home : away});
      }
    }
  }
  assert.deepEqual(g.outcome,{winners:[],reason:"Triple repetición"});
});

test("en FFA el mate al llegar el turno suma veinte y las piezas inactivas siguen bloqueando", () => {
  const g = kingsOnly();
  g.mode = "ffa";
  g.turn = 3;
  g.scores = [0,0,0,0];
  for (const c of [6,7,8]) g.board[12][c] = { o:0,t:"P" };
  g.board[5][3] = { o:3,t:"R" };
  const after = play(g,{from:{r:5,c:3},to:{r:13,c:3}});
  assert.equal(after.alive[0],false);
  assert.equal(after.scores?.[3],20);
  assert.equal(after.board[12][7]?.dead,true);
  g.mode="teams";
  const team = play(g,{from:{r:5,c:3},to:{r:13,c:3}});
  assert.deepEqual(team.outcome?.winners,[1,3]);
});

test("reclamar con dos jugadores exige más de veinte puntos y puntúa al rival", () => {
  const g = newGame(ALL, "ffa");
  g.alive = [true,false,true,false];
  g.scores = [20,1,0,0];
  assert.equal(canClaimVictory(g,0),false);
  g.scores[0]++;
  const result = claimPoints(g,0);
  assert.deepEqual(result.scores,[21,1,20,0]);
  assert.deepEqual(result.outcome?.winners,[0]);
  assert.deepEqual(g.scores,[21,1,0,0]);
});
