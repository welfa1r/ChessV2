"use client";

import { getToken, readStoredValue } from "@/lib/browserStorage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Move,
  canClaimVictory,
  PLAYER_COLORS,
  PLAYER_NAMES,
  PROMO_TYPES,
  Player,
  PromoType,
  SIZE,
  Sq,
  findKing,
  inCheck,
  isPromotion,
  legalMovesFrom,
  onBoard,
  rotateCW,
} from "@/lib/chess4";
import type { PublicRoom } from "@/lib/rooms";
import { Banner, Burst, Confetti } from "./fx/Effects";
import { CinematicLayer } from "./fx/cinematics/CinematicLayer";
import { isMuted, setMuted, sfx, unlockAudio } from "./fx/sfx";
import { useGameFx } from "./fx/useGameFx";
import { useBoardCamera } from "./useBoardCamera";
import "./boardCamera.css";
import PieceSprite from "./PieceSprite";
import Board3D from "./board3d/Board3D";
import TestPanel from "./TestPanel";

import VolumeControl from "./VolumeControl";
import { MODE_NAMES, RHYTHMS } from "@/lib/modes";

const POLL_MS = 1000;

function GameClock({ room }: { room: PublicRoom }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (room.status !== "playing") return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [room.status]);
  const { clock, game } = room;
  if (!clock || !game) return null;
  return <ul aria-label="Tiempo por jugador">{room.seats.map((seat, i) => {
    if (!seat) return null;
    const elapsed = room.status === "playing" && game.turn === i ? Math.max(0, now - clock.turnStartedAt - RHYTHMS[room.rhythm].delay * 1000) : 0;
    const seconds = Math.ceil(Math.max(0, clock.remainingMs[i] - elapsed) / 1000);
    return <li key={i}>{seat.name} · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</li>;
  })}</ul>;
}

