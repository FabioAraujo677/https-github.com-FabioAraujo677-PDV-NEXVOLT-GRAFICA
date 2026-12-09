import React, { useState, useEffect, useCallback } from "react";
import {
  FolderOpen,
  RotateCcw,
  X,
  Search,
  Phone,
  Calendar,
  Trash2,
  Download,
  Edit3,
  Send,
} from "lucide-react";
import { CompanyProfile, User as AppUser } from "../types";
import { dbDeleteOrcamento, dbGetOrcamentos, resolveCompanyId } from "../superdb";
import {
  isBrowserOnline,
  isLikelyNetworkError,
  loadOfflineMirror,
  saveOfflineMirror,
} from "../utils/offlineSyncQueue";
import { emitGlobalToast } from "../utils/globalFeedback";
import {
  downloadOrcamentoPdf,
  PdfHeaderConfig,
  SavedOrcamento,
} from "../utils/orcamentoHelpers";
import { dedupeById } from "../utils/dedupe";

interface SavedOrcamentosModalProps {
  isOpen: boolean;
  onClose: () => void;
  company?: CompanyProfile;
  currentUser?: AppUser | null;
  userId?: string;
  addToast: (msg: string, type?: "success" | "error" | "info") => void;
  onEditOrcamento: (saved: SavedOrcamento) => void;
  onSendToSale: (saved: SavedOrcamento) => void;
  onOrcamentosCountChange?: (count: number) => void;
  // Optional external state synchronization (used when opened from inside OrcamentoView)
  externalOrcamentos?: SavedOrcamento[];
  onExternalOrcamentosChange?: (next: SavedOrcamento[]) => void;
  externalLoading?: boolean;
  onExternalRefresh?: () => void;
  pdfConfig?: PdfHeaderConfig;
  onDeletedExternalCleanup?: (deletedId: string) => void;
}

