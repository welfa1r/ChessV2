"use client";

import { useEffect, useRef } from "react";

const COLORS = ["#d64545", "#3b6fd6", "#d6b21f", "#2f9e5a"];

// Fondo animado: chispas de los 4 colores que suben y giran alrededor del centro.
export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let w = 0;
    let h = 0;
    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const N = reduce ? 40 : 160;
    const parts = Array.from({ length: N }, () => spawn(true));

    function spawn(anywhere: boolean) {
      return {
        x: Math.random() * (w || 1200),
        y: anywhere ? Math.random() * (h || 800) : (h || 800) + 10,
        r: Math.random() * 2 + 0.4,
        vy: -(Math.random() * 0.6 + 0.15),
        vx: (Math.random() - 0.5) * 0.2,
        c: COLORS[Math.floor(Math.random() * 4)],
        a: Math.random() * 0.6 + 0.2,
        tw: Math.random() * Math.PI * 2,
      };
    }

    let t = 0;
    const frame = () => {
      t += 0.016;
      ctx.clearRect(0, 0, w, h);
      // Halo central que respira
      const g = ctx.createRadialGradient(w / 2, h * 0.38, 0, w / 2, h * 0.38, Math.max(w, h) * 0.6);
      const pulse = 0.18 + Math.sin(t * 0.8) * 0.05;
      g.addColorStop(0, `rgba(120, 100, 255, ${pulse})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      for (const p of parts) {
        p.x += p.vx + Math.sin(t + p.tw) * 0.15;
        p.y += p.vy;
        if (p.y < -10) Object.assign(p, spawn(false));
        const alpha = p.a * (0.6 + Math.sin(t * 3 + p.tw) * 0.4);
        ctx.beginPath();
        ctx.fillStyle = p.c;
        ctx.globalAlpha = alpha;
        ctx.shadowBlur = 8;
        ctx.shadowColor = p.c;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="starfield" aria-hidden />;
}
