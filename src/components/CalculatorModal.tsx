import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Delete, Copy, Check, CornerDownLeft, Calculator, GripHorizontal } from "lucide-react";

interface CalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CalculatorModal({ isOpen, onClose }: CalculatorModalProps) {
  const [mounted, setMounted] = useState(false);
  const [display, setDisplay] = useState<string>("0");
  const [equation, setEquation] = useState<string>("");
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [history, setHistory] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Draggable floating position (bottom-right default above the trigger button)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Initialize default position safely inside viewport when opened
  useEffect(() => {
    if (!isOpen || !mounted) return;
    if (pos === null && typeof window !== "undefined") {
      const cardW = 292;
      const cardH = 385;
      const defaultX = Math.max(12, window.innerWidth - cardW - 18);
      const defaultY = Math.max(12, window.innerHeight - cardH - 68);
      setPos({ x: defaultX, y: defaultY });
    }
  }, [isOpen, mounted, pos]);

  // Keep inside viewport on window resize
  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      setPos((prev) => {
        if (!prev) return prev;
        const cardW = cardRef.current?.offsetWidth || 292;
        const cardH = cardRef.current?.offsetHeight || 360;
        return {
          x: Math.min(Math.max(8, prev.x), Math.max(8, window.innerWidth - cardW - 8)),
          y: Math.min(Math.max(8, prev.y), Math.max(8, window.innerHeight - cardH - 8)),
        };
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isOpen]);

