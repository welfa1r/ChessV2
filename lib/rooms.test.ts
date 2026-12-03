import { test } from "node:test";
import assert from "node:assert/strict";
import { createRoom, joinRoom, loadRoom, sendTeamNote, toPublic, playMove, rematch, startGame } from "./rooms.ts";

test("la sala espera sin gastar tiempo, elimina al caer la bandera y reinicia el reloj en la revancha", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { id } = await createRoom("host", "Ana");
  assert.match(id, /^[A-Z0-9]{6}$/);
  await joinRoom(id, "blue", "Bruno");
  await joinRoom(id, "yellow", "Cora");
  now += 900_000;
  const started = await startGame(id, "host");
  assert.deepEqual(started.clock?.remainingMs, [600_000, 600_000, 600_000, 0]);

  now += 600_000;
  await assert.rejects(playMove(id, "host", { from: { r: 12, c: 7 }, to: { r: 11, c: 7 } }));
  const after = await loadRoom(id);
  assert.equal(after?.game?.alive[0], false);
  assert.equal(after?.game?.turn, 1);
  now += 600_001;
  assert.equal((await loadRoom(id))?.game?.winner, 2);
  assert.equal((await rematch(id, "host")).clock, undefined);
  assert.deepEqual((await startGame(id, "host")).clock?.remainingMs, [600_000, 600_000, 600_000, 0]);
});

test("relojes con demora e incremento y final por equipos", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (const rhythm of ["delay","long"] as const) {
    const room = await createRoom("host","Ana","teams",rhythm);
    await assert.rejects(startGame(room.id,"host"));
    for (const p of [1,2,3]) await joinRoom(room.id,"p"+p,"Jugador "+p);
    const started = await startGame(room.id,"host");
    now += 20_000;
    const after = await playMove(room.id,"host",{from:{r:12,c:5},to:{r:11,c:5}});
    assert.equal(after.clock?.remainingMs[0], rhythm==="delay" ? 55_000 : 890_000);
    assert.equal(after.clock?.remainingMs[1],started.clock?.remainingMs[1]);
    now += 1_000_000;
    const finished = await loadRoom(room.id);
    assert.equal(finished?.status,"finished");
    assert.deepEqual(finished?.game?.outcome?.winners,[0,2]);
  }
});

test("solo la pareja ve sus mensajes y flechas y la revancha vacía el canal", async () => {
  const room = await createRoom("host","Ana","teams","five");
  for (const p of [1,2,3]) await joinRoom(room.id,"p"+p,"Jugador "+p);
  await startGame(room.id,"host");
  const arrow = {from:{r:12,c:5},to:{r:10,c:5}};
  const updated = await sendTeamNote(room.id,"host","Centro",arrow);
  assert.deepEqual(toPublic(updated,"p2").teamNotes,[{sender:0,text:"Centro",arrow}]);
  for (const token of ["p1","p3",null]) assert.deepEqual(toPublic(updated,token).teamNotes,[]);
  await assert.rejects(sendTeamNote(room.id,"espectador","Hola"));
  await assert.rejects(sendTeamNote(room.id,"host","",{from:{r:0,c:0},to:{r:2,c:2}}));
  const {resignGame} = await import("./rooms.ts");
  await resignGame(room.id,"p1");
  const lobby = await rematch(room.id,"host");
  assert.deepEqual(toPublic(lobby,"host").teamNotes,[]);
  assert.equal(lobby.rhythm,"five");
});
