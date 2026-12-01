import React, { useEffect, useMemo, useState } from "react";
import {
  Palette,
  Clock,
  Plus,
  Send,
  CheckCircle2,
  Trash2,
  X,
  ShoppingCart,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { ArtQueueItem, ArtQueueStatus } from "../types";

export function playArtReminderChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const playNote = (freq: number, start: number, duration: number, volume = 0.22) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.02);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playNote(783.99, now, 0.14, 0.2); // G5
    playNote(1046.5, now + 0.12, 0.22, 0.24); // C6
    playNote(1318.51, now + 0.24, 0.3, 0.22); // E6

    setTimeout(() => {
      try {
        ctx.close();
      } catch {}
    }, 900);
  } catch {}
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function getDefaultPlusOneHourInput(): string {
  return toLocalDateTimeInputValue(new Date(Date.now() + 60 * 60 * 1000));
}

function formatHorarioAviso(iso: string): { label: string; isOverdue: boolean; relative: string } {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return { label: "--/-- --:--", isOverdue: false, relative: "" };
  }
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const diffMin = Math.round(diffMs / 60000);

  const isToday =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();

  const timeStr = target.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dateStr = target.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const label = isToday ? `Hoje ${timeStr}` : `${dateStr} ${timeStr}`;

  let relative = "";
  if (diffMin <= 0) {
    const lateMin = Math.abs(diffMin);
    if (lateMin < 1) relative = "Agora";
    else if (lateMin < 60) relative = `Atrasado ${lateMin} min`;
    else {
      const h = Math.floor(lateMin / 60);
      const m = lateMin % 60;
      relative = m > 0 ? `Atrasado ${h}h ${m}m` : `Atrasado ${h}h`;
    }
  } else if (diffMin < 60) {
    relative = `Em ${diffMin} min`;
  } else {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    relative = m > 0 ? `Em ${h}h ${m}m` : `Em ${h}h`;
  }

  return { label, isOverdue: diffMs <= 0, relative };
}

interface ArtQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: ArtQueueItem[];
  loading?: boolean;
  onRefresh?: () => void;
  onAddItem: (payload: {
    cliente: string;
    servico: string;
    observacao?: string;
    horario_aviso: string;
  }) => Promise<boolean>;
  onChangeStatus: (id: string, status: ArtQueueStatus) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onSendToPdv: (item: ArtQueueItem) => void;
}

