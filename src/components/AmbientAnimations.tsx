import React, { useEffect, useRef } from "react";

interface SplashConstellationProps {
  isLight: boolean;
  isSync: boolean;
}

const DARK_PALETTE = ["#a855f7", "#22c55e", "#38bdf8", "#c084fc"];
const LIGHT_PALETTE = ["#7e22ce", "#16a34a", "#0284c7", "#6366f1"];

export const SplashConstellationCanvas: React.FC<SplashConstellationProps> = ({
  isLight,
  isSync,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ isLight, isSync });
  useEffect(() => {
    stateRef.current = { isLight, isSync };
  }, [isLight, isSync]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const COUNT = 40;
    const nodes = Array.from({ length: COUNT }, (_, i) => ({
      phi: Math.acos(1 - (2 * (i + 0.5)) / COUNT),
      theta: Math.PI * (1 + Math.sqrt(5)) * i,
      radius: 96 + (i % 3) * 18,
      idx: i,
      seed: i * 0.65,
    }));

    let rafId = 0;
    const draw = (t: number) => {
      const { isLight: light, isSync: sync } = stateRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        if (
          canvas.width !== Math.round(rect.width * dpr) ||
          canvas.height !== Math.round(rect.height * dpr)
        ) {
          canvas.width = Math.round(rect.width * dpr);
          canvas.height = Math.round(rect.height * dpr);
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const w = rect.width;
          const h = rect.height;
          ctx.clearRect(0, 0, w, h);

          const cx = w / 2;
          const cy = h / 2;
          const rotY = t * (sync ? 0.0012 : 0.00075);
          const rotX = Math.sin(t * 0.0005) * 0.38;
          const palette = light ? LIGHT_PALETTE : DARK_PALETTE;

          const pts = nodes.map((n) => {
            const pulse = Math.sin(t * 0.002 + n.seed) * 4;
            const r = n.radius + pulse;
            const x = r * Math.sin(n.phi) * Math.cos(n.theta + rotY);
            let y = r * Math.cos(n.phi);
            let z = r * Math.sin(n.phi) * Math.sin(n.theta + rotY);
            const y2 = y * Math.cos(rotX) - z * Math.sin(rotX);
            const z2 = y * Math.sin(rotX) + z * Math.cos(rotX);
            y = y2;
            z = z2;
            const scale = 340 / (340 - z);
            return {
              sx: cx + x * scale,
              sy: cy + y * scale,
              z,
              scale,
              color: palette[n.idx % palette.length],
            };
          });

          for (let i = 0; i < pts.length; i++) {
            for (let j = i + 1; j < pts.length; j++) {
              const d = Math.hypot(pts[i].sx - pts[j].sx, pts[i].sy - pts[j].sy);
              if (d < 70) {
                const avgD = (pts[i].z + pts[j].z) / 2;
                const da = Math.max(0.15, Math.min(1, (avgD + 130) / 230));
                const lineBase = light ? "rgba(109, 40, 217," : "rgba(168, 85, 247,";
                ctx.beginPath();
                ctx.moveTo(pts[i].sx, pts[i].sy);
                ctx.lineTo(pts[j].sx, pts[j].sy);
                ctx.strokeStyle = `${lineBase} ${(1 - d / 70) * da * (sync ? 0.58 : light ? 0.36 : 0.48)})`;
                ctx.lineWidth = 1;
                ctx.stroke();
              }
            }
          }

          pts.sort((a, b) => a.z - b.z);
          for (const p of pts) {
            const alpha = Math.max(0.28, Math.min(1, (p.z + 125) / 220));
            const rDot = 2.2 * p.scale;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, rDot * 2.1, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.globalAlpha = alpha * (light ? 0.14 : 0.18);
            ctx.fill();

            ctx.beginPath();
            ctx.arc(p.sx, p.sy, rDot, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.globalAlpha = alpha;
            ctx.fill();

            if (p.z > 20 && !light) {
              ctx.beginPath();
              ctx.arc(p.sx, p.sy, rDot * 0.45, 0, Math.PI * 2);
              ctx.fillStyle = "#ffffff";
              ctx.globalAlpha = alpha * 0.85;
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
};

interface HeaderSyncFlowProps {
  active: boolean;
  theme: string;
}

const THEME_DOTS: Record<string, { light: boolean; dots: string[] }> = {
  "gmail-dark": { light: false, dots: ["#a855f7", "#22c55e", "#38bdf8", "#c084fc"] },
  "outlook-blue": { light: true, dots: ["#0f6cbd", "#7e22ce", "#16a34a", "#0284c7"] },
  "azul-ejecutivo": { light: true, dots: ["#1d4ed8", "#7c3aed", "#059669", "#0ea5e9"] },
  "verde-bosque": { light: false, dots: ["#0891b2", "#22c55e", "#34d399", "#22d3ee"] },
  "agro-green": { light: false, dots: ["#f59e0b", "#22d3ee", "#fbbf24", "#38bdf8"] },
  "azul-marino-pro": { light: false, dots: ["#ec4899", "#22d3ee", "#a855f7", "#f472b6"] },
  "slate-pro": { light: false, dots: ["#94a3b8", "#60a5fa", "#a855f7", "#38bdf8"] },
  "warm-sand": { light: false, dots: ["#7aa2f7", "#9ece6a", "#bb9af7", "#7dcfff"] },
  "grafito-ambar": { light: false, dots: ["#f59e0b", "#fbbf24", "#fb923c", "#fde68a"] },
  "chicle-pop": { light: true, dots: ["#d6156f", "#0066db", "#ff7315", "#00c2ff"] },
  "cotton-candy": { light: true, dots: ["#0066ff", "#ff2e93", "#ff6b00", "#00c2ff"] },
  "blue-pop": { light: false, dots: ["#00c8ff", "#ff3b9a", "#ff851b", "#60a5fa"] },
};

export const HeaderSyncFlowCanvas: React.FC<HeaderSyncFlowProps> = ({
  active,
  theme,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ active, theme });
  const fadeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const ptsRef = useRef(
    Array.from({ length: 16 }, (_, i) => ({
      x: 56 + Math.random() * 880,
      y: 8 + Math.random() * 40,
      vx: 0.4 + Math.random() * 0.55,
      size: 1.0 + (i % 3) * 0.3,
      idx: i,
      phase: Math.random() * Math.PI * 2,
    }))
  );

  useEffect(() => {
    stateRef.current = { active, theme };
    if (active && rafRef.current === null) {
      // Despertar loop al volver a sincronizar
      const canvas = canvasRef.current;
      if (canvas) {
        const kick = (t: number) => {
          const { active: isOn, theme: th } = stateRef.current;
          const target = isOn ? 1 : 0;
          fadeRef.current += (target - fadeRef.current) * 0.08;

          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            if (
              canvas.width !== Math.round(rect.width * dpr) ||
              canvas.height !== Math.round(rect.height * dpr)
            ) {
              canvas.width = Math.round(rect.width * dpr);
              canvas.height = Math.round(rect.height * dpr);
            }
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              const w = rect.width;
              const h = rect.height;
              ctx.clearRect(0, 0, w, h);

              if (fadeRef.current >= 0.01) {
                const palette = THEME_DOTS[th] || THEME_DOTS["gmail-dark"];
                const spd = 1.75;
                const pts = ptsRef.current;
                for (let i = 0; i < pts.length; i++) {
                  const p = pts[i];
                  p.x += p.vx * spd;
                  if (p.x > w + 10) {
                    p.x = 56;
                    p.y = 8 + Math.random() * Math.max(12, h - 16);
                  }
                  const py = p.y + Math.sin(t * 0.0018 + p.phase) * 3.5;
                  const edge = Math.min(1, (p.x - 44) / 70) * Math.min(1, (w - p.x) / 90);
                  if (edge <= 0) continue;

                  ctx.beginPath();
                  ctx.arc(p.x, py, p.size, 0, Math.PI * 2);
                  ctx.fillStyle = palette.dots[p.idx % palette.dots.length];
                  ctx.globalAlpha = edge * fadeRef.current * (palette.light ? 0.52 : 0.62);
                  ctx.fill();
                }
                ctx.globalAlpha = 1;
              }
            }
          }

          if (!stateRef.current.active && fadeRef.current < 0.01) {
            fadeRef.current = 0;
            rafRef.current = null;
            return;
          }
          rafRef.current = requestAnimationFrame(kick);
        };
        rafRef.current = requestAnimationFrame(kick);
      }
    }
  }, [active, theme]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none z-0"
    />
  );
};
