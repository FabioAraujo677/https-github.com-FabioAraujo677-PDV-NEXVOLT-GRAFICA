import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Delete, Copy, CornerDownLeft } from "lucide-react";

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

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keyboard navigation support
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const { key } = e;
      if (key >= "0" && key <= "9") {
        handleNumber(key);
      } else if (key === "." || key === ",") {
        handleDecimal();
      } else if (["+", "-", "*", "/"].includes(key)) {
        handleOperator(key);
      } else if (key === "Enter" || key === "=") {
        e.preventDefault();
        handleEvaluate();
      } else if (key === "Backspace") {
        handleBackspace();
      } else if (key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, display, equation, isFinished]);

  if (!isOpen || !mounted) return null;

  const handleNumber = (num: string) => {
    if (display === "0" || isFinished) {
      setDisplay(num);
      setIsFinished(false);
    } else {
      setDisplay((prev) => prev + num);
    }
  };

  const handleDecimal = () => {
    if (isFinished) {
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
    setEquation(`${display} ${cleanOp} `);
    setDisplay("0");
    setIsFinished(false);
  };

  const handleBackspace = () => {
    if (isFinished) {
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
    
    // Convert friendly operators to JS operators
    const expression = (equation + display)
      .replace(/×/g, "*")
      .replace(/÷/g, "/");

    try {
      // Evaluate using safer Function constructor
      // eslint-disable-next-line no-new-func
      const result = new Function(`return (${expression})`)();
      
      if (result === undefined || isNaN(result) || !isFinite(result)) {
        setDisplay("Erro");
      } else {
        const formattedResult = Number(result.toFixed(6)).toString(); // Avoid floating point precision display errors
        const historyEntry = `${equation}${display} = ${formattedResult}`;
        
        setDisplay(formattedResult);
        setHistory((prev) => [historyEntry, ...prev].slice(0, 4)); // Keep last 4 entries
        setEquation("");
        setIsFinished(true);
      }
    } catch (e) {
      setDisplay("Erro");
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(display);
  };

  return createPortal(
    <div 
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-[300px] sm:max-w-xs bg-slate-900 border-2 border-slate-700/80 rounded-2xl shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] overflow-hidden my-auto max-h-[95dvh] flex flex-col animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Compacto */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800 bg-slate-950/90 shrink-0">
          <span className="text-xs font-black text-brand-cyan uppercase tracking-wider flex items-center gap-1.5">
            🧮 Calculadora Rápida
          </span>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 transition-all cursor-pointer"
            title="Fechar (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Display Area Compacto */}
        <div className="px-3.5 py-2.5 bg-slate-950/80 flex flex-col items-end justify-center min-h-[62px] border-b border-slate-800 shrink-0">
          <div className="text-[11px] text-brand-magenta font-mono font-medium tracking-wide h-4 mb-0.5">
            {equation}
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono text-slate-100 break-all text-right select-all w-full flex items-center justify-between">
            <button
              onClick={copyToClipboard}
              className="p-1 text-slate-500 hover:text-brand-cyan hover:bg-slate-850 rounded transition-all text-xs mr-1 shrink-0"
              title="Copiar resultado"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <span className="text-right overflow-x-auto whitespace-nowrap scrollbar-none w-full">
              {display}
            </span>
          </div>
        </div>

        {/* Buttons Grid Compacto */}
        <div className="p-2.5 grid grid-cols-4 gap-1.5 bg-slate-900 shrink-0">
          {/* Row 1 */}
          <button
            onClick={handleClear}
            className="col-span-2 h-9 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/15 font-black text-xs transition-all cursor-pointer active:scale-95"
          >
            Zerar (C)
          </button>
          <button
            onClick={handleBackspace}
            className="h-9 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-750 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Backspace"
          >
            <Delete className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => handleOperator("/")}
            className="h-9 rounded-lg bg-brand-cyan/10 hover:bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/15 font-black text-base transition-all cursor-pointer active:scale-95"
          >
            ÷
          </button>

          {/* Row 2 */}
          {["7", "8", "9"].map((n) => (
            <button
              key={n}
              onClick={() => handleNumber(n)}
              className="h-9 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-100 border border-slate-800/60 font-bold text-sm transition-all cursor-pointer active:scale-95"
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => handleOperator("*")}
            className="h-9 rounded-lg bg-brand-cyan/10 hover:bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/15 font-black text-base transition-all cursor-pointer active:scale-95"
          >
            ×
          </button>

          {/* Row 3 */}
          {["4", "5", "6"].map((n) => (
            <button
              key={n}
              onClick={() => handleNumber(n)}
              className="h-9 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-100 border border-slate-800/60 font-bold text-sm transition-all cursor-pointer active:scale-95"
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => handleOperator("-")}
            className="h-9 rounded-lg bg-brand-cyan/10 hover:bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/15 font-black text-base transition-all cursor-pointer active:scale-95"
          >
            -
          </button>

          {/* Row 4 */}
          {["1", "2", "3"].map((n) => (
            <button
              key={n}
              onClick={() => handleNumber(n)}
              className="h-9 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-100 border border-slate-800/60 font-bold text-sm transition-all cursor-pointer active:scale-95"
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => handleOperator("+")}
            className="h-9 rounded-lg bg-brand-cyan/10 hover:bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/15 font-black text-base transition-all cursor-pointer active:scale-95"
          >
            +
          </button>

          {/* Row 5 */}
          <button
            onClick={() => handleNumber("0")}
            className="col-span-2 h-9 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-100 border border-slate-800/60 font-bold text-sm transition-all cursor-pointer active:scale-95"
          >
            0
          </button>
          <button
            onClick={handleDecimal}
            className="h-9 rounded-lg bg-slate-850 hover:bg-slate-800 text-slate-100 border border-slate-800/60 font-bold text-sm transition-all cursor-pointer active:scale-95"
          >
            .
          </button>
          <button
            onClick={handleEvaluate}
            className="h-9 rounded-lg bg-brand-cyan hover:bg-brand-cyan-light text-slate-950 font-black flex items-center justify-center transition-all cursor-pointer shadow-md shadow-brand-cyan/15 active:scale-95"
          >
            <CornerDownLeft className="h-3.5 w-3.5 stroke-[3]" />
          </button>
        </div>

        {/* History Log Compacto */}
        {Array.isArray(history) && history.length > 0 && (
          <div className="px-3 py-1.5 bg-slate-950/60 border-t border-slate-850/50 shrink-0">
            <div className="text-[9px] uppercase tracking-wider text-slate-500 font-bold mb-0.5 font-mono">
              Histórico Recente
            </div>
            <div className="space-y-0.5 max-h-[46px] overflow-y-auto">
              {(Array.isArray(history) ? history : []).map((entry, idx) => (
                <div key={idx} className="text-[10px] font-mono text-slate-400 text-right truncate">
                  {entry}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
