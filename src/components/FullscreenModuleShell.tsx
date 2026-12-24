import React, { useEffect } from "react";
import { Calculator, Lock, Wallet, X } from "lucide-react";
import { User } from "../types";
import { ActiveSessionsPill } from "./ActiveSessionsPill";

interface FullscreenModuleShellProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  accentGradientClass?: string;
  currentUser: User | null;
  isCashRegisterOpen: boolean;
  onCashRegisterClick: () => void;
  onOpenCalculator: () => void;
  onClose: () => void;
  onForceLogout?: (options?: { remoteForceLogout?: boolean }) => void;
  hasBlockingModalOpen?: boolean;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function FullscreenModuleShell({
  title,
  subtitle,
  icon,
  accentGradientClass = "from-cyan-500/20 to-fuchsia-500/20 border-cyan-400/40 text-cyan-300",
  currentUser,
  isCashRegisterOpen,
  onCashRegisterClick,
  onOpenCalculator,
  onClose,
  onForceLogout,
  hasBlockingModalOpen = false,
  headerExtra,
  children,
}: FullscreenModuleShellProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (e.defaultPrevented || hasBlockingModalOpen) return;

      // Do not close fullscreen if an inner dialog/modal overlay is open
      const hasInnerDialog = Boolean(
        document.querySelector('[role="dialog"], [data-modal-open="true"]')
      );
      if (hasInnerDialog) return;

      e.preventDefault();
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, hasBlockingModalOpen]);

  return (
    <div className="fixed inset-0 w-screen h-[100dvh] z-40 overflow-y-auto overflow-x-hidden bg-[#07070d] text-slate-100 flex flex-col">
      {/* Sticky Top Bar inside Full-Screen Mode */}
      <header className="sticky top-0 z-50 bg-[#0c0d18] border-b border-white/10 px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
        {/* Left: Screen Icon + Title + Contextual Extra */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-gradient-to-br border flex items-center justify-center shrink-0 ${accentGradientClass}`}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base lg:text-lg font-black uppercase tracking-tight text-white truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11px] text-slate-400 truncate hidden md:block leading-tight mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {headerExtra && (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              {headerExtra}
            </div>
          )}
        </div>

        {/* Right: Essential Shortcuts + Admin Monitor + Prominent Close Button */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 ml-auto shrink-0">
          {/* Admin-only Online Sessions Monitor (returns null automatically for sub-users while keeping heartbeat alive) */}
          {currentUser && (
            <ActiveSessionsPill
              currentUser={currentUser}
              onForceLogout={onForceLogout}
            />
          )}

          {/* Cash Register Status Shortcut */}
          <button
            type="button"
            onClick={onCashRegisterClick}
            className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-[11px] sm:text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              isCashRegisterOpen
                ? "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/55 text-emerald-200"
                : "bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/55 text-rose-200"
            }`}
            title={
              isCashRegisterOpen
                ? "Caixa Aberto — Clique para gerenciar/fechar"
                : "Caixa Fechado — Clique para abrir"
            }
          >
            {isCashRegisterOpen ? (
              <Wallet className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            )}
            <span className="hidden xs:inline sm:inline">
              {isCashRegisterOpen ? "CAIXA ABERTO" : "CAIXA FECHADO"}
            </span>
          </button>

          {/* Calculator Shortcut */}
          <button
            type="button"
            onClick={onOpenCalculator}
            className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#13172b] hover:bg-[#1a203b] border border-violet-400/40 hover:border-cyan-400/60 text-cyan-200 hover:text-white text-[11px] sm:text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Abrir Calculadora (F2)"
          >
            <Calculator className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <span className="hidden sm:inline">CALCULADORA</span>
          </button>

          {/* Prominent Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 sm:px-4 py-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/70 hover:border-rose-300 text-rose-100 hover:text-white text-xs sm:text-sm font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 whitespace-nowrap shrink-0 shadow-[0_0_16px_rgba(244,63,94,0.22)]"
            title="Fechar tela cheia e voltar para a Tela Principal (ESC)"
          >
            <X className="h-4 w-4 text-rose-300 stroke-[2.75] shrink-0" />
            <span>FECHAR</span>
            <span className="hidden lg:inline text-[10px] font-mono bg-rose-950/80 px-1.5 py-0.5 rounded border border-rose-400/40 text-rose-200">
              ESC
            </span>
          </button>
        </div>
      </header>

      {/* Responsive Fluid Viewport Content */}
      <div className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-8 py-4 sm:py-6 overflow-x-hidden box-border">
        {children}
      </div>
    </div>
  );
}
