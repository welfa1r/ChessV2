"use client";

import { useEffect, useMemo, useState } from "react";
import { PLAYER_COLORS } from "@/lib/chess4";
import type { BannerFx } from "./useGameFx";

// Partículas que salen disparadas de la casilla al capturar.
export function Burst({ color }: { color: string }) {
  const parts = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        angle: (360 / 14) * i + Math.random() * 20,
        dist: 70 + Math.random() * 90,
        size: 4 + Math.random() * 6,
      })),
    [],
  );
  return (
    <span className="burst" aria-hidden>
      <span className="shock" style={{ borderColor: color }} />
      {parts.map((p, i) => (
        <span
          key={i}
          className="spark"
          style={
            {
              background: i % 3 === 0 ? "#fff6c2" : color,
              width: p.size,
              height: p.size,
              "--a": `${p.angle}deg`,
              "--d": `${p.dist}%`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

// Texto grande que aparece en mitad del tablero.
export function Banner({ banner }: { banner: BannerFx | null }) {
  const [visible, setVisible] = useState<BannerFx | null>(null);
  useEffect(() => {
    if (!banner) return;
    setVisible(banner);
    const t = setTimeout(() => setVisible(null), banner.kind === "win" ? 4000 : 1700);
    return () => clearTimeout(t);
  }, [banner]);
  if (!visible) return null;
  return (
    <div key={visible.key} className={`banner banner-${visible.kind}`} aria-live="polite">
      <span style={{ color: visible.color, textShadow: `0 0 24px ${visible.color}, 0 4px 0 #000` }}>{visible.text}</span>
    </div>
  );
}

// Lluvia de confeti para la victoria.
export function Confetti({ color }: { color: string }) {
  const bits = useMemo(
    () =>
      Array.from({ length: 140 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 1.2,
        dur: 2.4 + Math.random() * 2,
        size: 6 + Math.random() * 8,
        rot: Math.random() * 720 - 360,
        drift: Math.random() * 30 - 15,
        color: i % 2 === 0 ? color : [...PLAYER_COLORS, "#ffffff", "#ffd700"][i % 6],
      })),
    [color],
  );
  return (
    <div className="confetti" aria-hidden>
      {bits.map((b, i) => (
        <span
          key={i}
          style={
            {
              left: `${b.left}%`,
              width: b.size,
              height: b.size * 0.45,
              background: b.color,
              animationDelay: `${b.delay}s`,
              animationDuration: `${b.dur}s`,
              "--rot": `${b.rot}deg`,
              "--drift": `${b.drift}vw`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
