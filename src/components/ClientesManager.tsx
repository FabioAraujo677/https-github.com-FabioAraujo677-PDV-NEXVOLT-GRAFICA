import React, { useState, useEffect } from "react";
import { 
  User, Plus, Search, Trash2, Edit, Phone, Mail, 
  MapPin, Check, X, Shield, RefreshCw, Briefcase, FileText,
  Calendar, DollarSign, ShoppingBag, TrendingUp, Wallet, AlertCircle, ShoppingCart,
  Printer, FileDown, CheckCircle2, Clock, AlertTriangle, Share2, Clipboard, Edit2,
  Building2, Loader2
} from "lucide-react";
import { dbGetClientes, dbSaveCliente, dbDeleteCliente, notifyRealtimeSync, parsePriceInput, resolveCompanyId } from "../superdb";
import { jsPDF } from "jspdf";
import {
  drawModernReceiptHeader,
  drawModernCustomerBlock,
  drawModernReceiptFooter,
} from "../utils/receiptPdfHelper";
import {
  enqueueOfflineSync,
  isBrowserOnline,
  isLikelyNetworkError,
  loadOfflineMirror,
  saveOfflineMirror,
} from "../utils/offlineSyncQueue";
import { useDebouncedValue } from "../hooks/useDebouncedValue";

interface Cliente {
  id: string;
  user_id?: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  tipo?: "fisica" | "empresa";
  companyName?: string;
  company_name?: string;
  responsibleName?: string;
  responsible_name?: string;
  document?: string;
  cep?: string;
  street?: string;
  neighborhood?: string;
  cityState?: string;
  city_state?: string;
  number?: string;
  complement?: string;
  updated_at?: string;
}

interface ClientesManagerProps {
  addToast: (msg: string, type?: "success" | "info" | "warning" | "error") => void;
  currentUser: any;
  sales?: any[];
  onNewOrderWithClient?: (clientName: string, clientPhone: string) => void;
  onEditSale?: (sale: any) => void;
  onSaveSale?: (sale: any) => void;
  company?: any;
  adminUnlocked?: boolean;
}

