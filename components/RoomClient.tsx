"use client";

import { readStoredValue } from "@/lib/browserStorage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Move,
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
  initialBoard,
  onBoard,
  removePieces,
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
import { addBot, getBots, removeBot, useBots, type BotLevel } from "./bots";
import { uid } from "./uid";
import SettingsButton from "./SettingsPanel";

const POLL_MS = 1000;

function getToken(): string {
  try {
    let t = readStoredValue(localStorage, "chess-v2-token");
    if (!t) {
      t = uid();
      localStorage.setItem("chess-v2-token", t);
    }
    return t;
  } catch {
    return (globalThis as { __t?: string }).__t ??= uid();
  }
}

export default function RoomClient({ id }: { id: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Sq | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<Move | null>(null);
  const [muted, setMutedState] = useState(false);
  const fx = useGameFx(room);
  // Bots: el anfitrión los sienta y su navegador juega por ellos (components/bots.ts).
  useBots(room);
  const [botLevel, setBotLevel] = useState<BotLevel>("normal");
  const [botBusy, setBotBusy] = useState(false);
  async function fillWithBots() {
    if (!room) return;
    setBotBusy(true);
    try {
      for (let i = 0; i < 4; i++) if (!room.seats[i]) await addBot(room.id, i as Player, botLevel);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo añadir el bot.");
    } finally {
      setBotBusy(false);
    }
  }
  async function oneBot(seat: Player, add: boolean) {
    if (!room) return;
    setBotBusy(true);
    try {
      if (add) await addBot(room.id, seat, botLevel);
      else await removeBot(room.id, seat);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar el bot.");
    } finally {
      setBotBusy(false);
    }
  }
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
    setRoom((prev) => (prev && prev.version === data.version ? prev : data));
  }, [id, token]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  async function act(body: object) {
    if (!token) return;
    setError(null);
    const res = await fetch(`/api/rooms/${id}`, {
      method: "POST",
      headers: { "x-player-token": token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error);
    else setRoom(data);
  }

  // Llegada desde el menú (crear o unirse): te sienta solo con tu nombre en el primer color libre.
  const autoDone = useRef(false);
  useEffect(() => {
    if (!room || autoDone.current) return;
    if (!new URLSearchParams(location.search).has("auto")) return;
    autoDone.current = true;
    history.replaceState(null, "", location.pathname);
    if (room.status === "lobby" && room.you === null && room.seats.some((s) => !s)) act({ action: "join", name: name || "Jugador" });
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps

  const game = room?.game ?? null;
  const you = room?.you ?? null;
  const view = you ?? 0;
  const myTurn = !!game && you !== null && game.turn === you && game.winner === null && room?.status === "playing";

  const targets = useMemo(() => {
    if (!game || !selected || !myTurn) return [];
    return legalMovesFrom(game.board, selected, game.alive, game.passes);
  }, [game, selected, myTurn]);

  const checkedKings = useMemo(() => {
    if (!game) return [];
    return ([0, 1, 2, 3] as Player[])
      .filter((p) => game.alive[p] && inCheck(game.board, p, game.alive))
      .map((p) => findKing(game.board, p)!)
      .filter(Boolean);
  }, [game]);

  function clickSquare(sq: Sq) {
    if (!game || !myTurn) return;
    const piece = game.board[sq.r][sq.c];
    if (selected && targets.some((t) => t.r === sq.r && t.c === sq.c)) {
      const move: Move = { from: selected, to: sq };
      setSelected(null);
      if (isPromotion(game.board, move)) setPendingPromo(move);
      else act({ action: "move", move });
      return;
    }
    if (piece && piece.o === you) {
      sfx.click();
      setSelected(sq);
    } else setSelected(null);
  }

  const lobbyBoard = useMemo(() => {
    let b = initialBoard();
    room?.seats.forEach((st, i) => {
      if (!st) b = removePieces(b, i as Player);
    });
    return b;
  }, [room?.seats.map((x) => (x ? 1 : 0)).join("")]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const seatedCount = room.seats.filter(Boolean).length;
  const lobbyCard = room && (
            <div className="lobbyNote">
                <p>Esperando jugadores ({seatedCount}/4).</p>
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
                  <div className="invite">
                    <p>Invita a tus amigos con este código:</p>
                    <div className="inviteCode">{room.id}</div>
                    <div className="inviteBtns">
                      <button
                        className="primary"
                        onClick={() => {
                          navigator.clipboard?.writeText(link);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        }}
                      >
                        {copied ? "¡Copiado!" : "📋 Copiar enlace"}
                      </button>
                      <button onClick={() => navigator.clipboard?.writeText(room.id)}>Copiar código</button>
                    </div>
                    {room.isHost && you !== null && (
                      <button className="primary inviteStart" disabled={seatedCount < 2} onClick={() => act({ action: "start" })}>
                        ⚔ Empezar partida {seatedCount < 2 ? "(falta 1 jugador)" : `(${seatedCount} jugadores)`}
                      </button>
                    )}
                    {room.isHost && you !== null && seatedCount < 4 && (
                      <div className="botBox">
                        <span>¿Sin amigos a mano? Juega contra bots:</span>
                        <div className="botLevel" role="radiogroup" aria-label="Dificultad de los bots">
                          {(["facil", "normal"] as BotLevel[]).map((l) => (
                            <button key={l} role="radio" aria-checked={botLevel === l} className={botLevel === l ? "on" : ""} onClick={() => setBotLevel(l)}>
                              {l === "facil" ? "Fácil" : "Normal"}
                            </button>
                          ))}
                        </div>
                        <button className="botFill" disabled={botBusy} onClick={fillWithBots}>
                          🤖 Llenar con bots ({4 - seatedCount})
                        </button>
                      </div>
                    )}
                    <p className="inviteHint">
                      {you === null
                        ? "Elige tu color en la lista de la derecha para sentarte."
                        : room.isHost
                          ? "Puedes empezar con 2, 3 o 4 jugadores."
                          : "Espera a que el anfitrión empiece la partida."}
                    </p>
                  </div>
                )}
              </div>
  );

  return (
    <main className="room" onPointerDown={unlockAudio}>
      {fx.confetti && !use3D && <Confetti key={fx.confetti.key} color={fx.confetti.color} />}
      <CinematicLayer
        event={fx.cinematic}
        color={fx.cinematic?.color ?? "#fff"}
        delay={use3D && game ? 1300 : 0}
        // En 3D, la caída de dama/torre y la ascensión se hacen dentro del tablero (partículas, esquirlas, cámara)
        skip={(e) =>
          use3D && !!game && ((e.kind === "capture" && (e.victim === "Q" || e.victim === "R")) || e.kind === "promotion" || e.kind === "eliminated" || e.kind === "win")
        }
      />
      <header className="bar">
        <a href="/" className="logo">Chess V2</a>
        <span className="code">Sala {room.id}</span>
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
        <SettingsButton />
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
          {game || use3D ? (
            // Un solo tablero 3D para la sala de espera y la partida: al empezar no se vuelve a montar
            <div className={`boardCam ${use3D ? "" : "flat"} ${game ? "" : "lobby3d"}`}>
            {/* En 3D, coronación, caída y victoria llevan su título dentro del tablero */}
            <Banner banner={use3D && fx.banner && ["promo", "out", "win"].includes(fx.banner.kind) ? null : fx.banner} />
            {use3D ? (
              <Board3D
                board={game ? game.board : lobbyBoard}
                lastMove={game ? game.lastMove : null}
                turn={game ? game.winner ?? game.turn : ((you ?? 0) as Player)}
                view={view}
                selected={game ? selected : null}
                targets={game ? targets : []}
                checks={game ? checkedKings : []}
                mine={you}
                mode={game ? camera.mode : "fixed"}
                camCmd={camera.cmd}
                intro={fx.intro}
                shake={fx.shake}
                burst={fx.burst}
                event={fx.cinematic}
                onSquare={game ? clickSquare : () => {}}
                onError={() => setUse3D(false)}
              />
            ) : game ? (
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
              {Array.from({ length: SIZE * SIZE }, (_, i) => {
                const display = { r: Math.floor(i / SIZE), c: i % SIZE };
                const sq = rotateCW(display, view);
                if (!onBoard(sq.r, sq.c)) return <div key={i} className="void" />;
                const piece = game.board[sq.r][sq.c];
                const dark = (sq.r + sq.c) % 2 === 1;
                const isSel = selected?.r === sq.r && selected?.c === sq.c;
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
                        style={{ color: PLAYER_COLORS[piece.o], "--i": i % 37, ...slideStyle } as React.CSSProperties}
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
            ) : null}
            {!game && <div className="lobbyOverlay">{lobbyCard}</div>}
            </div>
          ) : (
            lobbyCard
          )}
        </section>

        <aside className="side">
          {game && (
            <div className="status">
              {game.winner !== null ? (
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
                  </span>
                  <span className="seatColor">{PLAYER_NAMES[i]}</span>
                  {!s && you === null && room.status === "lobby" && (
                    <button onClick={() => act({ action: "join", name: name || "Jugador", seat: i })}>Sentarse</button>
                  )}
                  {/* El anfitrión puede poner o quitar un bot en cada color mientras espera */}
                  {room.isHost && you !== null && room.status === "lobby" && !s && (
                    <button className="seatBot" disabled={botBusy} title="Poner un bot en este color" onClick={() => oneBot(i as Player, true)}>
                      🤖 Bot
                    </button>
                  )}
                  {room.isHost && room.status === "lobby" && s && getBots(room.id)[i as Player] && (
                    <button className="seatBot" disabled={botBusy} title="Quitar el bot" onClick={() => oneBot(i as Player, false)}>
                      ✕
                    </button>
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
                <button className="primary" onClick={() => act({ action: "join", name: name || "Jugador" })}>
                  Unirse
                </button>
              ) : (
                <>
                  <button onClick={() => act({ action: "join", name: name || "Jugador" })}>Cambiar nombre</button>
                  <button onClick={() => act({ action: "leave" })}>Levantarse</button>
                </>
              )}
              {room.isHost && (
                <button className="primary" disabled={seatedCount < 2} onClick={() => act({ action: "start" })}>
                  Empezar partida
                </button>
              )}
            </div>
          )}

          {room.status === "playing" && you !== null && game?.alive[you] && (
            <div className="controls">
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