  // Pointer drag listeners
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.dragging) return;
      const cardW = cardRef.current?.offsetWidth || 292;
      const cardH = cardRef.current?.offsetHeight || 360;
      const nextX = dragStateRef.current.origX + (e.clientX - dragStateRef.current.startX);
      const nextY = dragStateRef.current.origY + (e.clientY - dragStateRef.current.startY);
      setPos({
        x: Math.min(Math.max(8, nextX), Math.max(8, window.innerWidth - cardW - 8)),
        y: Math.min(Math.max(8, nextY), Math.max(8, window.innerHeight - cardH - 8)),
      });
    };
    const handlePointerUp = () => {
      dragStateRef.current.dragging = false;
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isOpen]);

  // Keyboard navigation support (without hijacking active form inputs)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTypingInField =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);

      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }

      if (isTypingInField) return;

      const { key } = e;
      if (key >= "0" && key <= "9") {
        e.preventDefault();
        handleNumber(key);
      } else if (key === "." || key === ",") {
        e.preventDefault();
        handleDecimal();
      } else if (["+", "-", "*", "/"].includes(key)) {
        e.preventDefault();
        handleOperator(key);
      } else if (key === "Enter" || key === "=") {
        e.preventDefault();
        handleEvaluate();
      } else if (key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      } else if (key === "Delete") {
        e.preventDefault();
        handleClear();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, display, equation, isFinished, onClose]);

  if (!isOpen || !mounted) return null;

  const handleNumber = (num: string) => {
    if (display === "0" || display === "Erro" || isFinished) {
      setDisplay(num);
      setIsFinished(false);
    } else {
      setDisplay((prev) => prev + num);
    }
  };

  const handleDecimal = () => {
    if (isFinished || display === "Erro") {
      setDisplay("0.");
      setIsFinished(false);
      return;
    }
    if (!display.includes(".")) {
      setDisplay((prev) => prev + ".");
    }
  };

  const handleOperator = (op: string) => {
    const cleanOp = op === "*" ? "×" : op === "/" ? "÷" : op;
    const base = display === "Erro" ? "0" : display;
    setEquation(`${base} ${cleanOp} `);
    setDisplay("0");
    setIsFinished(false);
  };

  const handleBackspace = () => {
    if (isFinished || display === "Erro") {
      setDisplay("0");
      setIsFinished(false);
      return;
    }
    if (display.length > 1) {
      setDisplay((prev) => prev.slice(0, -1));
    } else {
      setDisplay("0");
    }
  };

  const handleClear = () => {
    setDisplay("0");
    setEquation("");
    setIsFinished(false);
  };

  const handleEvaluate = () => {
    if (!equation) return;

    const expression = (equation + display)
      .replace(/×/g, "*")
      .replace(/÷/g, "/");

    try {
      // Safe strict whitelist check before evaluating arithmetic
      if (!/^[0-9+\-*/.() ]+$/.test(expression)) {
        setDisplay("Erro");
        return;
      }
      // eslint-disable-next-line no-new-func
      const result = new Function(`return (${expression})`)();

      if (result === undefined || isNaN(result) || !isFinite(result)) {
        setDisplay("Erro");
      } else {
        const formattedResult = Number(result.toFixed(6)).toString();
        const historyEntry = `${equation}${display} = ${formattedResult}`;

        setDisplay(formattedResult);
        setHistory((prev) => [historyEntry, ...prev].slice(0, 4));
        setEquation("");
        setIsFinished(true);
      }
    } catch {
      setDisplay("Erro");
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard?.writeText(display).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    }).catch(() => {});
  };

  const handleStartDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const currentX = pos?.x ?? 16;
    const currentY = pos?.y ?? 16;
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: currentX,
      origY: currentY,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const stylePos: React.CSSProperties = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px` }
    : { right: "18px", bottom: "68px" };

  return createPortal(
    <div
      ref={cardRef}
      style={stylePos}
      className="fixed z-[9999] w-[286px] max-w-[calc(100vw-16px)] bg-[#071124]/95 backdrop-blur-xl border border-cyan-400/55 rounded-2xl shadow-[0_24px_60px_-12px_rgba(0,0,0,0.92),0_0_24px_rgba(6,182,212,0.28)] overflow-hidden flex flex-col font-sans print:hidden select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header Arrastável */}
      <div
        onPointerDown={handleStartDrag}
        className="flex items-center justify-between px-3 py-2 border-b border-cyan-400/25 bg-gradient-to-r from-[#0a1b38] via-[#0e1736] to-[#1a1038] cursor-grab active:cursor-grabbing touch-none shrink-0"
        title="Arraste para mover a calculadora"
      >
        <span className="text-[11px] font-black text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
          <Calculator className="h-3.5 w-3.5 text-cyan-400" />
          <span>Calculadora</span>
          <GripHorizontal className="h-3.5 w-3.5 text-slate-500 ml-0.5" />
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-mono text-slate-400 bg-slate-900/80 border border-slate-700/70 px-1.5 py-0.5 rounded">
            F2
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white bg-slate-900/80 hover:bg-rose-500/25 border border-slate-700/70 hover:border-rose-400/50 transition-all cursor-pointer"
            title="Fechar (Esc ou F2)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Display Area */}
      <div className="px-3.5 py-2.5 bg-[#040a16]/90 flex flex-col items-end justify-center min-h-[60px] border-b border-slate-800/90 shrink-0">
        <div className="text-[11px] text-fuchsia-400 font-mono font-medium tracking-wide h-4 mb-0.5 truncate max-w-full">
          {equation}
        </div>
        <div className="text-2xl font-black font-mono text-slate-100 text-right w-full flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={copyToClipboard}
            className="p-1 text-slate-500 hover:text-cyan-300 hover:bg-slate-800/70 rounded transition-all shrink-0 cursor-pointer"
            title="Copiar resultado"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <span className="text-right overflow-x-auto whitespace-nowrap scrollbar-none w-full select-all">
            {display}
          </span>
        </div>
      </div>

      {/* Buttons Grid */}
      <div className="p-2.5 grid grid-cols-4 gap-1.5 bg-[#071124] shrink-0">
        <button
          type="button"
          onClick={handleClear}
          className="col-span-2 h-9 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-black text-xs transition-all cursor-pointer active:scale-95"
        >
          Zerar (C)
        </button>
        <button
          type="button"
          onClick={handleBackspace}
          className="h-9 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center justify-center transition-all cursor-pointer active:scale-95"
          title="Apagar dígito"
        >
          <Delete className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleOperator("/")}
          className="h-9 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/30 font-black text-base transition-all cursor-pointer active:scale-95"
        >
          ÷
        </button>

        {["7", "8", "9"].map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => handleNumber(n)}
            className="h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800 font-bold text-sm transition-all cursor-pointer active:scale-95"
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          onClick={() => handleOperator("*")}
          className="h-9 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/30 font-black text-base transition-all cursor-pointer active:scale-95"
        >
          ×
        </button>

        {["4", "5", "6"].map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => handleNumber(n)}
            className="h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800 font-bold text-sm transition-all cursor-pointer active:scale-95"
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          onClick={() => handleOperator("-")}
          className="h-9 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/30 font-black text-base transition-all cursor-pointer active:scale-95"
        >
          -
        </button>

        {["1", "2", "3"].map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => handleNumber(n)}
            className="h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800 font-bold text-sm transition-all cursor-pointer active:scale-95"
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          onClick={() => handleOperator("+")}
          className="h-9 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/30 font-black text-base transition-all cursor-pointer active:scale-95"
        >
          +
        </button>

        <button
          type="button"
          onClick={() => handleNumber("0")}
          className="col-span-2 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800 font-bold text-sm transition-all cursor-pointer active:scale-95"
        >
          0
        </button>
        <button
          type="button"
          onClick={handleDecimal}
          className="h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800 font-bold text-sm transition-all cursor-pointer active:scale-95"
        >
          ,
        </button>
        <button
          type="button"
          onClick={handleEvaluate}
          className="h-9 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-500 hover:brightness-110 text-slate-950 font-black flex items-center justify-center transition-all cursor-pointer shadow-md shadow-cyan-500/25 active:scale-95"
        >
          <CornerDownLeft className="h-3.5 w-3.5 stroke-[3]" />
        </button>
      </div>

      {/* History Log Compacto */}
      {Array.isArray(history) && history.length > 0 && (
        <div className="px-3 py-1.5 bg-[#040a16]/85 border-t border-slate-800/80 shrink-0">
          <div className="text-[9px] uppercase tracking-wider text-slate-500 font-bold mb-0.5 font-mono">
            Histórico Recente
          </div>
          <div className="space-y-0.5 max-h-[44px] overflow-y-auto">
            {history.map((entry, idx) => (
              <div key={idx} className="text-[10px] font-mono text-slate-400 text-right truncate">
                {entry}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}

/**
 * Permanent discreet floating Calculator trigger + global F2 / Alt+C shortcut.
 * Rendered via portal to document.body so it stays accessible over full-screen views (like Orçamentos).
 */
export function FloatingCalculatorWidget({ hideTrigger = false }: { hideTrigger?: boolean }) {
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      if (e.key === "F2" || (e.altKey && (e.key === "c" || e.key === "C"))) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, []);

  if (!mounted) return null;

  return (
    <>
      {!hideTrigger &&
        createPortal(
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            title="Calculadora Flutuante (F2 ou Alt+C)"
            aria-label="Abrir ou fechar Calculadora Flutuante"
            className={`fixed bottom-4 right-4 z-[140] h-10 w-10 rounded-full flex items-center justify-center backdrop-blur-md border transition-all cursor-pointer print:hidden active:scale-90 ${
              isOpen
                ? "bg-gradient-to-br from-cyan-500 to-fuchsia-600 text-white border-cyan-200/80 shadow-[0_0_20px_rgba(6,182,212,0.65)]"
                : "bg-[#07142b]/85 hover:bg-[#0b2144]/95 text-cyan-300 hover:text-white border-cyan-400/50 hover:border-cyan-300 shadow-[0_8px_24px_rgba(0,0,0,0.55),0_0_14px_rgba(6,182,212,0.28)]"
            }`}
          >
            <Calculator className="h-4.5 w-4.5" />
          </button>,
          document.body
        )}
      <CalculatorModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