export function SavedOrcamentosModal({
  isOpen,
  onClose,
  company,
  currentUser,
  userId,
  addToast,
  onEditOrcamento,
  onSendToSale,
  onOrcamentosCountChange,
  externalOrcamentos,
  onExternalOrcamentosChange,
  externalLoading,
  onExternalRefresh,
  pdfConfig,
  onDeletedExternalCleanup,
}: SavedOrcamentosModalProps) {
  const tenantRef = currentUser || company?.company_id || userId || undefined;
  const companyScopeId = resolveCompanyId(tenantRef) || "default";

  const [internalOrcamentos, setInternalOrcamentos] = useState<SavedOrcamento[]>([]);
  const [internalLoading, setInternalLoading] = useState(false);
  const [savedSearchTerm, setSavedSearchTerm] = useState("");
  const [orcamentoToDelete, setOrcamentoToDelete] = useState<SavedOrcamento | null>(null);
  const [isDeletingOrcamento, setIsDeletingOrcamento] = useState(false);

  const isControlled = Array.isArray(externalOrcamentos);
  const orcamentos = dedupeById(isControlled ? externalOrcamentos : internalOrcamentos);
  const isLoading = externalLoading !== undefined ? externalLoading : internalLoading;

  const loadFromDb = useCallback(
    async (silent = true) => {
      if (isControlled && onExternalRefresh) {
        onExternalRefresh();
        return;
      }
      setInternalLoading(true);
      try {
        if (!isBrowserOnline()) {
          const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyScopeId);
          setInternalOrcamentos(cached);
          onOrcamentosCountChange?.(cached.length);
          return;
        }
        const { data, error } = await dbGetOrcamentos(tenantRef);
        if (error) {
          if (isLikelyNetworkError(error)) {
            const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyScopeId);
            setInternalOrcamentos(cached);
            onOrcamentosCountChange?.(cached.length);
            return;
          }
          if (!silent) addToast(`Erro ao carregar orçamentos do banco: ${error}`, "error");
          return;
        }
        const list = (data || []) as SavedOrcamento[];
        setInternalOrcamentos(list);
        saveOfflineMirror("orcamentos", companyScopeId, list);
        onOrcamentosCountChange?.(list.length);
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyScopeId);
          setInternalOrcamentos(cached);
          onOrcamentosCountChange?.(cached.length);
        } else if (!silent) {
          addToast("Erro ao carregar orçamentos do banco.", "error");
        }
      } finally {
        setInternalLoading(false);
      }
    },
    [isControlled, onExternalRefresh, companyScopeId, tenantRef]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (!isControlled) {
      void loadFromDb(true);
    }
  }, [isOpen, isControlled, loadFromDb]);

  // Fechar com ESC (exceto quando o modal de confirmação de exclusão estiver aberto)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (orcamentoToDelete) {
          if (!isDeletingOrcamento) setOrcamentoToDelete(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, orcamentoToDelete, isDeletingOrcamento, onClose]);

  if (!isOpen) return null;

  const handleConfirmDelete = async () => {
    if (!orcamentoToDelete || isDeletingOrcamento) return;
    const target = orcamentoToDelete;
    setIsDeletingOrcamento(true);
    try {
      const res = await dbDeleteOrcamento(target.id, tenantRef);
      if (!res.success) {
        addToast(`Erro ao excluir orçamento no banco: ${res.error || "tente novamente"}`, "error");
        return;
      }

      const nextList = orcamentos.filter((o) => o.id !== target.id);
      if (isControlled && onExternalOrcamentosChange) {
        onExternalOrcamentosChange(nextList);
      } else {
        setInternalOrcamentos(nextList);
      }
      saveOfflineMirror("orcamentos", companyScopeId, nextList);
      onOrcamentosCountChange?.(nextList.length);
      onDeletedExternalCleanup?.(target.id);
      setOrcamentoToDelete(null);
      emitGlobalToast(`Orçamento de "${target.clientName}" excluído do banco.`, "deleted");
    } catch (err: any) {
      addToast(`Erro inesperado ao excluir orçamento: ${err?.message || "tente novamente"}`, "error");
    } finally {
      setIsDeletingOrcamento(false);
    }
  };

  const term = savedSearchTerm.toLowerCase().trim();
  const filtered = orcamentos.filter((orc) => {
    if (!term) return true;
    const matchClient = orc.clientName.toLowerCase().includes(term);
    const matchPhone = orc.clientPhone ? orc.clientPhone.toLowerCase().includes(term) : false;
    const matchOrigin = (orc.origin || "Orçamentos e Medidas").toLowerCase().includes(term);
    const matchItems = orc.items.some((i) => i.materialName.toLowerCase().includes(term));
    return matchClient || matchPhone || matchOrigin || matchItems;
  });

  return (
    <>
      <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
        <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-[96vw] max-w-6xl h-[90dvh] flex flex-col shadow-2xl overflow-hidden animate-scaleUp">
          {/* Cabeçalho do Modal */}
          <div className="p-3 sm:p-4 border-b border-slate-800 bg-slate-950/90 flex items-start sm:items-center justify-between gap-3 shrink-0">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
                <FolderOpen className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm sm:text-base font-black text-white flex flex-wrap items-center gap-2 break-words">
                  <span>Orçamentos Guardados</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 whitespace-nowrap">
                    {orcamentos.length} {orcamentos.length === 1 ? "salvo" : "salvos"}
                  </span>
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-400 break-words mt-0.5">
                  Recupere, edite, baixe PDF ou envie qualquer orçamento direto para a venda
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void loadFromDb(false)}
                disabled={isLoading}
                className="p-2 rounded-xl text-slate-400 hover:text-amber-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition"
                title="Atualizar lista do banco"
              >
                <RotateCcw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-700 border border-slate-700/70 cursor-pointer transition"
                title="Fechar e permanecer na tela atual"
                aria-label="Fechar modal"
              >
                <X className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            </div>
          </div>

          {/* Barra de Busca */}
          <div className="p-3 sm:px-5 border-b border-slate-800/80 bg-slate-950/50 shrink-0">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={savedSearchTerm}
                onChange={(e) => setSavedSearchTerm(e.target.value)}
                placeholder="Buscar por nome do cliente, telefone, origem ou item..."
                className="w-full bg-slate-900 border border-slate-800 focus:border-amber-500 rounded-xl pl-10 pr-3 py-2 text-xs sm:text-sm text-white outline-none"
              />
            </div>
          </div>

          {/* Lista com Rolagem Fluida */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-3 sm:space-y-4 custom-scrollbar">
            {orcamentos.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center text-slate-500 space-y-2 px-4">
                <FolderOpen className="h-12 w-12 text-slate-700" />
                <p className="text-sm font-bold text-slate-400">Nenhum orçamento guardado ainda</p>
                <p className="text-xs text-slate-500 max-w-md break-words">
                  Adicione itens no orçamento ou na Nova Venda para consultar, baixar PDF ou enviar direto para a venda.
                </p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-8 text-center text-slate-500 text-xs font-mono break-words px-4">
                Nenhum orçamento encontrado para &quot;{savedSearchTerm}&quot;.
              </div>
            ) : (
              filtered.map((saved) => {
                const isFromNovaVenda = String(saved.origin || "").toLowerCase().includes("nova venda");
                return (
                  <div
                    key={saved.id}
                    className="bg-slate-950/90 border border-slate-800 hover:border-amber-500/40 rounded-xl p-3.5 sm:p-4 space-y-3 transition-colors shadow-sm"
                  >
                    {/* Linha 1: Cliente, Origem, Telefone, Data e Total (Grade Responsiva) */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center font-black text-xs shrink-0 ${
                            isFromNovaVenda
                              ? "bg-cyan-500/15 border-cyan-500/35 text-cyan-300"
                              : "bg-amber-500/15 border-amber-500/30 text-amber-400"
                          }`}
                        >
                          {saved.clientName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="text-xs sm:text-sm font-black text-white break-words">
                              {saved.clientName}
                            </h4>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-black uppercase tracking-wide border whitespace-nowrap ${
                                isFromNovaVenda
                                  ? "bg-cyan-500/15 text-cyan-300 border-cyan-400/35"
                                  : "bg-amber-500/15 text-amber-300 border-amber-400/35"
                              }`}
                            >
                              {isFromNovaVenda ? "Nova Venda" : "Orçamentos & Medidas"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] sm:text-xs text-slate-400 font-mono">
                            {saved.clientPhone && (
                              <span className="flex items-center gap-1 text-cyan-300 break-words">
                                <Phone className="h-3 w-3 shrink-0" />
                                <span className="break-all">{saved.clientPhone}</span>
                              </span>
                            )}
                            <span className="flex items-center gap-1 text-slate-500">
                              <Calendar className="h-3 w-3 shrink-0" />
                              <span className="break-words">
                                {new Date(saved.createdAt).toLocaleDateString("pt-BR")} às{" "}
                                {new Date(saved.createdAt).toLocaleTimeString("pt-BR", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="sm:text-right space-y-0.5 shrink-0 border-t sm:border-t-0 border-slate-900 pt-2 sm:pt-0">
                        <span className="text-[10px] text-slate-500 block uppercase font-mono">
                          Valor Total
                        </span>
                        <span className="text-sm sm:text-base font-mono font-black text-emerald-400 block">
                          R$ {saved.totalAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </span>
                        {saved.downPayment !== undefined && saved.downPayment > 0 && (
                          <div className="text-[10px] sm:text-[11px] font-mono space-y-0.5 pt-0.5">
                            <div className="text-amber-300 font-bold break-words">
                              Sinal / Entrada: R${" "}
                              {saved.downPayment.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                            </div>
                            <div className="text-cyan-300 font-bold break-words">
                              Restante a Pagar: R${" "}
                              {Math.max(0, saved.totalAmount - saved.downPayment).toLocaleString("pt-BR", {
                                minimumFractionDigits: 2,
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Linha 2: Resumo dos Itens e Observações (Quebra automática sem cortar) */}
                    <div className="bg-slate-900/80 rounded-lg p-2.5 sm:p-3 border border-slate-800/80 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[10px] sm:text-xs font-bold text-slate-400">
                        <span>
                          {saved.items.length}{" "}
                          {saved.items.length === 1 ? "item cadastrado" : "itens cadastrados"}:
                        </span>
                        {saved.notes && (
                          <span className="text-amber-400/90 italic break-words">
                            Obs: {saved.notes}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {saved.items.map((it, i) => (
                          <div
                            key={`${saved.id}-${it.id || "item"}-${i}`}
                            className="flex items-start justify-between text-[11px] sm:text-xs text-slate-300 font-mono gap-2.5"
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              {it.dataUrl && (
                                <img
                                  src={it.dataUrl}
                                  alt="Croqui"
                                  className="w-6 h-6 rounded border border-slate-800 object-cover shrink-0 bg-slate-950 mt-0.5"
                                />
                              )}
                              <span className="break-words whitespace-normal leading-snug">
                                {i + 1}. {it.materialName} (
                                {it.isCustomText
                                  ? `${it.quantity} un.`
                                  : `${it.width?.toFixed(2)}m × ${it.height?.toFixed(2)}m`}
                                )
                              </span>
                            </div>
                            <span className="font-bold text-slate-200 shrink-0 whitespace-nowrap">
                              R$ {it.itemTotal.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Linha 3: Ações Rápidas (Grid responsiva no celular, flex no desktop) */}
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-900">
                      <button
                        type="button"
                        onClick={() => setOrcamentoToDelete(saved)}
                        className="px-3 py-2 sm:py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 rounded-lg text-[11px] sm:text-xs font-bold border border-rose-500/25 transition flex items-center justify-center gap-1.5 cursor-pointer sm:mr-auto"
                        title="Excluir este orçamento guardado"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Excluir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadOrcamentoPdf({
                            items: saved.items,
                            clientName: saved.clientName,
                            clientPhone: saved.clientPhone,
                            cardTotal: saved.cardTotal,
                            installments: saved.installments,
                            downPayment: saved.downPayment,
                            totalAmount: saved.totalAmount,
                            company,
                            pdfConfig,
                            addToast,
                          })
                        }
                        className="px-3 py-2 sm:py-1.5 bg-slate-800 hover:bg-slate-750 text-cyan-300 rounded-lg text-[11px] sm:text-xs font-bold border border-slate-700 transition flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Baixar PDF deste cliente"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0" />
                        <span>PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditOrcamento(saved)}
                        className="px-3 py-2 sm:py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 rounded-lg text-[11px] sm:text-xs font-black border border-amber-500/40 transition flex items-center justify-center gap-1.5 cursor-pointer text-center"
                        title="Carregar para visualização e edição na calculadora de Orçamentos"
                      >
                        <Edit3 className="h-3.5 w-3.5 shrink-0" />
                        <span>Carregar / Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendToSale(saved)}
                        className="px-3.5 py-2 sm:py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-lg text-[11px] sm:text-xs font-black shadow-md shadow-emerald-950/40 transition flex items-center justify-center gap-1.5 cursor-pointer text-center"
                        title="Enviar este orçamento guardado direto para a tela de Venda"
                      >
                        <Send className="h-3.5 w-3.5 shrink-0" />
                        <span>Carregar na Venda</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Modal Confirmar Exclusão de Orçamento Guardado */}
      {orcamentoToDelete && (
        <div className="fixed inset-0 z-[140] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/45 rounded-2xl p-5 w-full max-w-md shadow-[0_0_30px_rgba(244,63,94,0.2)] space-y-4 animate-scaleUp">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-black text-white">Confirmar Exclusão de Orçamento</h3>
                <p className="text-xs text-slate-400 mt-1 break-words">
                  Deseja realmente excluir este orçamento guardado do sistema? Esta ação remove o registro definitivamente.
                </p>
              </div>
              <button
                type="button"
                disabled={isDeletingOrcamento}
                onClick={() => setOrcamentoToDelete(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-mono uppercase text-slate-500 shrink-0">Cliente</span>
                <span className="font-bold text-white break-words text-right">
                  {orcamentoToDelete.clientName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-900">
                <span className="text-[10px] font-mono uppercase text-slate-500">Valor Total</span>
                <span className="font-mono font-black text-emerald-400">
                  R$ {orcamentoToDelete.totalAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingOrcamento}
                onClick={() => setOrcamentoToDelete(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-750 text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingOrcamento}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black rounded-xl text-xs transition shadow-lg shadow-rose-950/50 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isDeletingOrcamento ? "Excluindo..." : "Confirmar Exclusão"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