export const ArtQueueModal: React.FC<ArtQueueModalProps> = ({
  isOpen,
  onClose,
  items,
  loading = false,
  onRefresh,
  onAddItem,
  onChangeStatus,
  onDeleteItem,
  onSendToPdv,
}) => {
  const [cliente, setCliente] = useState("");
  const [servico, setServico] = useState("");
  const [observacao, setObservacao] = useState("");
  const [horarioInput, setHorarioInput] = useState(() => getDefaultPlusOneHourInput());
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"ativas" | "aprovadas" | "todas">("ativas");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHorarioInput(getDefaultPlusOneHourInput());
      setFormError(null);
    }
  }, [isOpen]);

  const safeItems = Array.isArray(items) ? items : [];

  const counts = useMemo(() => {
    const pendentes = safeItems.filter((i) => i.status === "pendente").length;
    const enviadas = safeItems.filter((i) => i.status === "enviada").length;
    const aprovadas = safeItems.filter((i) => i.status === "aprovada").length;
    return {
      pendentes,
      enviadas,
      ativas: pendentes + enviadas,
      aprovadas,
      todas: safeItems.length,
    };
  }, [safeItems]);

  const filteredItems = useMemo(() => {
    const sorted = [...safeItems].sort((a, b) => {
      const ta = new Date(a.horario_aviso || a.created_at || 0).getTime() || 0;
      const tb = new Date(b.horario_aviso || b.created_at || 0).getTime() || 0;
      return ta - tb;
    });
    if (filterMode === "ativas") {
      return sorted.filter((i) => i.status === "pendente" || i.status === "enviada");
    }
    if (filterMode === "aprovadas") {
      return sorted.filter((i) => i.status === "aprovada");
    }
    return sorted;
  }, [safeItems, filterMode]);

  if (!isOpen) return null;

  const applyTimeOffsetMinutes = (minutes: number) => {
    setHorarioInput(toLocalDateTimeInputValue(new Date(Date.now() + minutes * 60 * 1000)));
  };

  const applyToday1700 = () => {
    const d = new Date();
    d.setHours(17, 0, 0, 0);
    setHorarioInput(toLocalDateTimeInputValue(d));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCliente = cliente.trim();
    const cleanServico = servico.trim();
    if (!cleanCliente || !cleanServico) {
      setFormError("Informe o nome do cliente e o serviço/arte.");
      return;
    }

    const parsedDate = horarioInput ? new Date(horarioInput) : new Date(Date.now() + 60 * 60 * 1000);
    const horarioIso = Number.isNaN(parsedDate.getTime())
      ? new Date(Date.now() + 60 * 60 * 1000).toISOString()
      : parsedDate.toISOString();

    setFormError(null);
    setSubmitting(true);
    try {
      const ok = await onAddItem({
        cliente: cleanCliente,
        servico: cleanServico,
        observacao: observacao.trim() || undefined,
        horario_aviso: horarioIso,
      });
      if (ok) {
        setCliente("");
        setServico("");
        setObservacao("");
        setHorarioInput(getDefaultPlusOneHourInput());
        setFilterMode("ativas");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusClick = async (id: string, status: ArtQueueStatus) => {
    setBusyId(id);
    try {
      await onChangeStatus(id, status);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteClick = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteItem(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[9990] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
              <Palette className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                  Fila de Artes &amp; Lembretes
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-black bg-red-600 text-white">
                  {counts.ativas} pendente{counts.ativas === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Acompanhe envios para aprovação e receba alertas no horário combinado
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                title="Atualizar lista"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Add Form */}
        <form
          onSubmit={handleSubmit}
          className="px-4 sm:px-6 py-4 bg-slate-950/40 border-b border-slate-800 space-y-3 shrink-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Cliente *
              </label>
              <input
                type="text"
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
                placeholder="Ex: Fernando"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 focus:border-brand-cyan rounded-xl text-sm text-white placeholder-slate-500 outline-none transition-colors"
                required
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Serviço / Arte *
              </label>
              <input
                type="text"
                value={servico}
                onChange={(e) => setServico(e.target.value)}
                placeholder="Ex: Banner"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 focus:border-brand-cyan rounded-xl text-sm text-white placeholder-slate-500 outline-none transition-colors"
                required
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Horário de Aviso
              </label>
              <input
                type="datetime-local"
                value={horarioInput}
                onChange={(e) => setHorarioInput(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 focus:border-brand-cyan rounded-xl text-sm font-mono tabular-nums text-white outline-none transition-colors"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Medidas, telefone, detalhes..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 focus:border-brand-cyan rounded-xl text-sm text-white placeholder-slate-500 outline-none transition-colors"
              />
            </div>

            <div className="sm:col-span-4 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyTimeOffsetMinutes(30)}
                className="px-2.5 py-2 rounded-lg text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                +30min
              </button>
              <button
                type="button"
                onClick={() => applyTimeOffsetMinutes(60)}
                className="px-2.5 py-2 rounded-lg text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                +1h
              </button>
              <button
                type="button"
                onClick={() => applyTimeOffsetMinutes(120)}
                className="px-2.5 py-2 rounded-lg text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                +2h
              </button>
              <button
                type="button"
                onClick={applyToday1700}
                className="px-2.5 py-2 rounded-lg text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer whitespace-nowrap"
              >
                Hoje 17:00
              </button>
            </div>

            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full px-4 py-2 rounded-xl bg-brand-cyan hover:bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span>{submitting ? "Salvando..." : "Adicionar à Fila"}</span>
              </button>
            </div>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-red-400">{formError}</p>
          )}
        </form>

        {/* Filter Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterMode("ativas")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === "ativas"
                  ? "bg-slate-800 text-white border border-slate-600"
                  : "text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              Em Aberto ({counts.ativas})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("aprovadas")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === "aprovadas"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              Já Foi / Aprovadas ({counts.aprovadas})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("todas")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === "todas"
                  ? "bg-slate-800 text-white border border-slate-600"
                  : "text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              Todas ({counts.todas})
            </button>
          </div>

          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            Pendentes: {counts.pendentes} • Enviadas: {counts.enviadas}
          </span>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2.5 bg-slate-950/30">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Palette className="h-9 w-9 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-300">
                {filterMode === "ativas"
                  ? "Nenhuma arte pendente ou aguardando aprovação."
                  : filterMode === "aprovadas"
                    ? "Nenhuma arte concluída registrada ainda."
                    : "A fila de artes está vazia."}
              </p>
              <p className="text-xs text-slate-500">
                Cadastre acima o cliente, serviço e horário para receber lembretes automáticos.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const timeInfo = formatHorarioAviso(item.horario_aviso);
              const isOverduePending = item.status === "pendente" && timeInfo.isOverdue;
              const isBusy = busyId === item.id;

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                    isOverduePending
                      ? "bg-red-950/25 border-red-500/40"
                      : item.status === "enviada"
                        ? "bg-slate-900/90 border-sky-500/30"
                        : item.status === "aprovada"
                          ? "bg-slate-900/50 border-emerald-500/25 opacity-85"
                          : "bg-slate-900/90 border-slate-800"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-white break-words">
                        {item.cliente}
                      </span>
                      <span className="text-slate-600">•</span>
                      <span className="text-sm font-semibold text-brand-cyan break-words">
                        {item.servico}
                      </span>
                    </div>

                    {item.observacao && item.observacao.trim() !== "" && (
                      <p className="text-xs text-slate-300 break-words leading-relaxed">
                        {item.observacao}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          isOverduePending ? "text-red-400" : "text-slate-300"
                        }`}
                      >
                        {isOverduePending ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        )}
                        {timeInfo.label}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          isOverduePending
                            ? "text-red-400"
                            : item.status === "aprovada"
                              ? "text-emerald-400"
                              : "text-slate-400"
                        }`}
                      >
                        ({item.status === "aprovada" ? "Concluída" : timeInfo.relative})
                      </span>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusClick(item.id, "pendente")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                        item.status === "pendente"
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30"
                      }`}
                    >
                      Pendente
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusClick(item.id, "enviada")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                        item.status === "enviada"
                          ? "bg-sky-500 text-slate-950 border-sky-400"
                          : "bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border-sky-500/30"
                      }`}
                    >
                      <Send className="h-3 w-3 shrink-0" />
                      <span>Arte Enviada</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusClick(item.id, "aprovada")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                        item.status === "aprovada"
                          ? "bg-emerald-500 text-slate-950 border-emerald-400"
                          : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Já Foi / Aprovada</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSendToPdv(item)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      title="Preencher cliente e serviço direto no PDV"
                    >
                      <ShoppingCart className="h-3.5 w-3.5 text-brand-cyan shrink-0" />
                      <span>Lançar no PDV</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteClick(item.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/25 transition-colors cursor-pointer disabled:opacity-50"
                      title="Excluir da fila"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
