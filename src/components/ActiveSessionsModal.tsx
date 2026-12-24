import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Monitor,
  Smartphone,
  Tablet,
  MapPin,
  Clock,
  RefreshCw,
  LogOut,
  ShieldCheck,
  X,
  Mail,
} from "lucide-react";
import {
  ActiveSessionRecord,
  DeviceType,
  inferDeviceTypeFromName,
} from "../utils/activeSessions";

interface ActiveSessionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ActiveSessionRecord[];
  currentDeviceId: string;
  accountLabel: string;
  isRefreshing: boolean;
  disconnectingId: string | null;
  disconnectingAll: boolean;
  onRefresh: () => void;
  onDisconnect: (session: ActiveSessionRecord) => void;
  onDisconnectAllOthers: () => void;
}

function formatEntryTime(iso: string): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRelativeSeen(iso: string): string {
  const ms = Date.parse(iso || "");
  if (Number.isNaN(ms)) return "agora";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 15) return "agora";
  if (diffSec < 60) return `há ${diffSec}s`;
  const min = Math.floor(diffSec / 60);
  return `há ${min} min`;
}

function DeviceIcon({ type }: { type: DeviceType }) {
  if (type === "mobile") return <Smartphone className="h-5 w-5 text-cyan-300" />;
  if (type === "tablet") return <Tablet className="h-5 w-5 text-violet-300" />;
  return <Monitor className="h-5 w-5 text-emerald-300" />;
}

export const ActiveSessionsModal: React.FC<ActiveSessionsModalProps> = ({
  isOpen,
  onClose,
  sessions,
  currentDeviceId,
  accountLabel,
  isRefreshing,
  disconnectingId,
  disconnectingAll,
  onRefresh,
  onDisconnect,
  onDisconnectAllOthers,
}) => {
  const [confirmDisconnectKey, setConfirmDisconnectKey] = useState<string | null>(null);
  const [confirmAllOthers, setConfirmAllOthers] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDisconnectKey(null);
      setConfirmAllOthers(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const otherSessionsCount = sessions.filter(
    (s) => s.device_id !== currentDeviceId
  ).length;

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center p-3 sm:p-4 bg-[#02040a]/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Conexões Ativas deste Login"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#0a0f1d] border border-emerald-400/35 shadow-[0_20px_60px_rgba(0,0,0,0.8)] p-4 sm:p-5 space-y-4 font-sans text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black tracking-tight text-white uppercase leading-tight">
                Conexões Ativas deste Login
              </h2>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {accountLabel} •{" "}
                <span className="text-emerald-300 font-bold">
                  {sessions.length} online agora
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/70 text-cyan-300 cursor-pointer disabled:opacity-50 transition-colors"
              title="Atualizar lista agora"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700/70 text-slate-300 hover:text-rose-300 cursor-pointer transition-colors"
              title="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Active device list */}
        <div className="space-y-2.5">
          {sessions.map((session) => {
            const sessionKey = session.id || session.device_id;
            const isCurrent = session.device_id === currentDeviceId;
            const isBusy =
              disconnectingId === session.device_id || disconnectingId === session.id;
            const isConfirming = confirmDisconnectKey === sessionKey;
            const deviceType = inferDeviceTypeFromName(session.device_name);

            return (
              <div
                key={sessionKey}
                className={`rounded-xl border p-3 transition-colors ${
                  isCurrent
                    ? "bg-emerald-950/25 border-emerald-400/45"
                    : "bg-slate-900/80 border-slate-800 hover:border-cyan-500/35"
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                      className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        isCurrent
                          ? "bg-emerald-500/15 border-emerald-400/40"
                          : "bg-slate-950 border-slate-700/80"
                      }`}
                    >
                      <DeviceIcon type={deviceType} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-extrabold text-white break-words">
                          {session.device_name || "Aparelho"}
                        </span>
                        {isCurrent && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/45 shrink-0">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            Este aparelho
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
                        <span className="inline-flex items-center gap-1 truncate max-w-full">
                          <Mail className="h-3 w-3 text-cyan-400 shrink-0" />
                          <span className="truncate">
                            {session.email || accountLabel}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <MapPin className="h-3 w-3 text-pink-400 shrink-0" />
                          <span>{session.location || "Não identificada"}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-emerald-400 shrink-0" />
                          Entrou: {formatEntryTime(session.logged_in_at)}
                        </span>
                        <span className="text-emerald-300/90 font-bold">
                          • Ativo {formatRelativeSeen(session.last_seen_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {!isCurrent && (
                  <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex items-center justify-end gap-2">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnectKey(null)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmDisconnectKey(null);
                            onDisconnect(session);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-60"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          {isBusy ? "Desconectando..." : "Confirmar"}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || disconnectingAll}
                        onClick={() => setConfirmDisconnectKey(sessionKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/45 cursor-pointer disabled:opacity-60 transition-colors"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        {isBusy ? "Desconectando..." : "Desconectar"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Red Disconnect All Other Devices action bar */}
        <div className="pt-1">
          {confirmAllOthers ? (
            <div className="rounded-xl border border-rose-500/60 bg-rose-950/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="text-xs font-bold text-rose-100">
                Encerrar imediatamente a sessão de todos os outros{" "}
                {otherSessionsCount}{" "}
                {otherSessionsCount === 1 ? "aparelho" : "aparelhos"}?
              </span>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmAllOthers(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={disconnectingAll}
                  onClick={() => {
                    setConfirmAllOthers(false);
                    onDisconnectAllOthers();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-60 shadow-[0_0_16px_rgba(244,63,94,0.45)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {disconnectingAll ? "Deslogando..." : "Confirmar"}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={otherSessionsCount === 0 || disconnectingAll}
              onClick={() => setConfirmAllOthers(true)}
              title={
                otherSessionsCount === 0
                  ? "Nenhum outro aparelho online conectado nesta conta"
                  : "Deslogar todos os outros aparelhos desta conta"
              }
              className="w-full py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-wide flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-500 disabled:bg-rose-950/40 disabled:text-rose-300/45 disabled:border-rose-500/20 text-white border border-rose-400/55 shadow-[0_4px_18px_rgba(225,29,72,0.35)] disabled:shadow-none cursor-pointer disabled:cursor-not-allowed transition-all"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>
                {disconnectingAll
                  ? "Deslogando outros aparelhos..."
                  : "DESLOGAR TODOS OS OUTROS APARELHOS"}
              </span>
            </button>
          )}
        </div>

        {/* Security footer note */}
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-[10px] text-slate-400 leading-snug">
          Lista isolada exclusivamente para este login. Outras lojas ou contas
          nunca aparecem aqui. Ao entrar em um novo aparelho com sua conta, você
          receberá um aviso sonoro automático.
        </div>
      </div>
    </div>,
    document.body
  );
};
