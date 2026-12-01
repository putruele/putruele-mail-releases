import React, { useEffect, useRef, useState } from "react";

interface CasioCalculatorProps {
  onClose: () => void;
  notify: (msg: string) => void;
}

export function CasioCalculator({ onClose, notify }: CasioCalculatorProps) {
  const [cur, setCur] = useState("0");
  const [prev, setPrev] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);
  const [memory, setMemory] = useState<number>(0);

  const [pos, setPos] = useState({ x: 90, y: 90 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  function compute(a: number, b: number, operator: string): number | string {
    if (operator === "+") return a + b;
    if (operator === "-") return a - b;
    if (operator === "*") return a * b;
    if (operator === "/") return b === 0 ? "Error" : a / b;
    return b;
  }

  function formatNum(v: number): string {
    if (!Number.isFinite(v)) return "Error";
    return String(Number(v.toFixed(8)));
  }

  function press(key: string) {
    if (key === "MC") {
      setMemory(0);
      return;
    }
    if (key === "MR") {
      setCur(formatNum(memory));
      setResetNext(true);
      return;
    }
    if (key === "M+") {
      const v = parseFloat(cur);
      if (!Number.isNaN(v)) setMemory((m) => Number((m + v).toFixed(8)));
      setResetNext(true);
      return;
    }
    if (key === "M-") {
      const v = parseFloat(cur);
      if (!Number.isNaN(v)) setMemory((m) => Number((m - v).toFixed(8)));
      setResetNext(true);
      return;
    }
    if (key === "AC") {
      setCur("0");
      setPrev(null);
      setOp(null);
      setResetNext(false);
      return;
    }
    if (key === "BACK") {
      setCur((c) => (c.length > 1 && c !== "Error" ? c.slice(0, -1) : "0"));
      return;
    }
    if (key >= "0" && key <= "9") {
      setCur((c) => (resetNext || c === "0" || c === "Error" ? key : c + key));
      setResetNext(false);
      return;
    }
    if (key === ".") {
      if (resetNext || cur === "Error") {
        setCur("0.");
        setResetNext(false);
      } else if (!cur.includes(".")) {
        setCur(cur + ".");
      }
      return;
    }
    if (key === "%") {
      const v = parseFloat(cur);
      if (!Number.isNaN(v)) {
        const res = prev !== null ? (prev * v) / 100 : v / 100;
        setCur(formatNum(res));
      }
      return;
    }
    if (key === "+" || key === "-" || key === "*" || key === "/") {
      const v = parseFloat(cur);
      if (Number.isNaN(v)) return;
      if (prev !== null && op && !resetNext) {
        const r = compute(prev, v, op);
        if (typeof r === "number") {
          setCur(formatNum(r));
          setPrev(r);
        } else {
          setCur(r);
          setPrev(null);
        }
      } else {
        setPrev(v);
      }
      setOp(key);
      setResetNext(true);
      return;
    }
    if (key === "=") {
      if (prev !== null && op) {
        const v = parseFloat(cur);
        if (Number.isNaN(v)) return;
        const r = compute(prev, v, op);
        setCur(typeof r === "number" ? formatNum(r) : r);
        setPrev(null);
        setOp(null);
        setResetNext(true);
      }
    }
  }

  const pressRef = useRef(press);
  pressRef.current = press;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const isEditable =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        (e.target as HTMLElement | null)?.isContentEditable;
      if (isEditable) return;

      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        pressRef.current(e.key);
      } else if (e.key === "." || e.key === ",") {
        e.preventDefault();
        pressRef.current(".");
      } else if (e.key === "+" || e.key === "-" || e.key === "*" || e.key === "/" || e.key === "%") {
        e.preventDefault();
        pressRef.current(e.key);
      } else if (e.key === "Enter" || e.key === "=") {
        e.preventDefault();
        pressRef.current("=");
      } else if (e.key === "Backspace") {
        e.preventDefault();
        pressRef.current("BACK");
      } else if (e.key === "Delete") {
        e.preventDefault();
        pressRef.current("AC");
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 320, dragRef.current.origX + (e.clientX - dragRef.current.startX)));
      const ny = Math.max(8, Math.min(window.innerHeight - 380, dragRef.current.origY + (e.clientY - dragRef.current.startY)));
      setPos({ x: nx, y: ny });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const opSymbol = op === "*" ? "×" : op === "/" ? "÷" : op === "-" ? "−" : op || "";

  return (
    <div
      style={{
        left: pos.x,
        top: pos.y,
        background: "linear-gradient(165deg, #2a303a 0%, #1b1f26 55%, #12151a 100%)",
        boxShadow:
          "0 22px 45px rgba(0,0,0,0.65), 0 6px 0 #0c0e12, inset 0 1px 1px rgba(255,255,255,0.14), inset 0 -2px 4px rgba(0,0,0,0.6)",
      }}
      className="fixed z-50 w-[308px] rounded-2xl border border-[#3a4250] p-4 select-none text-white"
    >
      {/* Draggable Top Header */}
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
        }}
        className="flex items-start justify-between mb-3 cursor-grab active:cursor-grabbing"
        title="Arrastrá para mover la calculadora"
      >
        <div>
          <div className="text-sm font-black tracking-[0.18em] text-white leading-none">CASIO</div>
          <div className="text-[9px] tracking-wider text-slate-400 mt-1">
            ELECTRONIC CALCULATOR <span className="text-sky-400 font-bold">fx-90s</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-0.5">
          <div className="flex items-center gap-1.5">
            <div className="w-16 h-4 rounded-sm bg-[#3b271c] border border-[#594032] grid grid-cols-5 overflow-hidden shadow-inner">
              <div className="border-r border-[#594032]/70" />
              <div className="border-r border-[#594032]/70" />
              <div className="border-r border-[#594032]/70" />
              <div className="border-r border-[#594032]/70" />
              <div />
            </div>
            <button
              onClick={onClose}
              className="px-1.5 py-0.5 rounded text-[11px] text-slate-300 hover:text-white hover:bg-white/10 transition"
              title="Cerrar calculadora (Esc)"
            >
              ✕
            </button>
          </div>
          <div className="text-[7px] tracking-widest text-slate-400">TWO WAY POWER</div>
        </div>
      </div>

      {/* 3D Recessed Olive LCD */}
      <div className="rounded-xl bg-[#14171d] p-1.5 mb-3.5 border border-[#343b48]">
        <div
          style={{
            background: "linear-gradient(180deg, #98a882 0%, #aebd97 45%, #a1b18a 100%)",
            boxShadow:
              "inset 0 3px 8px rgba(0,0,0,0.45), inset 0 0 0 2px #4c5640, 0 1px 0 rgba(255,255,255,0.1)",
          }}
          className="rounded-lg px-3 py-2 text-right font-mono"
        >
          <div className="flex items-center justify-between text-[10px] text-[#28331e]/80 h-4">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(cur);
                  notify(`📋 Copiado: ${cur}`);
                }}
                className="text-[9px] px-1.5 py-0.5 rounded bg-[#28331e]/15 hover:bg-[#28331e]/25 font-sans font-semibold text-[#1a2212] transition"
                title="Copiar resultado al portapapeles"
              >
                📋 Copiar
              </button>
              {memory !== 0 && (
                <span className="px-1 rounded bg-[#1a2212] text-[#a1b18a] text-[9px] font-bold tracking-wider" title={`Memoria: ${memory}`}>
                  M
                </span>
              )}
            </div>
            <span>{prev !== null && op ? `${prev} ${opSymbol}` : ""}</span>
          </div>
          <div className="text-2xl font-bold tracking-wider text-[#151c0f] leading-tight truncate">
            {cur}
          </div>
        </div>
      </div>

      {/* Memory Keys Row */}
      <div className="grid grid-cols-4 gap-2 text-[11px] font-bold text-slate-200 mb-2">
        {["MC", "MR", "M-", "M+"].map((mk) => (
          <button
            key={mk}
            onClick={() => press(mk)}
            style={{
              background: "linear-gradient(180deg, #333a47 0%, #20252e 100%)",
              boxShadow: "0 2px 0 #101318, 0 3px 4px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.16)",
            }}
            className="py-1.5 rounded-md active:translate-y-[1px] transition-transform"
          >
            {mk}
          </button>
        ))}
      </div>

      {/* 3D Tactile Keys */}
      <div className="grid grid-cols-4 gap-2 text-xs font-bold text-white">
        {[
          { k: "AC", label: "AC", style: "linear-gradient(180deg, #f97316 0%, #c2410c 100%)", shadow: "#7c2d12" },
          { k: "BACK", label: "⌫", style: "linear-gradient(180deg, #64748b 0%, #475569 100%)", shadow: "#1e293b" },
          { k: "%", label: "%", style: "linear-gradient(180deg, #64748b 0%, #475569 100%)", shadow: "#1e293b" },
          { k: "/", label: "÷", style: "linear-gradient(180deg, #0ea5e9 0%, #0369a1 100%)", shadow: "#0c4a6e" },

          { k: "7", label: "7", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "8", label: "8", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "9", label: "9", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "*", label: "×", style: "linear-gradient(180deg, #0ea5e9 0%, #0369a1 100%)", shadow: "#0c4a6e" },

          { k: "4", label: "4", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "5", label: "5", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "6", label: "6", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "-", label: "−", style: "linear-gradient(180deg, #0ea5e9 0%, #0369a1 100%)", shadow: "#0c4a6e" },

          { k: "1", label: "1", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "2", label: "2", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "3", label: "3", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "+", label: "+", style: "linear-gradient(180deg, #0ea5e9 0%, #0369a1 100%)", shadow: "#0c4a6e" },

          { k: "0", label: "0", span: 2, style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: ".", label: ".", style: "linear-gradient(180deg, #374151 0%, #242b36 100%)", shadow: "#11141a" },
          { k: "=", label: "=", style: "linear-gradient(180deg, #10b981 0%, #047857 100%)", shadow: "#064e3b" },
        ].map((btn) => (
          <button
            key={btn.k}
            onClick={() => press(btn.k)}
            style={{
              background: btn.style,
              boxShadow: `0 3px 0 ${btn.shadow}, 0 4px 6px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.22)`,
            }}
            className={`${btn.span === 2 ? "col-span-2" : ""} py-2.5 rounded-lg text-sm active:translate-y-[2px] transition-transform`}
          >
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
}