export default function RoomClient({ id }: { id: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Sq | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [arrowStart, setArrowStart] = useState<Sq | null>(null);
  const [teamText, setTeamText] = useState("");
  const [copied, setCopied] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<Move | null>(null);
  const [muted, setMutedState] = useState(false);
  const fx = useGameFx(room);
  const camera = useBoardCamera();
  // Tablero 3D (WebGL). Si el navegador no puede, o con ?plano en la URL, se usa el tablero plano.
  const [use3D, setUse3D] = useState(true);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("plano")) setUse3D(false);
  }, []);

  const boardRef = useRef<HTMLDivElement>(null);
  const [introOn, setIntroOn] = useState(false);

  useEffect(() => setMutedState(isMuted()), []);

  // Sacudida del tablero al capturar o eliminar.
  useEffect(() => {
    if (!fx.shake) return;
    boardRef.current?.animate(
      [
        { transform: "translate(0,0)" },
        { transform: "translate(-6px,3px) rotate(-0.4deg)" },
        { transform: "translate(5px,-4px) rotate(0.4deg)" },
        { transform: "translate(-3px,2px)" },
        { transform: "translate(0,0)" },
      ],
      { duration: 320, easing: "ease-out" },
    );
  }, [fx.shake]);

  // Las piezas caen sobre el tablero al empezar la partida.
  useEffect(() => {
    if (!fx.intro) return;
    setIntroOn(true);
    const t = setTimeout(() => setIntroOn(false), 1800);
    return () => clearTimeout(t);
  }, [fx.intro]);

  useEffect(() => {
    setToken(getToken());
    try {
      setName(readStoredValue(localStorage, "chess-v2-name") ?? "");
    } catch {}
  }, []);

  const refresh = useCallback(async () => {
    if (!token) return;
    const res = await fetch(`/api/rooms/${id}`, { headers: { "x-player-token": token }, cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error);
      return;
    }
    setRoom((prev) => (prev && prev.version >= data.version ? prev : data));
  }, [id, token]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  async function act(body: object) {
    if (!token) return;
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${id}`, {
        method: "POST",
        headers: { "x-player-token": token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      else setRoom(prev => prev && prev.version > data.version ? prev : data);
      return res.ok;
    } catch {
      setError("No se pudo conectar con la sala. Inténtalo otra vez.");
    }
  }

  const game = room?.game ?? null;
  const you = room?.you ?? null;
  const view = you ?? 0;
  const myTurn = !!game && you !== null && game.turn === you && game.winner === null && room?.status === "playing";

  const targets = useMemo(() => {
    if (!game || !selected || !myTurn) return [];
    return legalMovesFrom(game.board, selected, game.alive, game.passes, game.mode);
  }, [game, selected, myTurn]);

  const checkedKings = useMemo(() => {
    if (!game) return [];
    return ([0, 1, 2, 3] as Player[])
      .filter((p) => game.alive[p] && inCheck(game.board, p, game.alive, game.mode))
      .map((p) => findKing(game.board, p)!)
      .filter(Boolean);
  }, [game]);

  function clickSquare(sq: Sq) {
    if (drawing && room?.mode === "teams" && room.status === "playing") {
      if (!arrowStart) setArrowStart(sq);
      else {
        void act({action:"team", text:"", arrow:{from:arrowStart,to:sq}});
        setArrowStart(null);
        setDrawing(false);
      }
      return;
    }
    if (!game || !myTurn) return;
    const piece = game.board[sq.r][sq.c];
    if (selected && targets.some((t) => t.r === sq.r && t.c === sq.c)) {
      const move: Move = { from: selected, to: sq };
      setSelected(null);
      if (game.mode !== "ffa" && isPromotion(game.board, move, game.mode)) setPendingPromo(move);
      else act({ action: "move", move });
      return;
    }
    if (piece && piece.o === you) {
      sfx.click();
      setSelected(sq);
    } else setSelected(null);
  }

  if (error && !room) {
    return (
      <main className="home">
        <h1>Chess V2</h1>
        <p className="error">{error}</p>
        <a href="/">Volver al inicio</a>
      </main>
    );
  }
  if (!room) return <main className="home">Cargando sala…</main>;

  const link = typeof window !== "undefined" ? window.location.href : "";
  const arrow = room.teamNotes.filter(n => n.arrow).at(-1)?.arrow;
  const seatedCount = room.seats.filter(Boolean).length;

  if (room.status === "lobby" && you === null && seatedCount < 4) {
    return (
      <main className="home">
        <h1>Unirse a la sala {room.id}</h1>
        <p>{MODE_NAMES[room.mode]} · {RHYTHMS[room.rhythm].label} · {seatedCount}/4 jugadores</p>
        <form className="controls" onSubmit={e => {
          e.preventDefault();
          void act({ action: "join", name });
          try { localStorage.setItem("chess-v2-name", name.trim()); } catch {}
        }}>
          <label htmlFor="guest-name">Tu nombre de jugador</label>
          <input id="guest-name" autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} required maxLength={20} />
          <button className="primary" disabled={!name.trim()}>Entrar en la sala de espera</button>
        </form>
        {error && <p role="alert">{error}</p>}
        <a href="/">Volver al inicio</a>
      </main>
    );
  }

  return (
    <main className="room" onPointerDown={unlockAudio}>
      {fx.confetti && !use3D && <Confetti key={fx.confetti.key} color={fx.confetti.color} />}
      <CinematicLayer
        event={fx.cinematic}
        color={fx.cinematic?.color ?? "#fff"}
        delay={use3D && game ? 1300 : 0}
        // En 3D, la caída de dama/torre y la ascensión se hacen dentro del tablero (partículas, esquirlas, cámara)
        skip={(e) =>
          use3D && !!game && ((e.kind === "capture" && (e.victim === "Q" || e.victim === "R")) || (e.kind === "promotion" && e.to === "Q") || e.kind === "eliminated" || e.kind === "win")
        }
      />
      <header className="bar">
        <a href="/" className="logo">Chess V2</a>
        <button className="code" title="Copiar código de la sala" onClick={async () => {
          try { await navigator.clipboard.writeText(room.id); }
          catch { setError("Copia este código: " + room.id); }
        }}>Sala {room.id}</button>
        <button
          className="mute"
          title={muted ? "Activar sonido" : "Silenciar"}
          onClick={() => {
            setMuted(!muted);
            setMutedState(!muted);
          }}
        >
          {muted ? "🔇" : "🔊"}
        </button>
        <button
          onClick={() => {
            navigator.clipboard?.writeText(link);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "¡Copiado!" : "Copiar enlace"}
        </button>
      </header>

      <div className="layout">
        <section className="boardWrap">
          {game ? (
            <div className={`boardCam ${use3D ? "" : "flat"}`}>
            {/* En 3D, coronación, caída y victoria llevan su título dentro del tablero */}
            <Banner banner={use3D && fx.banner && ["promo", "out", "win"].includes(fx.banner.kind) ? null : fx.banner} />
            {use3D ? (
              <Board3D
                arrow={arrow}
                board={game.board}
                lastMove={game.lastMove}
                turn={game.winner ?? game.turn}
                view={view}
                selected={arrowStart ?? selected}
                targets={targets}
                checks={checkedKings}
                mine={you}
                mode={camera.mode}
                camCmd={camera.cmd}
                intro={fx.intro}
                shake={fx.shake}
                burst={fx.burst}
                event={fx.cinematic}
                onSquare={clickSquare}
                onError={() => setUse3D(false)}
              />
            ) : (
            <div
              ref={boardRef}
              className={["board", introOn && "intro", myTurn && "myTurn"].filter(Boolean).join(" ")}
              style={
                {
                  gridTemplateColumns: `repeat(${SIZE}, 1fr)`,
                  "--turn": game.winner === null ? PLAYER_COLORS[game.turn] : PLAYER_COLORS[game.winner],
                } as React.CSSProperties
              }
            >
              {arrow && (() => {
                const from = rotateCW(arrow.from, 4 - view);
                const to = rotateCW(arrow.to, 4 - view);
                const dx = to.c - from.c, dy = to.r - from.r;
                return <span aria-hidden className="teamArrow" style={{
                  left: (from.c + 0.5) * 100 / SIZE + "%", top: (from.r + 0.5) * 100 / SIZE + "%",
                  width: Math.hypot(dx,dy) * 100 / SIZE + "%", transform: `rotate(${Math.atan2(dy,dx)}rad)`,
                }} />;
              })()}
              {Array.from({ length: SIZE * SIZE }, (_, i) => {
                const display = { r: Math.floor(i / SIZE), c: i % SIZE };
                const sq = rotateCW(display, view);
                if (!onBoard(sq.r, sq.c)) return <div key={i} className="void" />;
                const piece = game.board[sq.r][sq.c];
                const dark = (sq.r + sq.c) % 2 === 1;
                const focus = arrowStart ?? selected;
                const isSel = focus?.r === sq.r && focus?.c === sq.c;
                const isTarget = targets.some((t) => t.r === sq.r && t.c === sq.c);
                const lm = game.lastMove;
                const isLast = !!lm && ((lm.from.r === sq.r && lm.from.c === sq.c) || (lm.to.r === sq.r && lm.to.c === sq.c));
                const isCheck = checkedKings.some((k) => k.r === sq.r && k.c === sq.c);
                const cls = ["sq", dark ? "dark" : "light", isSel && "sel", isLast && "last", isCheck && "check"]
                  .filter(Boolean)
                  .join(" ");
                const slide = fx.slide && fx.slide.to.r === sq.r && fx.slide.to.c === sq.c ? fx.slide : null;
                let slideStyle = {};
                if (slide) {
                  const a = rotateCW(slide.from, 4 - view);
                  slideStyle = { "--dx": a.c - display.c, "--dy": a.r - display.r };
                }
                const burst = fx.burst && fx.burst.at.r === sq.r && fx.burst.at.c === sq.c ? fx.burst : null;
                const ghost = fx.ghosts?.pieces.find((g) => g.sq.r === sq.r && g.sq.c === sq.c && !piece);
                return (
                  <button key={i} className={cls} onClick={() => clickSquare(sq)} aria-label={`${sq.r},${sq.c}`}>
                    {piece && (
                      <span
                        key={slide ? `s${slide.key}` : "p"}
                        className={["piece", slide && "slide", piece.o === you && myTurn && "mine"].filter(Boolean).join(" ")}
                        style={{ opacity: piece.dead ? 0.4 : 1, filter: piece.dead ? "grayscale(1)" : undefined, color: PLAYER_COLORS[piece.o], "--i": i % 37, ...slideStyle } as React.CSSProperties}
                      >
                        <PieceSprite owner={piece.o} type={piece.t} />
                      </span>
                    )}
                    {ghost && (
                      <span key={`g${fx.ghosts!.key}`} className="piece ghost" style={{ color: PLAYER_COLORS[ghost.piece.o] }}>
                        <PieceSprite owner={ghost.piece.o} type={ghost.piece.t} />
                      </span>
                    )}
                    {burst && <Burst key={burst.key} color={burst.color} />}
                    {isTarget && <span className={piece ? "ring" : "dot"} />}
                  </button>
                );
              })}
            </div>
            )}
            </div>
          ) : (
            <div className="lobbyNote">
              <p>Sala de espera · {seatedCount}/4 jugadores · {MODE_NAMES[room.mode]} · {RHYTHMS[room.rhythm].label}</p>
              {you === null && seatedCount === 4 ? (
                <>
                  {/* Sala llena sin ti (p. ej. rellenada con bots de prueba): nadie de aquí puede empezarla. */}
                  <p>La sala está llena y no tienes puesto, así que no puedes empezar esta partida.</p>
                  <p>
                    <a className="primaryLink" href="/">
                      Crear otra sala
                    </a>
                  </p>
                </>
              ) : (
                <p>Comparte el código. {room.mode === "classic" ? "Se puede empezar con 2 a 4 jugadores." : "Se necesitan cuatro jugadores."}</p>
              )}
            </div>
          )}
        </section>

        <aside className="side">
          {game && (
            <div className="status">
              {game.outcome ? (
                <strong>{game.outcome.reason} · {game.outcome.winners.length
                  ? game.outcome.winners.map(p => room.seats[p]?.name ?? PLAYER_NAMES[p]).join(" y ") + (game.outcome.winners.length === 1 ? " gana" : " comparten la victoria")
                  : "Tablas"}</strong>
              ) : game.winner !== null ? (
                <strong style={{ color: PLAYER_COLORS[game.winner] }}>
                  ¡Gana {room.seats[game.winner]?.name ?? PLAYER_NAMES[game.winner]}!
                </strong>
              ) : myTurn ? (
                <strong>Te toca mover</strong>
              ) : (
                <span>
                  Turno de{" "}
                  <strong style={{ color: PLAYER_COLORS[game.turn] }}>
                    {room.seats[game.turn]?.name ?? PLAYER_NAMES[game.turn]}
                  </strong>
                </span>
              )}
            </div>
          )}

          {game && (
            <div className="viewCtl">
              <span>Vista:</span>
              <button className={camera.mode === "fixed" ? "on" : ""} onClick={() => camera.setMode("fixed")}>
                Fija
              </button>
              <button className={camera.mode === "free" ? "on" : ""} onClick={() => camera.setMode("free")}>
                Libre 3D
              </button>
              {camera.mode === "free" && (
                <>
                  <button title="Girar a la izquierda" onClick={() => camera.turn(-90)}>
                    ⟲
                  </button>
                  <button title="Girar a la derecha" onClick={() => camera.turn(90)}>
                    ⟳
                  </button>
                  <button onClick={camera.reset}>Centrar</button>
                </>
              )}
            </div>
          )}

          {room.mode === "teams" && room.status === "playing" && you !== null && (
            <details><summary>Canal de equipo</summary>
              <button type="button" aria-pressed={drawing} onClick={() => {
                setDrawing(!drawing); setArrowStart(null); setSelected(null);
              }}>{drawing ? "Cancelar flecha" : "Dibujar flecha"}</button>
              {drawing && <p role="status">{arrowStart ? "Selecciona la casilla de destino." : "Selecciona la casilla de origen."}</p>}
              <ul>{room.teamNotes.map((n,i) => <li key={i}>{room.seats[n.sender]?.name}: {n.text} {n.arrow && `${n.arrow.from.r},${n.arrow.from.c} → ${n.arrow.to.r},${n.arrow.to.c}`}</li>)}</ul>
              <form className="controls" onSubmit={async e => {
                e.preventDefault();
                if (await act({action:"team", text:teamText})) setTeamText("");
              }}>
                <label>Mensaje privado<input required maxLength={160} value={teamText} onChange={e => setTeamText(e.target.value)} /></label>
                <button>Enviar al compañero</button>
              </form>
            </details>
          )}
          <VolumeControl />
          {room.clock && <GameClock room={room} />}
          <TestPanel
            inject={fx.inject}
            roomId={id}
            emptySeats={
              // Solo cuando ya estás sentado (así eres el anfitrión y tu puesto no se ocupa).
              room.status === "lobby" && room.you !== null ? room.seats.flatMap((s, i) => (s ? [] : [i])) : []
            }
            seated={room.you !== null}
            playing={!!game}
          />

          <ul className="seats">
            {room.seats.map((s, i) => {
              const out = game && !game.alive[i];
              const active = game && game.turn === i && game.winner === null;
              return (
                <li
                  key={i}
                  className={[out && "out", active && "active"].filter(Boolean).join(" ")}
                  style={{ "--c": PLAYER_COLORS[i] } as React.CSSProperties}
                >
                  <span className="swatch" style={{ background: PLAYER_COLORS[i] }} />
                  <span className="seatName">
                    {s ? s.name : <em>Libre</em>}
                    {you === i && " (tú)"}
                    {room.mode === "teams" && (i % 2 ? " · Equipo azul/verde" : " · Equipo rojo/amarillo")}
                    {game?.scores && ` · ${game.scores[i]} pts`}
                    {room.hostSeat === i && " · Anfitrión"}
                  </span>
                  <span className="seatColor">{PLAYER_NAMES[i]}</span>
                  {!s && you !== null && room.status === "lobby" && (
                    <button onClick={() => act({ action: "join", name: room.seats[you]?.name, seat: i })}>Cambiar a {PLAYER_NAMES[i]}</button>
                  )}
                </li>
              );
            })}
          </ul>

          {room.status === "lobby" && (
            <div className="controls">
              <input
                placeholder="Tu nombre"
                value={name}
                maxLength={20}
                onChange={(e) => {
                  setName(e.target.value);
                  try {
                    localStorage.setItem("chess-v2-name", e.target.value);
                  } catch {}
                }}
              />
              {you === null ? (
                <button className="primary" onClick={() => act({ action: "join", name })}>
                  Unirse
                </button>
              ) : (
                <>
                  <button onClick={() => act({ action: "join", name })}>Cambiar nombre</button>
                  <button onClick={() => act({ action: "leave" })}>Levantarse</button>
                </>
              )}
              {room.isHost && (
                <button className="primary" disabled={seatedCount < (room.mode === "classic" ? 2 : 4)} onClick={() => act({ action: "start" })}>
                  Empezar partida
                </button>
              )}
            </div>
          )}

          {room.status === "playing" && you !== null && game?.alive[you] && (
            <div className="controls">
              {game && canClaimVictory(game, you) && <button onClick={() => act({action:"claim"})}>Reclamar victoria</button>}
              <button onClick={() => act({ action: "resign" })}>Abandonar</button>
            </div>
          )}
          {room.status === "finished" && room.isHost && (
            <div className="controls">
              <button className="primary" onClick={() => act({ action: "rematch" })}>
                Volver a la sala
              </button>
            </div>
          )}

          {pendingPromo && you !== null && (
            <div className="promo">
              <p>¡Tu peón ha llegado al centro! Elige en qué corona:</p>
              <div className="promoChoices">
                {PROMO_TYPES.map((t: PromoType) => (
                  <button
                    key={t}
                    title={{ Q: "Dama", R: "Torre", B: "Alfil", N: "Caballo" }[t]}
                    onClick={() => {
                      act({ action: "move", move: { ...pendingPromo, promo: t } });
                      setPendingPromo(null);
                    }}
                  >
                    <span className="piece" style={{ color: PLAYER_COLORS[you] }}>
                      <PieceSprite owner={you} type={t} />
                    </span>
                  </button>
                ))}
              </div>
              <button onClick={() => setPendingPromo(null)}>Cancelar</button>
            </div>
          )}

          {error && <p className="error">{error}</p>}

          {game && (
            <ol className="log">
              {game.log
                .slice()
                .reverse()
                .map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
            </ol>
          )}
        </aside>
      </div>
    </main>
  );
}