const getLocalDateFromISO = (isoStr: string): string => {
  if (!isoStr) return "";
  const clean = isoStr.replace(/['"]/g, "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  if (clean.includes("T00:00:00") || clean.includes(" 00:00:00") || clean.includes("T03:00:00")) {
    return clean.substring(0, 10);
  }
  const isUtcMidnight = (clean.endsWith("Z") || clean.includes("+00")) && (clean.includes("T00:00:00") || clean.includes(" 00:00:00"));
  if (isUtcMidnight) {
    return clean.substring(0, 10);
  }
  try {
    const d = new Date(clean);
    if (isNaN(d.getTime())) return clean.substring(0, 10);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch (e) {
    return clean.substring(0, 10);
  }
};

export const ClientesManager: React.FC<ClientesManagerProps> = ({ 
  addToast, 
  currentUser,
  sales = [],
  onNewOrderWithClient,
  onEditSale,
  onSaveSale,
  company,
  adminUnlocked
}) => {
  const isAttendant = Boolean(
    currentUser && (
      currentUser.role === "atendente" ||
      currentUser.role === "seller" ||
      (currentUser.owner_id && currentUser.owner_id !== currentUser.id && currentUser.role !== "administrador" && !currentUser.is_admin)
    )
  );

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 350);
  const [visibleClientsCount, setVisibleClientsCount] = useState<number>(30);
  useEffect(() => {
    setVisibleClientsCount(30);
  }, [debouncedSearchTerm]);
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  
  // Form states
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [clientType, setClientType] = useState<"fisica" | "empresa">("fisica");
  const [name, setName] = useState<string>("");
  const [companyName, setCompanyName] = useState<string>("");
  const [responsibleName, setResponsibleName] = useState<string>("");
  const [document, setDocument] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [cep, setCep] = useState<string>("");
  const [street, setStreet] = useState<string>("");
  const [neighborhood, setNeighborhood] = useState<string>("");
  const [cityState, setCityState] = useState<string>("");
  const [number, setNumber] = useState<string>("");
  const [complement, setComplement] = useState<string>("");
  const [address, setAddress] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [isFetchingCep, setIsFetchingCep] = useState<boolean>(false);
  const [startSaleAfterCreate, setStartSaleAfterCreate] = useState<boolean>(false);

  // "Dar Baixa" inline state per sale
  const [baixaSaleId, setBaixaSaleId] = useState<string | null>(null);
  const [baixaAmount, setBaixaAmount] = useState<string>("");
  const [baixaMethod, setBaixaMethod] = useState<'dinheiro' | 'cartão' | 'pix'>("pix");
  const [baixaDeliverToday, setBaixaDeliverToday] = useState<boolean>(true);

  // Delivery Rescheduling inline state per sale
  const [rescheduleSaleId, setRescheduleSaleId] = useState<string | null>(null);
  const [newDeliveryDate, setNewDeliveryDate] = useState<string>("");
  const [newDeliveryReason, setNewDeliveryReason] = useState<string>("");

  const companyOwnerId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id || "";

  const fetchClientes = async () => {
    setLoading(true);
    try {
      if (!isBrowserOnline()) {
        const cached = loadOfflineMirror<Cliente>("clientes", companyOwnerId);
        setClientes(cached);
        return;
      }
      const data = await dbGetClientes(companyOwnerId);
      if (data) {
        setClientes(data);
        saveOfflineMirror("clientes", companyOwnerId, data);
      } else {
        setClientes([]);
      }
    } catch (err) {
      console.error("Error loading clients:", err);
      if (isLikelyNetworkError(err)) {
        const cached = loadOfflineMirror<Cliente>("clientes", companyOwnerId);
        if (cached.length > 0) {
          setClientes(cached);
          return;
        }
      }
      addToast("Erro ao carregar clientes do servidor.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchClientes();
    }
  }, [currentUser, companyOwnerId]);

  // Real-time synchronization across all devices and terminals
  useEffect(() => {
    const handleRemoteSync = (e: any) => {
      const detail = e.detail;
      if (!detail || detail.event === "clients_updated" || detail.event === "backup_restored" || detail.event === "sync") {
        fetchClientes();
      }
    };
    window.addEventListener("clients_remote_sync", handleRemoteSync);
    window.addEventListener("backup_restored_sync", handleRemoteSync);
    window.addEventListener("app_remote_sync", handleRemoteSync);

    return () => {
      window.removeEventListener("clients_remote_sync", handleRemoteSync);
      window.removeEventListener("backup_restored_sync", handleRemoteSync);
      window.removeEventListener("app_remote_sync", handleRemoteSync);
    };
  }, [companyOwnerId]);

  const handleClearForm = () => {
    setIsEditing(false);
    setEditingId(null);
    setClientType("fisica");
    setName("");
    setCompanyName("");
    setResponsibleName("");
    setDocument("");
    setPhone("");
    setEmail("");
    setCep("");
    setStreet("");
    setNeighborhood("");
    setCityState("");
    setNumber("");
    setComplement("");
    setAddress("");
    setNotes("");
  };

  const handleEditClick = (cliente: Cliente) => {
    setIsEditing(true);
    setEditingId(cliente.id);
    const isCompany = cliente.tipo === "empresa" || !!(cliente.companyName || cliente.company_name);
    setClientType(isCompany ? "empresa" : "fisica");
    setName(cliente.name || "");
    setCompanyName(cliente.companyName || cliente.company_name || cliente.name || "");
    setResponsibleName(cliente.responsibleName || cliente.responsible_name || "");
    setDocument(cliente.document || "");
    setPhone(cliente.phone || "");
    setEmail(cliente.email || "");
    setCep(cliente.cep || "");
    setStreet(cliente.street || "");
    setNeighborhood(cliente.neighborhood || "");
    setCityState(cliente.cityState || cliente.city_state || "");
    setNumber(cliente.number || "");
    setComplement(cliente.complement || "");
    setAddress(cliente.address || "");
    setNotes(cliente.notes ?? (cliente as any).observacoes ?? "");
  };

  const handleCepChange = async (val: string) => {
    const clean = val.replace(/\D/g, "").substring(0, 8);
    setCep(clean);
    if (clean.length === 8) {
      try {
        setIsFetchingCep(true);
        const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
        const data = await res.json();
        if (!data.erro) {
          if (data.logradouro) setStreet(data.logradouro);
          if (data.bairro) setNeighborhood(data.bairro);
          if (data.localidade && data.uf) setCityState(`${data.localidade} / ${data.uf}`);
          addToast("CEP localizado com sucesso!", "success");
        } else {
          addToast("CEP não encontrado.", "warning");
        }
      } catch (e) {
        console.warn("Erro ao buscar CEP:", e);
      } finally {
        setIsFetchingCep(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = clientType === "empresa" ? (companyName.trim() || name.trim()) : name.trim();
    if (!finalName) {
      addToast(clientType === "empresa" ? "O nome da empresa é obrigatório." : "O nome do cliente é obrigatório.", "warning");
      return;
    }

    const fullAddr = [street, number, neighborhood, cityState].filter(Boolean).join(", ");
    const payload: any = {
      tipo: clientType,
      name: finalName,
      companyName: companyName.trim() || (clientType === "empresa" ? finalName : ""),
      responsibleName: responsibleName.trim(),
      document: document.trim(),
      phone: phone.trim(),
      email: email.trim(),
      cep: cep.trim(),
      street: street.trim(),
      neighborhood: neighborhood.trim(),
      cityState: cityState.trim(),
      number: number.trim(),
      complement: complement.trim(),
      address: address.trim() || fullAddr || "",
      notes: notes.trim(),
      observacoes: notes.trim()
    };

    if (isEditing && editingId && !editingId.startsWith("virtual_")) {
      payload.id = editingId;
    } else {
      payload.id = "cli_" + Math.random().toString(36).substring(2, 9);
    }

    const commitClientOffline = () => {
      enqueueOfflineSync({
        kind: "cliente",
        recordId: payload.id,
        companyId: companyOwnerId,
        payload,
      });
      setClientes((prev) => {
        const exists = prev.some((c) => c.id === payload.id);
        const next = exists
          ? prev.map((c) => (c.id === payload.id ? { ...c, ...payload } : c))
          : [payload, ...prev];
        saveOfflineMirror("clientes", companyOwnerId, next);
        return next;
      });
      handleClearForm();
      if (selectedCliente && selectedCliente.id === payload.id) {
        setSelectedCliente(payload);
      }
      if (startSaleAfterCreate && onNewOrderWithClient) {
        onNewOrderWithClient(payload.name, payload.phone || "");
        setStartSaleAfterCreate(false);
      }
      addToast("Cliente salvo offline — será sincronizado ao voltar a internet.", "info");
    };

    if (!isBrowserOnline()) {
      commitClientOffline();
      return;
    }

    try {
      const res = await dbSaveCliente(payload, companyOwnerId);
      const ok = typeof res === "object" && res !== null ? res.success : Boolean(res);
      const errMsg = typeof res === "object" && res !== null && res.error ? res.error : "Falha ao salvar cliente. Verifique sua conexão.";
      if (ok) {
        addToast(
          (isEditing && !editingId?.startsWith("virtual_")) ? "Cliente atualizado com sucesso!" : "Cliente cadastrado permanentemente!", 
          "success"
        );
        notifyRealtimeSync(companyOwnerId, "clients_updated", { id: payload.id });
        handleClearForm();
        await fetchClientes();
        // Update selectedCliente details if currently open
        if (selectedCliente && selectedCliente.id === payload.id) {
          setSelectedCliente(payload);
        }

        // Trigger new sale with this client if requested
        if (startSaleAfterCreate && onNewOrderWithClient) {
          onNewOrderWithClient(payload.name, payload.phone || "");
          setStartSaleAfterCreate(false);
        }
      } else if (isLikelyNetworkError(errMsg)) {
        commitClientOffline();
      } else {
        addToast(errMsg, "error");
      }
    } catch (err: any) {
      console.error("Error saving client:", err);
      if (isLikelyNetworkError(err)) {
        commitClientOffline();
      } else {
        addToast(err?.message || "Erro ao salvar o cliente.", "error");
      }
    }
  };

  const handleDeleteClick = async (id: string, clienteName: string) => {
    if (isAttendant && !adminUnlocked) {
      addToast("Apenas o Administrador pode excluir clientes do sistema.", "warning");
      return;
    }

    if (id.startsWith("virtual_")) {
      addToast(`O cliente "${clienteName}" é temporário e gerado a partir de vendas existentes. Para excluí-lo, remova suas vendas no Histórico de Vendas.`, "warning");
      return;
    }

    if (!confirm(`Tem certeza que deseja excluir o cliente "${clienteName}"? Esta operação é irreversível.`)) {
      return;
    }

    try {
      const delRes = await dbDeleteCliente(id, companyOwnerId);
      const deletedOk = typeof delRes === "object" && delRes !== null ? Boolean(delRes.success) : Boolean(delRes);
      if (deletedOk) {
        addToast("Cliente excluído com sucesso!", "success");
        notifyRealtimeSync(companyOwnerId, "clients_updated", { deletedId: id });
        await fetchClientes();
        if (editingId === id) {
          handleClearForm();
        }
        if (selectedCliente?.id === id) {
          setSelectedCliente(null);
        }
      } else {
        addToast((typeof delRes === "object" && delRes?.error) || "Falha ao excluir o cliente do servidor.", "error");
      }
    } catch (err) {
      console.error("Error deleting client:", err);
      addToast("Erro ao excluir o cliente.", "error");
    }
  };

  // 1. Compile all registered clients and all clients found in sales
  const allUnifiedClientes = React.useMemo(() => {
    const unified: (Cliente & {
      isVirtual?: boolean;
      hasPendingDebts?: boolean;
      isPlacingOrder?: boolean;
      totalSalesCount?: number;
    })[] = [];

    const seen = new Map<string, number>();

    const safeClientes = Array.isArray(clientes) ? clientes : [];
    const safeSales = Array.isArray(sales) ? sales : [];

    // Add all officially registered clients
    safeClientes.forEach((c) => {
      const nameKey = (c.name || "").toLowerCase().trim();
      seen.set(nameKey, unified.length);
      unified.push({
        ...c,
        isVirtual: false,
        hasPendingDebts: false,
        isPlacingOrder: false,
        totalSalesCount: 0,
      });
    });

    // Add/Update using sales list
    safeSales.forEach((s) => {
      if (!s.clientName) return;
      const cleanName = s.clientName.trim();
      const cleanPhone = (s.clientPhone || "").trim();
      const nameKey = cleanName.toLowerCase();

      // Check if they have pending debts (balanceDue > 0)
      const hasDebt = s.balanceDue > 0 && !s.isBudget;
      // Check if they are currently making a request or active order
      const isPlacing = !!s.isBudget || (s.deliveryDate && !s.isBudget);

      if (seen.has(nameKey)) {
        const index = seen.get(nameKey)!;
        const existing = unified[index];
        if (hasDebt) existing.hasPendingDebts = true;
        if (isPlacing) existing.isPlacingOrder = true;
        existing.totalSalesCount = (existing.totalSalesCount || 0) + 1;
        if (!existing.phone && cleanPhone) {
          existing.phone = cleanPhone;
        }
        if (!existing.address && s.deliveryAddress) {
          existing.address = s.deliveryAddress;
        }
      } else {
        seen.set(nameKey, unified.length);
        unified.push({
          id: `virtual_${s.id || Math.random().toString(36).substring(2, 9)}`,
          name: cleanName,
          phone: cleanPhone,
          address: s.deliveryAddress || "",
          notes: "Cadastrado temporariamente via fluxo de venda",
          isVirtual: true,
          hasPendingDebts: hasDebt,
          isPlacingOrder: isPlacing,
          totalSalesCount: 1,
        });
      }
    });

    return unified;
  }, [clientes, sales]);

  // Real-time filtering (local search) over unified list
  const filteredClientes = React.useMemo(() => {
    const safeUnified = Array.isArray(allUnifiedClientes) ? allUnifiedClientes : [];
    return safeUnified.filter(c => {
      const term = debouncedSearchTerm.toLowerCase().trim();
      if (!term) return true;
      return (
        c.name.toLowerCase().includes(term) ||
        (c.phone && c.phone.toLowerCase().includes(term)) ||
        (c.email && c.email.toLowerCase().includes(term)) ||
        (c.address && c.address.toLowerCase().includes(term)) ||
        (c.hasPendingDebts && ("devedor".includes(term) || "baixa".includes(term) || "pendente".includes(term))) ||
        (c.isPlacingOrder && ("pedido".includes(term) || "fazendo".includes(term) || "orçamento".includes(term))) ||
        (c.isVirtual && "não cadastrado".includes(term))
      );
    });
  }, [allUnifiedClientes, debouncedSearchTerm]);

  // Calculate matching sales/budgets for a client
  const getClientSales = (cliente: Cliente) => {
    if (!Array.isArray(sales)) return [];
    return sales.filter(s => {
      const sName = (s.clientName || "").toLowerCase().trim();
      const cName = (cliente.name || "").toLowerCase().trim();
      
      const sPhone = (s.clientPhone || "").replace(/\D/g, "");
      const cPhone = (cliente.phone || "").replace(/\D/g, "");
      
      const nameMatches = sName && cName && sName === cName;
      const phoneMatches = sPhone && cPhone && sPhone === cPhone;
      
      return nameMatches || phoneMatches;
    });
  };

  // Get all unique service descriptions performed for a client
  const getClientServices = (cliente: Cliente) => {
    if (!Array.isArray(sales)) return [];
    const clientSales = getClientSales(cliente);
    const servicesSet = new Set<string>();
    clientSales.forEach(s => {
      if (Array.isArray(s.items)) {
        s.items.forEach((item: any) => {
          if (item.description) {
            servicesSet.add(item.description.trim());
          }
        });
      }
    });
    return Array.from(servicesSet);
  };

  // Helper to format date
  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
    } catch (e) {
      return dateStr;
    }
  };

  // Calculations for current selected client
  const clientSales = selectedCliente ? getClientSales(selectedCliente) : [];
  const totalOrders = clientSales.length;
  const totalSpent = clientSales
    .filter(s => !s.isBudget)
    .reduce((sum, s) => sum + (s.totalValue || 0), 0);
  const totalPending = clientSales
    .filter(s => !s.isBudget)
    .reduce((sum, s) => sum + (s.balanceDue || 0), 0);

  // Dar Baixa handler
  const handleExecuteBaixa = (sale: any) => {
    if (!onSaveSale) {
      addToast("Erro crítico: Função de salvamento não está disponível.", "error");
      return;
    }

    const amountPaidNow = parsePriceInput(baixaAmount);
    if (amountPaidNow < 0) {
      addToast("O valor do pagamento não pode ser negativo.", "warning");
      return;
    }

    if (amountPaidNow > sale.balanceDue + 0.01) {
      if (!confirm(`O valor pago (R$ ${amountPaidNow}) é maior que o saldo devedor (R$ ${sale.balanceDue}). Confirmar mesmo assim?`)) {
        return;
      }
    }

    const updatedDownPayment = Number((sale.downPayment + amountPaidNow).toFixed(2));
    const rawBalanceDue = Number((sale.totalValue - updatedDownPayment).toFixed(2));
    const updatedBalanceDue = rawBalanceDue >= 0.01 ? rawBalanceDue : 0;
    const isFullyPaid = updatedBalanceDue === 0;
    const updatedNetProfit = sale.totalValue - (sale.operationCost || 0);

    const currentPayments = sale.payments && sale.payments.length > 0 
      ? sale.payments 
      : (sale.downPayment > 0 
          ? [{
              id: Math.random().toString(36).substring(2, 9).toUpperCase(),
              amount: sale.downPayment,
              date: sale.date,
              method: sale.paymentMethod || 'dinheiro' as const
            }]
          : []
        );

    const updatedPayments = [...currentPayments];
    if (amountPaidNow > 0) {
      updatedPayments.push({
        id: Math.random().toString(36).substring(2, 9).toUpperCase(),
        amount: amountPaidNow,
        date: new Date().toISOString(),
        method: baixaMethod
      });
    }

    const originalOrderDate = sale.orderDate || (sale.date ? getLocalDateFromISO(sale.date) : getLocalDateFromISO(new Date().toISOString()));

    const updatedSale: any = {
      ...sale,
      downPayment: updatedDownPayment,
      balanceDue: updatedBalanceDue,
      netProfit: updatedNetProfit,
      orderDate: originalOrderDate,
      payments: updatedPayments,
    };

    if (isFullyPaid && baixaDeliverToday) {
      updatedSale.deliveryDate = new Date().toISOString().substring(0, 10);
      updatedSale.materialEntregue = true;
      updatedSale.deliveredAt = new Date().toISOString();
    } else if (!isFullyPaid) {
      updatedSale.materialEntregue = false;
    }

    try {
      onSaveSale(updatedSale);
      addToast(
        amountPaidNow > 0
          ? isFullyPaid
            ? `Baixa quitada com sucesso! Recebido R$ ${amountPaidNow.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`
            : `Pagamento parcial de R$ ${amountPaidNow.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} registrado! Saldo restante: R$ ${updatedBalanceDue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (Pendente).`
          : "Entrega registrada com sucesso!",
        "success"
      );
      setBaixaSaleId(null);
      setBaixaAmount("");
    } catch (err) {
      console.error("Error executing baixa:", err);
      addToast("Erro ao registrar a baixa do pedido.", "error");
    }
  };

  // Reschedule delivery handler
  const handleSaveReschedule = (sale: any) => {
    if (!onSaveSale) {
      addToast("Erro crítico: Função de salvamento não está disponível.", "error");
      return;
    }
    if (!newDeliveryDate) {
      addToast("Por favor, selecione uma data de entrega válida.", "warning");
      return;
    }

    const updatedSale = {
      ...sale,
      deliveryDate: newDeliveryDate,
      deliveryReason: newDeliveryReason.trim() || undefined
    };

    try {
      onSaveSale(updatedSale);
      addToast(`Entrega atualizada para ${newDeliveryDate.split("-").reverse().join("/")}! 🚚`, "success");
      setRescheduleSaleId(null);
      setNewDeliveryDate("");
      setNewDeliveryReason("");
    } catch (err) {
      console.error("Error rescheduling:", err);
      addToast("Erro ao reagendar entrega.", "error");
    }
  };

  // Receipt PDF Download handler
  const handleDownloadPDF = (sale: any) => {
    const doc = new jsPDF();
    const formattedDate = formatDate(sale.date);

    const formatCurrency = (val: number) => {
      return `R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };

    const docId = sale.id;
    const formattedDocId = (() => {
      const rawId = docId || "";
      const digits = rawId.replace(/\D/g, "");
      if (digits) {
        return digits.padStart(5, "0");
      }
      return String(rawId).padStart(5, "0");
    })();
    const subtotal = sale.items ? sale.items.reduce((acc: number, current: any) => acc + (current.totalValue || 0), 0) : 0;

    const drawReceiptCopy = (yOffset: number, label: "VIA DO CLIENTE" | "VIA DA EMPRESA") => {
      const hasDeliveryFlag = Boolean(sale.useMotoboy || Number(sale.motoboyCost) > 0 || (sale.deliveryAddress || "").trim().length > 0);
      const resolvedDeliveryAddress = (
        sale.deliveryAddress ||
        (hasDeliveryFlag ? selectedCliente?.address : "") ||
        ""
      ).trim();
      const isDelivery = Boolean(hasDeliveryFlag || resolvedDeliveryAddress.length > 0);

      const headerBottomY = drawModernReceiptHeader({
        doc,
        yOffset,
        company,
        companyLogoBase64: company?.logo,
        docTitle: sale.isBudget ? "ORÇAMENTO" : "RECIBO DE VENDA",
        formattedDate,
        formattedDocId,
        viaLabel: label,
        isDelivery,
      });

      const customerBottomY = drawModernCustomerBlock({
        doc,
        startY: headerBottomY + 2.2,
        clientName: sale.clientName,
        clientPhone: sale.clientPhone || selectedCliente?.phone,
        isDelivery,
        deliveryAddress: resolvedDeliveryAddress,
        orderDate: sale.orderDate,
        deliveryDate: sale.deliveryDate,
      });

      const shiftY = Math.max(0, customerBottomY + 2.5 - (yOffset + 49));

      doc.setFillColor(15, 23, 42);
      doc.rect(10, yOffset + 49 + shiftY, 190, 6, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text("DESCRIÇÃO DO ITEM / SERVIÇO", 13, yOffset + 53 + shiftY);
      doc.text("QTD", 115, yOffset + 53 + shiftY);
      doc.text("V. UNITÁRIO", 138, yOffset + 53 + shiftY);
      doc.text("V. TOTAL", 170, yOffset + 53 + shiftY);

      let itemY = yOffset + 58 + shiftY;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(50, 50, 50);

      const itemsList = sale.items || [];
      const maxItemsH = 30;
      const rowH = Math.max(3.5, Math.min(5.0, maxItemsH / Math.max(1, itemsList.length)));
      const fontSize = Math.max(5.0, Math.min(7.5, 7.5 * (rowH / 5.0)));

      if (itemsList.length > 0) {
        itemsList.forEach((item: any, idx: number) => {
          if (idx % 2 === 0) {
            doc.setFillColor(248, 250, 252);
            doc.rect(10, itemY - 3, 190, rowH, "F");
          }
          doc.setFont("helvetica", "normal");
          doc.setFontSize(fontSize);
          doc.setTextColor(15, 23, 42);
          doc.text(String(item.description || "Item Sem Descrição").toUpperCase(), 13, itemY);
          doc.text(String(item.quantity || 1), 115, itemY);
          doc.text(formatCurrency(item.unitValue || 0), 138, itemY);
          doc.text(formatCurrency(item.totalValue || 0), 170, itemY);
          itemY += rowH;
        });
      }

      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.2);
      doc.line(10, itemY + 1, 200, itemY + 1);
      itemY += 5;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text("CONDIÇÕES FINANCEIRAS DESTA COMPRA", 10, itemY);
      itemY += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Subtotal Geral dos Itens: ${formatCurrency(subtotal)}`, 10, itemY);
      doc.text(`Desconto Aplicado: -${formatCurrency(sale.discount || 0)}`, 100, itemY);
      itemY += 4;
      doc.text(`Sinal/Pago: ${formatCurrency(sale.downPayment || 0)}`, 10, itemY);
      
      doc.setFont("helvetica", "bold");
      if (sale.balanceDue > 0) {
        doc.setTextColor(220, 38, 38);
        doc.text(`A RECEBER / SALDO DEVEDOR: ${formatCurrency(sale.balanceDue)}`, 100, itemY);
      } else {
        doc.setTextColor(22, 163, 74);
        doc.text("PAGO INTEGRAL / RETIRADA LIBERADA", 100, itemY);
      }
      
      itemY += 4.5;
      doc.setTextColor(71, 85, 105);
      doc.setFont("helvetica", "normal");
      if (sale.deliveryDate) {
        const dStr = sale.deliveryDate.split("T")[0].split("-").reverse().join("/");
        doc.text(`Previsão / Retirado em: ${dStr}`, 10, itemY);
      } else {
        doc.text("Previsão / Retirado em: RETIRADA PENDENTE", 10, itemY);
      }
      
      itemY += 6;
      doc.setFillColor(241, 245, 249);
      doc.rect(10, itemY, 190, 8, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`TOTAL FINAL DO DOCUMENTO: ${formatCurrency(sale.totalValue || 0)}`, 13, itemY + 5);

      if (sale.isBudget) {
        doc.setFontSize(7.5);
        doc.setTextColor(220, 100, 0);
        doc.text("ESTE DOCUMENTO É APENAS UM ORÇAMENTO", 120, itemY + 5);
      }

      drawModernReceiptFooter({
        doc,
        startY: Math.min(itemY + 10.5, yOffset + 118.2),
        companyPhone: company?.phone,
        viaLabel: label,
        compact: true,
        fullWidth: true,
      });
    };

    drawReceiptCopy(5, "VIA DO CLIENTE");
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.4);
    for (let i = 0; i < 210; i += 4) {
      doc.line(i, 148.5, i + 2, 148.5);
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("✂ Corte aqui", 105, 149.5, { align: "center" });
    drawReceiptCopy(153.5, "VIA DA GRÁFICA / PRODUÇÃO");

    const docName = `Recibo_${sale.clientName.replace(/\s+/g, "_")}_${sale.id}.pdf`;
    doc.save(docName);
    addToast("PDF do recibo gerado e baixado!", "success");
  };

  // Whatsapp receipt sharing handler
  const handleShareWhatsApp = (sale: any) => {
    const companyName = company?.tradingName || "Sistema de Vendas";
    const formattedTotal = `R$ ${sale.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
    const balanceMessage = sale.balanceDue > 0 
      ? `\n⚠️ *Saldo Devedor:* R$ ${sale.balanceDue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
      : `\n✅ *Status:* Totalmente Pago!`;

    const messageText = `Olá, *${sale.clientName}*!\n\nSegue o resumo de sua compra na *${companyName}*:\n\n📄 *Recibo:* #${sale.id}\n💰 *Valor Total:* ${formattedTotal}\n📥 *Sinal/Pago:* R$ ${sale.downPayment.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}${balanceMessage}\n\nSeu recibo digital em PDF foi registrado no sistema! Agradecemos a preferência.\n\nAtenciosamente,\n*${companyName}*`;
    
    let cleanPhone = (sale.clientPhone || "").replace(/\D/g, "");
    if (cleanPhone.length > 0 && !cleanPhone.startsWith("55") && cleanPhone.length <= 11) {
      cleanPhone = "55" + cleanPhone;
    }
    
    const url = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(messageText)}`;
    window.open(url, "_blank");
    addToast("Redirecionando para o WhatsApp do cliente...", "info");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 md:gap-4 animate-fade-in font-sans max-w-full overflow-x-hidden">
      {/* 1. Add/Edit Form Column */}
      <div className="lg:col-span-1 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden h-fit min-w-0">
        <div className="p-3.5 md:p-4 border-b border-slate-800 bg-slate-950/40 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-cyan-500/10 text-cyan-405 rounded-lg">
              <User className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-xs font-black text-slate-100 uppercase tracking-widest">
                {isEditing ? "Editar Cliente" : "Novo Cliente"}
              </h2>
              <p className="text-[9px] text-slate-400 font-mono uppercase mt-0.5">
                {isEditing ? "Atualizar registro seguro" : "Cadastro isolado multi-tenant"}
              </p>
            </div>
          </div>
          {isEditing && (
            <button 
              onClick={handleClearForm}
              className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded transition cursor-pointer"
              title="Cancelar Edição"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-2.5">
          {/* Seletor Pessoa Física / Empresa */}
          <div className="flex items-center bg-slate-950 p-0.5 rounded-xl border border-slate-800 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setClientType("fisica")}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                clientType === "fisica"
                  ? "bg-cyan-500 text-slate-950 font-black shadow-[0_0_10px_rgba(6,182,212,0.4)]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <User className="h-3 w-3" />
              Pessoa Física
            </button>
            <button
              type="button"
              onClick={() => setClientType("empresa")}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                clientType === "empresa"
                  ? "bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-black shadow-[0_0_10px_rgba(245,158,11,0.4)]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Building2 className="h-3 w-3" />
              Empresa
            </button>
          </div>

          {clientType === "empresa" ? (
            <>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-amber-300 uppercase tracking-wider block">
                  Nome da Empresa (Razão Social / Fantasia) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Gráfica Alpha Ltda"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    setName(e.target.value);
                  }}
                  className="w-full bg-slate-950 border border-amber-500/40 focus:border-amber-400 rounded-lg px-3 py-1.5 text-xs text-amber-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-400 transition-all font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                  Nome do Responsável
                </label>
                <input
                  type="text"
                  placeholder="Ex: Carlos Silva"
                  value={responsibleName}
                  onChange={(e) => setResponsibleName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                  CNPJ ou CPF
                </label>
                <input
                  type="text"
                  placeholder="Ex: 00.000.000/0001-00"
                  value={document}
                  onChange={(e) => setDocument(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-mono"
                />
              </div>

              {/* CEP com Busca Automática ViaCEP */}
              <div className="space-y-1">
                <label className="text-[10px] font-black text-amber-300 uppercase tracking-wider flex items-center justify-between">
                  <span>CEP (8 dígitos)</span>
                  {isFetchingCep && <Loader2 className="h-3 w-3 animate-spin text-amber-400" />}
                </label>
                <input
                  type="text"
                  maxLength={9}
                  placeholder="00000-000"
                  value={cep}
                  onChange={(e) => handleCepChange(e.target.value)}
                  className="w-full bg-slate-950 border border-amber-500/30 focus:border-amber-400 rounded-lg px-3 py-1.5 text-xs text-amber-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-400 transition-all font-mono"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                    Rua / Logradouro
                  </label>
                  <input
                    type="text"
                    placeholder="Rua, Av."
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                    Número
                  </label>
                  <input
                    type="text"
                    placeholder="Nº"
                    value={number}
                    onChange={(e) => setNumber(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                    Bairro
                  </label>
                  <input
                    type="text"
                    placeholder="Bairro"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                    Cidade / UF
                  </label>
                  <input
                    type="text"
                    placeholder="Cidade / UF"
                    value={cityState}
                    onChange={(e) => setCityState(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                  Complemento
                </label>
                <input
                  type="text"
                  placeholder="Sala, Galpão, Bloco"
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
                />
              </div>
            </>
          ) : (
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
                Nome Completo <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Ex: João da Silva"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
              Telefone Celular
            </label>
            <input
              type="tel"
              placeholder="Ex: (11) 98765-4321"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
              E-mail
            </label>
            <input
              type="email"
              placeholder="Ex: cliente@provedor.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
              Endereço / Entrega
            </label>
            <input
              type="text"
              placeholder="Ex: Rua das Flores, 123 - Centro"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-300 uppercase tracking-wider block">
              Anotações Internas
            </label>
            <textarea
              placeholder="Ex: Prefere entregas à tarde, cliente recorrente, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg p-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans resize-none"
            />
          </div>

          <div className="flex items-center gap-2 py-0.5 select-none">
            <input
              type="checkbox"
              id="startSaleAfterCreate"
              checked={startSaleAfterCreate}
              onChange={(e) => setStartSaleAfterCreate(e.target.checked)}
              className="h-3.5 w-3.5 bg-slate-950 border-slate-800 rounded text-cyan-500 focus:ring-cyan-500/20 cursor-pointer"
            />
            <label htmlFor="startSaleAfterCreate" className="text-[9.5px] text-slate-400 hover:text-slate-200 font-bold uppercase tracking-wider cursor-pointer">
              Fazer nova venda com ele após cadastrar
            </label>
          </div>

          <div className="pt-1.5 flex gap-2">
            <button
              type="submit"
              className="flex-1 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700 text-white text-[10px] font-black uppercase tracking-wider py-2.5 px-3 rounded-lg shadow-lg shadow-cyan-500/10 hover:shadow-cyan-500/20 transition duration-200 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{isEditing ? "Salvar Alterações" : "Cadastrar Cliente"}</span>
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={handleClearForm}
                className="bg-slate-850 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[10px] font-black uppercase tracking-wider py-2.5 px-3 rounded-lg border border-slate-850 transition cursor-pointer"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>

        <div className="px-4 py-3 bg-slate-950/40 border-t border-slate-800 text-[9px] text-slate-500 flex items-center gap-1 font-mono select-none">
          <Shield className="h-3 w-3 text-cyan-455 animate-pulse" />
          <span className="uppercase tracking-wider">🔒 Isolar dados por ID: {currentUser?.id?.substring(0, 10)}...</span>
        </div>
      </div>

      {/* 2. Client Grid/List Column */}
      <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl flex flex-col min-h-0 md:min-h-[500px] min-w-0">
        {/* Search & Header controls */}
        <div className="p-3.5 md:p-5 border-b border-slate-800 bg-slate-950/40 flex flex-col md:flex-row gap-2.5 md:gap-4 items-stretch md:items-center justify-between">
          <div className="w-full md:w-72 relative min-w-0">
            <input
              type="text"
              placeholder="Buscar por nome, telefone, email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-850 focus:border-cyan-500 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all font-sans"
            />
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-600" />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
            <button
              onClick={fetchClientes}
              className="p-2 bg-slate-950 hover:bg-slate-850 text-slate-400 hover:text-slate-200 rounded-xl border border-slate-850 hover:border-slate-800 transition-all cursor-pointer flex items-center gap-2 text-xs font-bold"
              title="Sincronizar"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
              <span className="font-sans">Atualizar</span>
            </button>
            <div className="px-3 py-1.5 bg-slate-950 text-cyan-405 font-mono text-[10px] font-black rounded-lg border border-slate-850 select-none uppercase tracking-wider">
              Total: {filteredClientes.length}
            </div>
          </div>
        </div>

        {/* Content View */}
        <div className="flex-grow p-3 md:p-5 overflow-y-auto max-h-[65dvh] md:max-h-[650px]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 space-y-3">
              <RefreshCw className="h-8 w-8 animate-spin text-cyan-500 stroke-[1.5]" />
              <p className="text-xs font-mono uppercase tracking-widest">Buscando banco de dados isolado...</p>
            </div>
          ) : filteredClientes.length === 0 ? (
            <div className="text-center py-20 text-slate-600 space-y-3">
              <User className="h-12 w-12 mx-auto text-slate-700 stroke-[1.2]" />
              <div>
                <p className="text-sm font-bold text-slate-400">Nenhum cliente cadastrado</p>
                <p className="text-xs text-slate-500 mt-1">Insira as informações ao lado para criar o primeiro registro seguro.</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {(Array.isArray(filteredClientes) ? filteredClientes.slice(0, visibleClientsCount) : []).map((cliente) => {
                const totalMatchingSales = getClientSales(cliente).length;
                return (
                  <div 
                    key={cliente.id} 
                    onClick={() => setSelectedCliente(cliente)}
                    className="bg-slate-950/30 hover:bg-slate-950/60 border border-slate-850 hover:border-slate-800 rounded-lg p-2 flex items-center justify-between gap-3 transition-all duration-150 cursor-pointer group"
                    id={`client-row-${cliente.id}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {/* Mini visual avatar */}
                      <div className="w-6.5 h-6.5 bg-cyan-500/10 group-hover:bg-cyan-500/20 text-cyan-400 rounded-md flex items-center justify-center font-bold text-xs shrink-0 select-none">
                        {cliente.name.charAt(0).toUpperCase()}
                      </div>
                      
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                        {/* Clickable Client Name */}
                        <span className="text-xs font-bold text-slate-200 group-hover:text-cyan-400 transition-colors uppercase tracking-wide truncate">
                          {cliente.name}
                        </span>

                        {cliente.phone && (
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            ({cliente.phone})
                          </span>
                        )}

                        {/* Tiny Status Badges */}
                        <div className="flex items-center gap-1 shrink-0">
                          {cliente.isVirtual ? (
                            <span className="text-[8px] font-black uppercase px-1 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20">
                              Temp
                            </span>
                          ) : (
                            <span className="text-[8px] font-black uppercase px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                              Salvo
                            </span>
                          )}

                          {cliente.hasPendingDebts && (
                            <span className="text-[8px] font-black uppercase px-1 py-0.5 rounded bg-rose-500/10 text-rose-500 border border-rose-500/20 animate-pulse">
                              ⚠️ Tem que dar Baixa
                            </span>
                          )}

                          {cliente.isPlacingOrder && (
                            <span className="text-[8px] font-black uppercase px-1 py-0.5 rounded bg-cyan-500/10 text-brand-cyan border border-brand-cyan/20">
                              📦 Fazendo Pedido
                            </span>
                          )}

                          {totalMatchingSales > 0 && (
                            <span className="text-[8px] font-mono font-bold px-1 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                              {totalMatchingSales} Ped.
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Action buttons for editing */}
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleEditClick(cliente)}
                        className="p-1 hover:bg-slate-800 text-slate-500 hover:text-cyan-400 rounded transition cursor-pointer"
                        title={cliente.isVirtual ? "Cadastrar / Editar Cliente" : "Editar Cadastro"}
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </button>
                      {(!isAttendant || adminUnlocked) && (
                        <button
                          onClick={() => handleDeleteClick(cliente.id, cliente.name)}
                          className="p-1 hover:bg-slate-800 text-slate-500 hover:text-rose-500 rounded transition cursor-pointer"
                          title="Excluir Cliente"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {Array.isArray(filteredClientes) && filteredClientes.length > visibleClientsCount && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 mt-1 bg-slate-950/70 border border-slate-800 rounded-lg text-xs">
                  <span className="text-slate-400 font-mono">
                    Mostrando <strong className="text-slate-200">{Math.min(visibleClientsCount, filteredClientes.length)}</strong> de{" "}
                    <strong className="text-slate-200">{filteredClientes.length}</strong> clientes
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleClientsCount((prev) => prev + 30)}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-bold text-xs cursor-pointer transition-colors"
                  >
                    Carregar mais (+30)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. Detailed Client History & CRM Analytics Modal */}
      {selectedCliente && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2.5 md:p-4 animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92dvh] md:max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-3.5 md:p-5 border-b border-slate-800 bg-slate-950/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
                <div className="p-2 bg-cyan-500/10 text-cyan-405 rounded-xl shrink-0">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs md:text-sm font-black text-slate-100 uppercase tracking-widest truncate">
                    Perfil & Histórico Operacional
                  </h2>
                  <p className="text-[10px] text-slate-400 font-mono uppercase mt-0.5 truncate">
                    Sincronização analítica em tempo real
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedCliente(null)}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded-lg transition cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Split Modal Content */}
            <div className="flex-grow p-3.5 md:p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
              {/* Left Column: Profile Card & Dynamic Metrics */}
              <div className="md:col-span-1 space-y-4 md:space-y-5 min-w-0">
                <div className="bg-slate-950/40 border border-slate-850 rounded-xl p-3.5 md:p-5 text-center space-y-3 md:space-y-4">
                  <div className="w-16 h-16 bg-gradient-to-tr from-cyan-500 to-blue-600 text-white rounded-2xl flex items-center justify-center font-black text-2xl mx-auto shadow-lg shadow-cyan-500/10">
                    {selectedCliente.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-100 uppercase tracking-wide">
                      {selectedCliente.name}
                    </h3>
                    <span className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block mt-1">
                      Código: {selectedCliente.id}
                    </span>
                  </div>

                  <div className="border-t border-slate-850/60 pt-4 space-y-2.5 text-xs text-left">
                    {selectedCliente.phone && (
                      <div className="flex items-center gap-2 text-slate-400">
                        <Phone className="h-4 w-4 text-slate-600 shrink-0" />
                        <span className="font-mono">{selectedCliente.phone}</span>
                      </div>
                    )}
                    {selectedCliente.email && (
                      <div className="flex items-center gap-2 text-slate-400 min-w-0">
                        <Mail className="h-4 w-4 text-slate-600 shrink-0" />
                        <span className="truncate block" title={selectedCliente.email}>{selectedCliente.email}</span>
                      </div>
                    )}
                    {selectedCliente.address && (
                      <div className="flex items-center gap-2 text-slate-400">
                        <MapPin className="h-4 w-4 text-slate-600 shrink-0" />
                        <span className="leading-tight text-slate-450">{selectedCliente.address}</span>
                      </div>
                    )}
                  </div>

                  {(selectedCliente.notes || (selectedCliente as any).observacoes) && (
                    <div className="bg-slate-900/60 border border-slate-850/60 rounded-xl p-3 text-left">
                      <span className="text-[9px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">Observações Internas</span>
                      <p className="text-[11px] text-slate-400 italic font-serif leading-relaxed">
                        "{selectedCliente.notes || (selectedCliente as any).observacoes}"
                      </p>
                    </div>
                  )}
                </div>

                {/* Dynamic CRM Metrics Widgets */}
                <div className="space-y-3">
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block pl-1">Indicadores de Compra</span>
                  
                  <div className="grid grid-cols-1 gap-2.5">
                    <div className="bg-slate-950/30 border border-slate-850/40 rounded-xl p-3.5 flex items-center gap-3.5">
                      <div className="p-2 bg-cyan-500/10 text-cyan-405 rounded-lg shrink-0">
                        <ShoppingBag className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block font-bold uppercase tracking-wider">Volume de Pedidos</span>
                        <strong className="text-sm font-black text-slate-200 font-mono">{totalOrders}</strong>
                      </div>
                    </div>

                    <div className="bg-slate-950/30 border border-slate-850/40 rounded-xl p-3.5 flex items-center gap-3.5">
                      <div className="p-2 bg-emerald-500/10 text-emerald-455 rounded-lg shrink-0">
                        <TrendingUp className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block font-bold uppercase tracking-wider">Total Consumido</span>
                        <strong className="text-sm font-black text-cyan-400 font-mono">
                          R$ {totalSpent.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </strong>
                      </div>
                    </div>

                    <div className="bg-slate-950/30 border border-slate-850/40 rounded-xl p-3.5 flex items-center gap-3.5">
                      <div className={`p-2 rounded-lg shrink-0 ${totalPending > 0 ? "bg-rose-500/10 text-rose-455 animate-pulse" : "bg-slate-900 text-slate-650"}`}>
                        <Wallet className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block font-bold uppercase tracking-wider">Saldo Pendente</span>
                        <strong className={`text-sm font-black font-mono ${totalPending > 0 ? "text-rose-500" : "text-slate-400"}`}>
                          R$ {totalPending.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Complete Orders History Scroll list with Thermal Ticket design and Dar Baixa */}
              <div className="md:col-span-2 flex flex-col h-full min-h-0 md:min-h-[350px] min-w-0">
                <div className="border-b border-slate-850 pb-3 flex flex-wrap gap-2 justify-between items-center">
                  <span className="text-xs font-black uppercase text-slate-300 tracking-wider">Histórico de Transações e Serviços</span>
                  <button
                    onClick={() => {
                      if (onNewOrderWithClient) {
                        onNewOrderWithClient(selectedCliente.name, selectedCliente.phone || "");
                        setSelectedCliente(null);
                        addToast("Direcionado com cliente selecionado para Novo Pedido!", "success");
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500 hover:bg-cyan-600 text-slate-950 text-[11px] font-black uppercase rounded-lg transition shadow-lg shadow-cyan-500/10 cursor-pointer"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    <span>Novo Pedido</span>
                  </button>
                </div>

                <div className="flex-grow overflow-y-auto max-h-[550px] mt-4 space-y-3.5 md:space-y-5 pr-1 customize-scrollbar">
                  {clientSales.length === 0 ? (
                    <div className="text-center py-16 text-slate-600 space-y-2">
                      <AlertCircle className="h-10 w-10 mx-auto text-slate-700 stroke-[1.2]" />
                      <div>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Sem transações</p>
                        <p className="text-[11px] text-slate-500 mt-1">Este cliente ainda não possui nenhuma venda ou orçamento faturado.</p>
                      </div>
                    </div>
                  ) : (
                    (Array.isArray(clientSales) ? clientSales : []).map((sale) => {
                      const isBudget = !!sale.isBudget;
                      const hasBalanceDue = (sale.balanceDue || 0) > 0;
                      
                      return (
                        <div 
                          key={sale.id} 
                          className="bg-slate-950 border border-slate-850 hover:border-slate-800 rounded-xl p-3.5 md:p-5 space-y-3 md:space-y-4 relative overflow-hidden transition-all duration-200 shadow-md"
                        >
                          {/* Receipt Top Header */}
                          <div className="flex justify-between items-start border-b border-dashed border-slate-700/60 pb-3">
                            <div>
                              <div className="flex items-center gap-1.5 text-[10px] text-cyan-400 font-mono font-bold tracking-widest uppercase mb-1">
                                <Clipboard className="h-3 w-3" />
                                <span>#{sale.id}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
                                <Clock className="h-3 w-3 text-slate-500" />
                                <span>{formatDate(sale.date)}</span>
                              </div>
                            </div>
                            
                            <div className="text-right">
                              {isBudget ? (
                                <span className="text-[9px] font-mono font-black uppercase tracking-wider bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2.5 py-1 rounded-md">
                                  Orçamento
                                </span>
                              ) : hasBalanceDue ? (
                                <span className="text-[9px] font-mono font-black uppercase tracking-wider bg-red-500/10 text-red-400 border border-red-500/20 px-2.5 py-1 rounded-md animate-pulse">
                                  Pendente
                                </span>
                              ) : !sale.materialEntregue ? (
                                <span className="text-[9px] font-mono font-black uppercase tracking-wider bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2.5 py-1 rounded-md">
                                  Pago • Aguardando Retirada
                                </span>
                              ) : (
                                <span className="text-[9px] font-mono font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-450 border border-emerald-500/20 px-2.5 py-1 rounded-md">
                                  Finalizado e Entregue
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Receipt Items Details */}
                          <div className="space-y-2">
                            <div className="text-[10px] text-slate-500 uppercase tracking-widest font-mono font-bold">Serviço(s) Realizado(s):</div>
                            <div className="space-y-1 bg-slate-900/60 border border-slate-850/65 p-3.5 rounded-xl font-mono text-xs text-slate-400">
                              {Array.isArray(sale.items) && sale.items.length > 0 ? (
                                sale.items.map((item: any, idx: number) => (
                                  <div key={item.id || idx} className="flex justify-between gap-3 text-slate-300">
                                    <span className="truncate">
                                      {item.quantity}x {item.description}
                                    </span>
                                    <span className="shrink-0 font-bold text-slate-100">
                                      R$ {Number(item.totalValue || item.unitValue * item.quantity).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                ))
                              ) : (
                                <span className="italic text-slate-650">Nenhum item cadastrado</span>
                              )}
                            </div>
                          </div>

                          {/* Financial conditions & outstanding balances */}
                          <div className="bg-slate-950/30 rounded-xl p-3 border border-slate-850/30 flex flex-wrap justify-between items-center text-xs font-mono text-slate-400 gap-y-2">
                            <div className="flex gap-4 flex-wrap">
                              <span>
                                Total: <strong className="text-white">R$ {Number(sale.totalValue || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
                              </span>
                              {Number(sale.discount || 0) > 0 && (
                                <span className="text-rose-450">
                                  Desc: R$ {Number(sale.discount).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                </span>
                              )}
                              {Number(sale.downPayment || 0) > 0 && (
                                <span className="text-emerald-450">
                                  Sinal/Sinal Pago: R$ {Number(sale.downPayment).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                </span>
                              )}
                            </div>

                            {hasBalanceDue && !isBudget && (
                              <div className="text-[11px] text-rose-400 font-bold bg-rose-500/10 px-2.5 py-0.5 rounded-md flex items-center gap-1 border border-rose-500/20">
                                <AlertTriangle className="h-3.5 w-3.5 animate-pulse" />
                                <span>Falta Receber: R$ {Number(sale.balanceDue).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                              </div>
                            )}
                          </div>

                          {/* Delivery Date Display */}
                          <div className="border-t border-dashed border-slate-700/60 pt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                              <Calendar className="h-4 w-4 text-slate-500" />
                              <span>Previsão / Retirado em:</span>
                              <strong className="text-slate-200">
                                {sale.deliveryDate 
                                  ? getLocalDateFromISO(sale.deliveryDate).split("-").reverse().join("/") 
                                  : "RETIRADA PENDENTE"
                                }
                              </strong>
                              {sale.deliveryReason && (
                                <span className="text-[10px] text-amber-500 italic font-sans truncate max-w-xs block ml-1" title={sale.deliveryReason}>
                                  ({sale.deliveryReason})
                                </span>
                              )}
                            </div>
                            
                            {/* Buttons to print PDF or Share on Whatsapp */}
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => handleDownloadPDF(sale)}
                                className="p-1.5 rounded bg-slate-900 border border-slate-800 text-cyan-405 hover:bg-slate-850 flex items-center gap-1.5 cursor-pointer text-[10px] font-bold uppercase tracking-wider transition hover:-translate-y-0.5"
                                title="Imprimir Recibo PDF"
                              >
                                <FileDown className="h-3.5 w-3.5" />
                                <span>PDF</span>
                              </button>

                              <button
                                onClick={() => handleShareWhatsApp(sale)}
                                className="p-1.5 rounded bg-slate-900 border border-slate-800 text-emerald-400 hover:bg-slate-850 flex items-center gap-1.5 cursor-pointer text-[10px] font-bold uppercase tracking-wider transition hover:-translate-y-0.5"
                                title="Enviar pelo WhatsApp"
                              >
                                <Share2 className="h-3.5 w-3.5" />
                                <span>WhatsApp</span>
                              </button>
                            </div>
                          </div>

                          {/* Inline Dar Baixa and Reschedule Actions */}
                          {!isBudget && (
                            <div className="border-t border-slate-850/60 pt-3 mt-1 flex flex-wrap gap-2 justify-end">
                              {/* If it has outstanding balance, allow "Dar Baixa" */}
                              {hasBalanceDue && (
                                <button
                                  onClick={() => {
                                    if (baixaSaleId === sale.id) {
                                      setBaixaSaleId(null);
                                    } else {
                                      setBaixaSaleId(sale.id);
                                      setBaixaAmount(String(sale.balanceDue));
                                      setBaixaMethod("pix");
                                      setBaixaDeliverToday(true);
                                      setRescheduleSaleId(null);
                                    }
                                  }}
                                  className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-black uppercase rounded-lg transition-all hover:scale-[1.02] shadow-sm cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Dar Baixa e Entregar</span>
                                </button>
                              )}

                              {/* Button to reschedule delivery prediction date */}
                              <button
                                onClick={() => {
                                  if (rescheduleSaleId === sale.id) {
                                    setRescheduleSaleId(null);
                                  } else {
                                    setRescheduleSaleId(sale.id);
                                    setNewDeliveryDate(sale.deliveryDate ? getLocalDateFromISO(sale.deliveryDate) : "");
                                    setNewDeliveryReason(sale.deliveryReason || "");
                                    setBaixaSaleId(null);
                                  }
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10.5px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                              >
                                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                <span>Agendar Entrega</span>
                              </button>

                              {/* Redirect to full edit */}
                              <button
                                onClick={() => {
                                  if (onEditSale) {
                                    onEditSale(sale);
                                    setSelectedCliente(null);
                                  }
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-white text-[10.5px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                              >
                                <Edit2 className="h-3.5 w-3.5 text-slate-500" />
                                <span>Editar</span>
                              </button>
                            </div>
                          )}

                          {/* Dar Baixa Inline Form Panel */}
                          {baixaSaleId === sale.id && (
                            <div className="mt-3 bg-slate-950 border border-slate-850/80 rounded-xl p-4.5 space-y-4 animate-fade-in font-sans">
                              <div className="flex items-center justify-between">
                                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-455 flex items-center gap-1">
                                  <DollarSign className="h-4 w-4" />
                                  <span>Registrar Recebimento & Baixa de Material</span>
                                </h4>
                                <button 
                                  onClick={() => setBaixaSaleId(null)}
                                  className="p-1 hover:bg-slate-850 rounded-lg text-slate-550 hover:text-white transition"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-3.5 text-xs text-left text-slate-300">
                                <div className="space-y-1 min-w-0">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-450 block">Valor Pago Agora (R$)</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
                                    value={baixaAmount}
                                    onChange={(e) => setBaixaAmount(e.target.value)}
                                  />
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-450 block">Forma de Pagamento</label>
                                  <select
                                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs font-medium text-slate-100 focus:outline-none"
                                    value={baixaMethod}
                                    onChange={(e: any) => setBaixaMethod(e.target.value)}
                                  >
                                    <option value="pix">Pix</option>
                                    <option value="dinheiro">Dinheiro</option>
                                    <option value="cartão">Cartão</option>
                                  </select>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 bg-slate-900/50 p-2 rounded-lg border border-slate-850/60">
                                <input
                                  type="checkbox"
                                  id={`deliver-checkbox-${sale.id}`}
                                  className="rounded border-slate-850 bg-slate-900 text-cyan-500 focus:ring-0 cursor-pointer"
                                  checked={baixaDeliverToday}
                                  onChange={(e) => setBaixaDeliverToday(e.target.checked)}
                                />
                                <label htmlFor={`deliver-checkbox-${sale.id}`} className="text-[11px] text-slate-300 font-medium select-none cursor-pointer">
                                  Confirmar entrega / retirada completa dos materiais hoje
                                </label>
                              </div>

                              <div className="flex gap-2 justify-end">
                                <button
                                  onClick={() => handleExecuteBaixa(sale)}
                                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black uppercase text-[10px] tracking-wider rounded-lg transition cursor-pointer"
                                >
                                  Confirmar Baixa
                                </button>
                                <button
                                  onClick={() => setBaixaSaleId(null)}
                                  className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-400 hover:text-white font-bold uppercase text-[10px] rounded-lg transition cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Reschedule Delivery Inline Form Panel */}
                          {rescheduleSaleId === sale.id && (
                            <div className="mt-3 bg-slate-950 border border-slate-850/80 rounded-xl p-4.5 space-y-4 animate-fade-in font-sans">
                              <div className="flex items-center justify-between">
                                <h4 className="text-xs font-black uppercase tracking-wider text-brand-cyan flex items-center gap-1.5">
                                  <Calendar className="h-4 w-4" />
                                  <span>Agendar ou Reagendar Entrega de Material</span>
                                </h4>
                                <button 
                                  onClick={() => setRescheduleSaleId(null)}
                                  className="p-1 hover:bg-slate-850 rounded-lg text-slate-550 hover:text-white transition"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-3.5 text-xs text-left text-slate-300">
                                <div className="space-y-1 min-w-0">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-450 block">Nova Data Prevista de Entrega</label>
                                  <input
                                    type="date"
                                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
                                    value={newDeliveryDate}
                                    onChange={(e) => setNewDeliveryDate(e.target.value)}
                                  />
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-450 block">Anotação / Observação de Entrega</label>
                                  <input
                                    type="text"
                                    placeholder="Ex: Entregar à tarde, alterado a pedido..."
                                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                                    value={newDeliveryReason}
                                    onChange={(e) => setNewDeliveryReason(e.target.value)}
                                  />
                                </div>
                              </div>

                              <div className="flex gap-2 justify-end">
                                <button
                                  onClick={() => handleSaveReschedule(sale)}
                                  className="px-3.5 py-2 bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-black uppercase text-[10px] tracking-wider rounded-lg transition cursor-pointer"
                                >
                                  Salvar Agenda
                                </button>
                                <button
                                  onClick={() => setRescheduleSaleId(null)}
                                  className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-400 hover:text-white font-bold uppercase text-[10px] rounded-lg transition cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-950/60 border-t border-slate-800 flex justify-end">
              <button 
                onClick={() => setSelectedCliente(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer"
              >
                Fechar Painel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
