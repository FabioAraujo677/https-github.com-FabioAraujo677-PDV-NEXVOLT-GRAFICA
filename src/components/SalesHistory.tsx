import {
  drawModernReceiptHeader,
  drawModernCustomerBlock,
  drawModernReceiptFooter,
  drawSingleCopyBudgetPdf,
  formatPaymentMethodPdfLabel,
  savePdfDocument,
} from "../utils/receiptPdfHelper";
import { emitGlobalToast } from "../utils/globalFeedback";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import {
  Search,
  Calendar,
  Phone,
  Paperclip,
  Trash2,
  Edit2,
  FileDown,
  Download,
  Upload,
  User as UserIcon,
  ExternalLink,
  Eye,
  DollarSign,
  TrendingUp,
  X,
  Check,
  Coins,
  AlertCircle,
  AlertTriangle,
  FileText,
  CheckCircle2,
  Clock,
  Sparkles,
  ShieldCheck,
  ArrowRight,
  ListFilter,
  Layers,
  FileCheck,
  Users,
  PackageCheck,
  Package,
  CheckCheck,
  Truck
} from "lucide-react";
import React, { useState, useMemo } from "react";
import { BusinessSegment, Sale, CompanyProfile, getSaleOrderDate, getSaleOperationCost, getSaleBaseOperationCost, getSaleTotalCost, doesSaleMatchPeriod, isQuickSaleClient, isPendingRetiradaOrBaixa, isCelularOsSale, inferSaleSegment, resolveCompanyModules, User } from "../types";
import { jsPDF } from "jspdf";
import { motion, AnimatePresence } from "motion/react";
import { parseClientImages, parsePriceInput } from "../superdb";
import { generateCelularOsPdf } from "../utils/celularOsPdfHelper";

interface SalesHistoryProps {
  sales: Sale[];
  budgets?: Sale[];
  onDeleteSale?: (id: string) => void | Promise<boolean | void>;
  onDeleteBudget?: (id: string) => void;
  onEditSale?: (sale: Sale) => void;
  onEditBudget?: (budget: Sale) => void;
  onExecuteBudget?: (budget: Sale) => void;
  onImportBackup?: (importedSales: Sale[]) => void;
  company: CompanyProfile;
  onSaveSale?: (sale: Sale) => void;
  statusFilter?: "all" | "pending" | "paid";
  setStatusFilter?: (status: "all" | "pending" | "paid") => void;
  dateFilter?: "today" | "yesterday" | "week" | "month" | "all" | "custom";
  setDateFilter?: (date: "today" | "yesterday" | "week" | "month" | "all" | "custom") => void;
  customDate?: string;
  setCustomDate?: (date: string) => void;
  customStartDate?: string;
  customEndDate?: string;
  setCustomStartDate?: (date: string) => void;
  setCustomEndDate?: (date: string) => void;
  onDateRangeChange?: (start: string, end: string) => void;
  initialView?: "sales" | "budgets";
  currentUser?: User | null;
  isAttendant?: boolean;
  adminUnlocked?: boolean;
  onRequestAdminUnlock?: (callback: () => void, message?: string) => void;
  selectedSegmentFilter?: "all" | BusinessSegment;
  onSelectedSegmentChange?: (segment: "all" | BusinessSegment) => void;
}

export function SalesHistory({
  sales,
  budgets = [],
  onDeleteSale,
  onDeleteBudget,
  onEditSale,
  onEditBudget,
  onExecuteBudget,
  onImportBackup,
  company,
  onSaveSale,
  statusFilter,
  setStatusFilter,
  dateFilter,
  setDateFilter,
  customDate,
  setCustomDate,
  customStartDate,
  customEndDate,
  setCustomStartDate,
  setCustomEndDate,
  onDateRangeChange,
  initialView = "sales",
  currentUser,
  isAttendant = false,
  adminUnlocked = false,
  onRequestAdminUnlock,
  selectedSegmentFilter,
  onSelectedSegmentChange
}: SalesHistoryProps) {
  // Local reactive state synchronized with props for instantaneous optimistic UI updates
  const [localSales, setLocalSales] = useState<Sale[]>(Array.isArray(sales) ? sales : []);
  const [localBudgets, setLocalBudgets] = useState<Sale[]>(Array.isArray(budgets) ? budgets : []);

  const [isDeletingSale, setIsDeletingSale] = useState(false);

  React.useEffect(() => {
    setLocalSales(Array.isArray(sales) ? sales : []);
  }, [sales]);

  React.useEffect(() => {
    if (budgets) {
      setLocalBudgets(Array.isArray(budgets) ? budgets : []);
    }
  }, [budgets]);

  // Synchronous optimistic updater to ensure badges flip state without page reload
  const updateSaleLocally = (updated: Sale) => {
    setLocalSales((prev) => (Array.isArray(prev) ? prev : []).map((s) => (s.id === updated.id ? updated : s)));
    if (onSaveSale) {
      onSaveSale(updated);
    }
  };

  const handleQuickConfirmDelivery = (sale: Sale, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const opRole: "atendente" | "administrador" = 
      (currentUser?.role === "atendente" || currentUser?.role === "seller" || isAttendant) 
        ? "atendente" 
        : "administrador";
    const opName = currentUser?.name || currentUser?.username || (isAttendant ? "Atendente" : "Administrador");

    const originalOrderDate = sale.orderDate || (sale.date ? getLocalDateFromISO(sale.date) : getLocalDateFromISO(new Date().toISOString()));

    const auditEntry = {
      action: "entrega_material" as const,
      timestamp: new Date().toISOString(),
      userId: currentUser?.id || "",
      userName: opName,
      userRole: opRole,
      details: `Material conferido e entregue ao cliente.`
    };

    const updatedSale: Sale = {
      ...sale,
      materialEntregue: true,
      deliveredBy: opName,
      deliveredAt: new Date().toISOString(),
      deliveredRole: opRole,
      deliveryDate: sale.deliveryDate || new Date().toISOString().substring(0, 10),
      orderDate: originalOrderDate,
      auditLog: [
        ...(sale.auditLog || []),
        auditEntry
      ]
    };

    updateSaleLocally(updatedSale);
  };

  const handleQuickToggleDelivery = (sale: Sale, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (sale.materialEntregue) {
      const updatedSale: Sale = {
        ...sale,
        materialEntregue: false,
        deliveredBy: undefined,
        deliveredAt: undefined,
        deliveredRole: undefined
      };
      updateSaleLocally(updatedSale);
    } else {
      handleQuickConfirmDelivery(sale, e);
    }
  };

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 350);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState<"sales" | "budgets">(initialView);
  const [selectedAttendant, setSelectedAttendant] = useState<string>("all");
  const companyModules = useMemo(
    () => resolveCompanyModules(company),
    [
      company?.enableGrafica,
      company?.enable_grafica,
      company?.enablePapelaria,
      company?.enable_papelaria,
      company?.enableCelular,
      company?.enable_celular,
    ]
  );

  const activeSegments = useMemo<BusinessSegment[]>(() => {
    const list: BusinessSegment[] = [];
    if (companyModules.grafica) list.push("Gráfica");
    if (companyModules.papelaria) list.push("Papelaria");
    if (companyModules.celular) list.push("Celular");
    return list;
  }, [companyModules.grafica, companyModules.papelaria, companyModules.celular]);

  const [rawSelectedSegment, setRawSelectedSegment] = useState<"all" | BusinessSegment>(() =>
    selectedSegmentFilter ?? (activeSegments.length === 1 ? activeSegments[0] : "all")
  );

  React.useEffect(() => {
    if (selectedSegmentFilter !== undefined && selectedSegmentFilter !== rawSelectedSegment) {
      setRawSelectedSegment(selectedSegmentFilter);
    }
  }, [selectedSegmentFilter]);

  const setSelectedSegment = (seg: "all" | BusinessSegment) => {
    setRawSelectedSegment(seg);
    if (onSelectedSegmentChange) {
      onSelectedSegmentChange(activeSegments.length <= 1 ? "all" : seg);
    }
  };

  React.useEffect(() => {
    if (activeSegments.length === 1) {
      if (rawSelectedSegment !== activeSegments[0]) {
        setRawSelectedSegment(activeSegments[0]);
      }
      if (onSelectedSegmentChange) {
        onSelectedSegmentChange("all");
      }
    } else if (rawSelectedSegment !== "all" && !activeSegments.includes(rawSelectedSegment)) {
      setRawSelectedSegment("all");
      if (onSelectedSegmentChange) {
        onSelectedSegmentChange("all");
      }
    }
  }, [activeSegments, rawSelectedSegment]);

  const selectedSegment: "all" | BusinessSegment =
    activeSegments.length === 1
      ? activeSegments[0]
      : rawSelectedSegment === "all" || activeSegments.includes(rawSelectedSegment)
        ? rawSelectedSegment
        : "all";

  const matchesSegmentFilter = (item: Sale): boolean => {
    if (selectedSegment === "all") return true;
    const seg = isCelularOsSale(item) ? "Celular" : inferSaleSegment(item);
    return seg === selectedSegment;
  };

  const canDeleteAsAttendant = Boolean(
    Array.isArray(currentUser?.permissions) && currentUser.permissions.includes("excluir_registros")
  );

  const handleRequestEdit = (sale: Sale) => {
    if (isAttendant && !adminUnlocked) {
      if (onRequestAdminUnlock) {
        onRequestAdminUnlock(() => {
          if (onEditSale) onEditSale(sale);
        }, "Edição de vendas registradas exige autorização do Administrador.");
      } else {
        emitGlobalToast("Apenas o Administrador pode editar vendas finalizadas.", "warning");
      }
      return;
    }
    if (onEditSale) onEditSale(sale);
  };

  const handleRequestDelete = (sale: Sale) => {
    if (isAttendant && !adminUnlocked && !canDeleteAsAttendant) {
      if (onRequestAdminUnlock) {
        onRequestAdminUnlock(() => {
          setSaleToDelete(sale);
        }, "Exclusão de vendas no histórico é estritamente restrita ao Administrador para prevenir desvios.");
      } else {
        emitGlobalToast("Apenas o Administrador pode excluir vendas do histórico.", "warning");
      }
      return;
    }
    setSaleToDelete(sale);
  };

  const handleRequestEditBudget = (budget: Sale) => {
    if (isAttendant && !adminUnlocked) {
      if (onRequestAdminUnlock) {
        onRequestAdminUnlock(() => {
          if (onEditBudget) onEditBudget(budget);
        }, "Edição de orçamentos exige autorização do Administrador.");
      } else {
        emitGlobalToast("Apenas o Administrador pode editar orçamentos.", "warning");
      }
      return;
    }
    if (onEditBudget) onEditBudget(budget);
  };

  const handleRequestDeleteBudget = (budget: Sale) => {
    if (isAttendant && !adminUnlocked && !canDeleteAsAttendant) {
      if (onRequestAdminUnlock) {
        onRequestAdminUnlock(() => {
          setBudgetToDelete(budget);
        }, "Exclusão de orçamentos é restrita ao Administrador.");
      } else {
        emitGlobalToast("Apenas o Administrador pode excluir orçamentos.", "warning");
      }
      return;
    }
    setBudgetToDelete(budget);
  };

  // Sync initialView if changed externally
  React.useEffect(() => {
    if (initialView) {
      setCurrentView(initialView);
    }
  }, [initialView]);
  
  // State variables for quick pay/delivery modal
  const [quickPaySale, setQuickPaySale] = useState<Sale | null>(null);
  const [payAmount, setPayAmount] = useState<string>("");
  const [payMethod, setPayMethod] = useState<'dinheiro' | 'débito' | 'crédito' | 'cartão' | 'pix'>('dinheiro');
  const [updateDateToToday, setUpdateDateToToday] = useState<boolean>(true);
  const [paySuccessMsg, setPaySuccessMsg] = useState<string | null>(null);
  const [quickPayExtraCostInput, setQuickPayExtraCostInput] = useState<string>("");
  const [quickPayAdditionalCostInput, setQuickPayAdditionalCostInput] = useState<string>("");
  const [quickPayExtraReason, setQuickPayExtraReason] = useState<string>("");

  // For custom visual confirms (bypassing native iframe blocked confirms)
  const [saleToDelete, setSaleToDelete] = useState<Sale | null>(null);
  const [budgetToDelete, setBudgetToDelete] = useState<Sale | null>(null);
  const [budgetToExecute, setBudgetToExecute] = useState<Sale | null>(null);
  const [executeSaleDateOption, setExecuteSaleDateOption] = useState<"today" | "original">("today");
  const [executeDownPaymentInput, setExecuteDownPaymentInput] = useState<string>("");
  const [executePaymentMethod, setExecutePaymentMethod] = useState<'dinheiro' | 'débito' | 'crédito' | 'pix'>('dinheiro');
  const [overpaidWarningInfo, setOverpaidWarningInfo] = useState<{
    amountPaidNow: number;
    quickPaySale: Sale;
    callback: () => void;
  } | null>(null);

  const handleOpenQuickPay = (sale: Sale) => {
    setQuickPaySale(sale);
    setPayAmount(Math.max(0, Number(sale.balanceDue) || 0).toFixed(2));
    setPayMethod(sale.paymentMethod || 'dinheiro');
    setUpdateDateToToday(true);
    setPaySuccessMsg(null);
    const existingExtra = Math.max(0, Number(sale.extraCost) || 0);
    setQuickPayExtraCostInput(existingExtra > 0 ? existingExtra.toFixed(2) : "");
    setQuickPayAdditionalCostInput("");
    setQuickPayExtraReason(sale.extraCostReason || "");
  };
  
  const getLocalDateFromISO = (isoStr: string): string => {
    if (!isoStr) return "";
    const clean = isoStr.replace(/['"]/g, "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      return clean;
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

  const isDateInCurrentWeek = (dateStr: string): boolean => {
    if (!dateStr) return false;
    const normalized = dateStr.substring(0, 10);
    
    const today = new Date();
    const dayOfWeek = today.getDay(); // 0 is Sunday, 1 is Monday, ..., 6 is Saturday
    
    // We want Monday (Segunda-feira) as start of current week.
    const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    
    const monday = new Date(today);
    monday.setDate(today.getDate() - daysSinceMonday);
    
    // Sunday of current week is Monday + 6 days
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    
    const formatDateStr = (d: Date) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    
    const mondayStr = formatDateStr(monday);
    const sundayStr = formatDateStr(sunday);
    
    return normalized >= mondayStr && normalized <= sundayStr;
  };

  const isDateInCurrentMonth = (dateStr: string): boolean => {
    if (!dateStr) return false;
    const normalized = dateStr.substring(0, 10);
    const today = new Date();
    const currentMonthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    return normalized.startsWith(currentMonthPrefix);
  };

  const [localStatusFilter, setLocalStatusFilter] = useState<"all" | "pending" | "paid">("all");
  const activeStatusFilter = statusFilter !== undefined ? statusFilter : localStatusFilter;
  const activeSetStatusFilter = setStatusFilter !== undefined ? setStatusFilter : setLocalStatusFilter;

  const [localDateFilter, setLocalDateFilter] = useState<"today" | "yesterday" | "week" | "month" | "all" | "custom">("today");
  const activeDateFilter = dateFilter !== undefined ? dateFilter : localDateFilter;
  const activeSetDateFilter = setDateFilter !== undefined ? setDateFilter : setLocalDateFilter;

  const [localSelectedDate, setLocalSelectedDate] = useState<string>(() => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  const activeSelectedDate = customDate !== undefined ? customDate : localSelectedDate;
  const activeSetSelectedDate = setCustomDate !== undefined ? setCustomDate : setLocalSelectedDate;

  const [localStartDate, setLocalStartDate] = useState<string>(() => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  });
  const [localEndDate, setLocalEndDate] = useState<string>(() => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  const activeStartDate = customStartDate !== undefined ? customStartDate : localStartDate;
  const activeEndDate = customEndDate !== undefined ? customEndDate : localEndDate;
  const activeSetStartDate = setCustomStartDate !== undefined ? setCustomStartDate : setLocalStartDate;
  const activeSetEndDate = setCustomEndDate !== undefined ? setCustomEndDate : setLocalEndDate;

  const [visibleSalesCount, setVisibleSalesCount] = useState(30);
  const [visibleBudgetsCount, setVisibleBudgetsCount] = useState(30);
  React.useEffect(() => {
    setVisibleSalesCount(30);
    setVisibleBudgetsCount(30);
  }, [debouncedSearchTerm, selectedSegment, activeStatusFilter, activeDateFilter, activeStartDate, activeEndDate, selectedAttendant, currentView]);

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(val);
  };

  const formatDate = (isoStr: string) => {
    try {
      return new Date(isoStr).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
    } catch (e) {
      return "Data Inválida";
    }
  };

  const getCreatedDateLocal = (item: Sale) => {
    return getLocalDateFromISO(item.date || item.orderDate || "");
  };

  const shiftYmdLocal = (ymd: string, deltaDays: number): string => {
    const [y, m, d] = ymd.split("-").map(Number);
    if (!y || !m || !d) return ymd;
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  };

  const doesItemMatchPeriodFilter = (
    item: Sale,
    period: "today" | "yesterday" | "week" | "month" | "all" | "custom",
    todayStr: string
  ): boolean => {
    if (period === "all") return true;
    const yesterdayStr = shiftYmdLocal(todayStr, -1);
    const weekStartStr = shiftYmdLocal(todayStr, -6);

    const isDateStrInPeriod = (dateStr: string): boolean => {
      if (!dateStr) return false;
      const cleanDate = getLocalDateFromISO(dateStr);
      if (!cleanDate) return false;

      if (period === "today") return cleanDate === todayStr;
      if (period === "yesterday") return cleanDate === yesterdayStr;
      if (period === "week") return cleanDate >= weekStartStr && cleanDate <= todayStr;
      if (period === "month") return isDateInCurrentMonth(cleanDate);
      if (period === "custom") {
        if (activeStartDate && activeEndDate) {
          const lo = activeStartDate <= activeEndDate ? activeStartDate : activeEndDate;
          const hi = activeStartDate <= activeEndDate ? activeEndDate : activeStartDate;
          return cleanDate >= lo && cleanDate <= hi;
        }
        if (activeStartDate) return cleanDate >= activeStartDate;
        if (activeEndDate) return cleanDate <= activeEndDate;
        return cleanDate === activeSelectedDate;
      }
      return true;
    };

    if (currentView === "sales" && !item.isBudget) {
      return doesSaleMatchPeriod(item, isDateStrInPeriod);
    }

    const createdDate = getCreatedDateLocal(item);
    return isDateStrInPeriod(createdDate);
  };

  // Calculate statistics per attendant for active view and current filters
  const attendantsStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number; role?: string }>();
    const rawItems = currentView === "sales" ? localSales : localBudgets;
    const items = Array.isArray(rawItems) ? rawItems : [];

    const localDate = new Date();
    const todayStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;

    const baseItems = items.filter((item) => {
      const cname = String(item?.clientName || "").trim().toUpperCase();
      const sid = String(item?.id || "").trim().toLowerCase();
      if (cname === "CASH_REGISTER_SYNCED_STATE" || cname.startsWith("CASH_REGISTER") || sid.startsWith("cash_register_state")) {
        return false;
      }
      if (!matchesSegmentFilter(item)) return false;

      const matchesSearch = 
        (item.clientName || "").toLowerCase().includes(debouncedSearchTerm.toLowerCase()) ||
        (item.clientPhone || "").replace(/\D/g, "").includes(debouncedSearchTerm.replace(/\D/g, ""));
      if (!matchesSearch) return false;

      if (currentView === "sales") {
        if (activeStatusFilter === "pending") {
          if (!isPendingRetiradaOrBaixa(item)) return false;
        } else if (activeStatusFilter === "paid") {
          if ((item.balanceDue || 0) > 0.001) return false;
        }
      }

      if (activeStatusFilter === "pending" && currentView === "sales") {
        return true;
      }

      return doesItemMatchPeriodFilter(item, activeDateFilter, todayStr);
    });

    baseItems.forEach((item) => {
      const seller = item.sellerName || "Venda Balcão / Geral";
      const existing = map.get(seller) || {
        name: seller,
        count: 0,
        total: 0,
        role: item.sellerRole || (seller.toLowerCase().includes("admin") ? "administrador" : "atendente")
      };
      existing.count += 1;
      existing.total += (item.totalValue || 0);
      map.set(seller, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [localSales, localBudgets, currentView, debouncedSearchTerm, selectedSegment, activeStatusFilter, activeDateFilter, activeStartDate, activeEndDate, activeSelectedDate]);

  const totalAttendantsItemsCount = useMemo(() => {
    return (Array.isArray(attendantsStats) ? attendantsStats : []).reduce((acc, curr) => acc + curr.count, 0);
  }, [attendantsStats]);

  const totalAttendantsItemsSum = useMemo(() => {
    return (Array.isArray(attendantsStats) ? attendantsStats : []).reduce((acc, curr) => acc + curr.total, 0);
  }, [attendantsStats]);

  const filteredSales = (Array.isArray(localSales) ? localSales : []).filter((sale) => {
    const cname = String(sale?.clientName || "").trim().toUpperCase();
    const sid = String(sale?.id || "").trim().toLowerCase();
    if (cname === "CASH_REGISTER_SYNCED_STATE" || cname.startsWith("CASH_REGISTER") || sid.startsWith("cash_register_state")) {
      return false;
    }

    // 1. Segment & Text Search filtering
    if (!matchesSegmentFilter(sale)) return false;

    const matchesSearch = 
      (sale.clientName || "").toLowerCase().includes(debouncedSearchTerm.toLowerCase()) ||
      (sale.clientPhone || "").replace(/\D/g, "").includes(debouncedSearchTerm.replace(/\D/g, ""));
    
    if (!matchesSearch) return false;

    // 2. Attendant filtering
    if (selectedAttendant !== "all") {
      const seller = sale.sellerName || "Venda Balcão / Geral";
      if (seller !== selectedAttendant) return false;
    }

    // 2. Status filtering (separating paid/baixas and pending)
    if (activeStatusFilter === "pending") {
      if (!isPendingRetiradaOrBaixa(sale)) return false;
    } else if (activeStatusFilter === "paid") {
      if ((sale.balanceDue || 0) > 0.001) return false;
    }

    // 3. Temporal/Date filtering
    // Bypass date filtering for pending sales (withdrawal) so we show ALL items that need to be withdrawn regardless of date
    if (activeStatusFilter === "pending") {
      return true;
    }

    if (activeDateFilter === "all") {
      return true;
    }

    const localDate = new Date();
    const todayStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
    const yesterdayStr = shiftYmdLocal(todayStr, -1);
    const weekStartStr = shiftYmdLocal(todayStr, -6);

    const isDateStrInPeriod = (dateStr: string): boolean => {
      if (!dateStr) return false;
      const cleanDate = getLocalDateFromISO(dateStr);
      if (!cleanDate) return false;
      if (activeDateFilter === "today") return cleanDate === todayStr;
      if (activeDateFilter === "yesterday") return cleanDate === yesterdayStr;
      if (activeDateFilter === "week") return cleanDate >= weekStartStr && cleanDate <= todayStr;
      if (activeDateFilter === "month") return isDateInCurrentMonth(cleanDate);
      if (activeDateFilter === "custom") {
        if (activeStartDate && activeEndDate) {
          const lo = activeStartDate <= activeEndDate ? activeStartDate : activeEndDate;
          const hi = activeStartDate <= activeEndDate ? activeEndDate : activeStartDate;
          return cleanDate >= lo && cleanDate <= hi;
        }
        if (activeStartDate) return cleanDate >= activeStartDate;
        if (activeEndDate) return cleanDate <= activeEndDate;
        return cleanDate === activeSelectedDate;
      }
      return true;
    };

    return doesSaleMatchPeriod(sale, isDateStrInPeriod);
  }).sort((a, b) => {
    const timeA = new Date((a as any).created_at || a.date || 0).getTime() || 0;
    const timeB = new Date((b as any).created_at || b.date || 0).getTime() || 0;
    return timeB - timeA;
  });

  const salesTableTotals = (() => {
    let totalItems = 0;
    let totalCost = 0;
    let totalValue = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let totalRealProfit = 0;
    let totalPredictedProfit = 0;

    for (const sale of filteredSales) {
      const itemsCount = Array.isArray(sale.items) ? sale.items.length : 0;
      const saleCost = getSaleTotalCost(sale);
      const saleValue = Number(sale.totalValue) || 0;
      const paid = Array.isArray(sale.payments) && sale.payments.length > 0
        ? sale.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
        : (Number(sale.downPayment) || 0);
      const pending = Math.max(0, Number(sale.balanceDue) || 0);

      totalItems += itemsCount;
      totalCost += saleCost;
      totalValue += saleValue;
      totalPaid += paid;
      totalPending += pending;
      totalRealProfit += paid - saleCost;
      totalPredictedProfit += saleValue - saleCost;
    }

    return {
      count: filteredSales.length,
      totalItems,
      totalCost: Number(totalCost.toFixed(2)),
      totalValue: Number(totalValue.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      totalPending: Number(totalPending.toFixed(2)),
      totalRealProfit: Number(totalRealProfit.toFixed(2)),
      totalPredictedProfit: Number(totalPredictedProfit.toFixed(2)),
    };
  })();

  const filteredBudgets = (Array.isArray(localBudgets) ? localBudgets : []).filter((budget) => {
    const cname = String(budget?.clientName || "").trim().toUpperCase();
    const sid = String(budget?.id || "").trim().toLowerCase();
    if (cname === "CASH_REGISTER_SYNCED_STATE" || cname.startsWith("CASH_REGISTER") || sid.startsWith("cash_register_state")) {
      return false;
    }

    // 1. Segment & Text Search filtering
    if (!matchesSegmentFilter(budget)) return false;

    const matchesSearch = 
      (budget.clientName || "").toLowerCase().includes(debouncedSearchTerm.toLowerCase()) ||
      (budget.clientPhone || "").replace(/\D/g, "").includes(debouncedSearchTerm.replace(/\D/g, ""));
    
    if (!matchesSearch) return false;

    // 2. Attendant filtering
    if (selectedAttendant !== "all") {
      const seller = budget.sellerName || "Venda Balcão / Geral";
      if (seller !== selectedAttendant) return false;
    }

    // 3. Temporal/Date filtering
    const targetLocalDate = getCreatedDateLocal(budget);
    const rawDateToCheck = budget.orderDate || budget.date;

    if (activeDateFilter === "today") {
      const localDate = new Date();
      const year = localDate.getFullYear();
      const month = String(localDate.getMonth() + 1).padStart(2, '0');
      const day = String(localDate.getDate()).padStart(2, '0');
      const todayStr = `${year}-${month}-${day}`;
      return targetLocalDate === todayStr;
    }

    if (activeDateFilter === "yesterday") {
      const localDate = new Date();
      const year = localDate.getFullYear();
      const month = String(localDate.getMonth() + 1).padStart(2, '0');
      const day = String(localDate.getDate()).padStart(2, '0');
      const todayStr = `${year}-${month}-${day}`;
      return targetLocalDate === shiftYmdLocal(todayStr, -1);
    }

    if (activeDateFilter === "week") {
      const localDate = new Date();
      const year = localDate.getFullYear();
      const month = String(localDate.getMonth() + 1).padStart(2, '0');
      const day = String(localDate.getDate()).padStart(2, '0');
      const todayStr = `${year}-${month}-${day}`;
      const weekStartStr = shiftYmdLocal(todayStr, -6);
      return targetLocalDate >= weekStartStr && targetLocalDate <= todayStr;
    }

    if (activeDateFilter === "month") {
      return isDateInCurrentMonth(targetLocalDate);
    }
    
    if (activeDateFilter === "custom") {
      if (!rawDateToCheck) return false;
      if (activeStartDate && activeEndDate) {
        const lo = activeStartDate <= activeEndDate ? activeStartDate : activeEndDate;
        const hi = activeStartDate <= activeEndDate ? activeEndDate : activeStartDate;
        return targetLocalDate >= lo && targetLocalDate <= hi;
      }
      if (activeStartDate) return targetLocalDate >= activeStartDate;
      if (activeEndDate) return targetLocalDate <= activeEndDate;
      return targetLocalDate === activeSelectedDate;
    }

    return true; // "all"
  }).sort((a, b) => {
    const timeA = new Date((a as any).created_at || a.date || a.orderDate || 0).getTime() || 0;
    const timeB = new Date((b as any).created_at || b.date || b.orderDate || 0).getTime() || 0;
    return timeB - timeA;
  });

  // KPI Calculations for Budgets
  const budgetKPIs = React.useMemo(() => {
    const totalCount = filteredBudgets.length;
    const totalEstimatedValue = filteredBudgets.reduce((acc, b) => acc + (b.totalValue || 0), 0);
    const totalDownPayment = filteredBudgets.reduce((acc, b) => acc + (b.downPayment || 0), 0);
    const totalBalanceToBill = Math.max(0, totalEstimatedValue - totalDownPayment);

    return {
      totalCount,
      totalEstimatedValue,
      totalDownPayment,
      totalBalanceToBill
    };
  }, [filteredBudgets]);

  // Quick PDF generator helper for previous items
  const handleDownloadPDF = async (sale: Sale) => {
    try {
      if (isCelularOsSale(sale)) {
        await generateCelularOsPdf(sale, company, sales);
        return;
      }

      const safeClientName = String(sale?.clientName || "Cliente").trim() || "Cliente";
      const safeDocId = String(sale?.id || "00001").trim() || "00001";
      const safeTotalValue = Number.isFinite(Number(sale?.totalValue)) ? Number(sale.totalValue) : 0;
      const safeDownPayment = Number.isFinite(Number(sale?.downPayment)) ? Number(sale.downPayment) : 0;
      const safeBalanceDue = Number.isFinite(Number(sale?.balanceDue)) ? Number(sale.balanceDue) : Math.max(0, safeTotalValue - safeDownPayment);
      const safeDiscount = Number.isFinite(Number(sale?.discount)) ? Number(sale.discount) : 0;
      const safeMotoboyCost = Number.isFinite(Number(sale?.motoboyCost)) ? Number(sale.motoboyCost) : 0;

      const preloadImageWithTimeout = async (url?: string | null): Promise<string> => {
        if (!url || typeof url !== "string") return "";
        if (url.startsWith("data:image/")) return url;
        return new Promise<string>((resolve) => {
          let settled = false;
          const finish = (val: string) => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              resolve(val);
            }
          };
          const timer = window.setTimeout(() => finish(""), 2500);
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            try {
              const canvas = document.createElement("canvas");
              canvas.width = img.naturalWidth || img.width || 1;
              canvas.height = img.naturalHeight || img.height || 1;
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.drawImage(img, 0, 0);
                finish(canvas.toDataURL("image/png"));
              } else {
                finish("");
              }
            } catch {
              finish("");
            }
          };
          img.onerror = () => {
            fetch(url)
              .then((res) => (res.ok ? res.blob() : null))
              .then((blob) => {
                if (!blob) {
                  finish("");
                  return;
                }
                const reader = new FileReader();
                reader.onloadend = () => finish(typeof reader.result === "string" ? reader.result : "");
                reader.onerror = () => finish("");
                reader.readAsDataURL(blob);
              })
              .catch(() => finish(""));
          };
          img.src = url;
        });
      };

      // Preload company logo & client images safely with timeout so PDF never hangs
      const companyLogoBase64 = await preloadImageWithTimeout(company?.logo);
      const parsedImages = parseClientImages(sale.clientImage);
      const imageList = Array.isArray(parsedImages) ? parsedImages : [];
      const preloadedBase64s = (
        await Promise.all(imageList.slice(0, 2).map((url) => preloadImageWithTimeout(url)))
      ).filter(Boolean);

      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });
      const formattedDate = formatDate(sale.date || new Date().toISOString());

      const formatCurrency = (val: unknown) => {
        const num = Number(val);
        const safeNum = Number.isFinite(num) ? num : 0;
        return `R$ ${safeNum.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      };

      const formattedDocId = (() => {
        const rawId = safeDocId;
        const digits = rawId.replace(/\D/g, "");
        if (digits) {
          return digits.padStart(5, "0");
        }
        return String(rawId).padStart(5, "0");
      })();

      const safeSaleItems =
        Array.isArray(sale.items) && sale.items.length > 0
          ? sale.items.map((it: any, idx: number) => {
              const qty = Math.max(1, Number(it?.quantity) || 1);
              const tot = Number.isFinite(Number(it?.totalValue)) ? Number(it.totalValue) : 0;
              const unit = Number.isFinite(Number(it?.unitValue))
                ? Number(it.unitValue)
                : qty > 0 && tot > 0
                  ? tot / qty
                  : tot;
              return {
                id: it?.id || `item_${idx}`,
                description: String(it?.description || "Sem descrição"),
                quantity: qty,
                unitValue: unit,
                totalValue: tot > 0 ? tot : qty * unit,
              };
            })
          : [
              {
                id: "def_1",
                description: sale.deliveryReason || "Serviço / Produto",
                quantity: 1,
                unitValue: safeTotalValue,
                totalValue: safeTotalValue,
              },
            ];
      const subtotal = safeSaleItems.reduce((acc, current) => acc + (Number(current?.totalValue) || 0), 0);

      const resolvedDeliveryAddress = (sale.deliveryAddress || "").trim();
      const isDelivery = Boolean(
        sale.useMotoboy || safeMotoboyCost > 0 || resolvedDeliveryAddress.length > 0
      );

      // Se for ORÇAMENTO: usa o novo layout em via única A4 vertical com validade de 10 dias (sem Sinal Pago/Resta)
      if (sale.isBudget) {
        drawSingleCopyBudgetPdf({
          doc,
          company,
          companyLogoBase64,
          formattedDate,
          formattedDocId,
          isDelivery,
          clientName: safeClientName,
          clientPhone: sale.clientPhone || "",
          deliveryAddress: resolvedDeliveryAddress,
          orderDate: sale.orderDate || (sale.date ? String(sale.date).split("T")[0] : undefined),
          items: safeSaleItems,
          subtotal,
          useMotoboy: Boolean(sale.useMotoboy),
          motoboyCost: safeMotoboyCost,
          finalTotalValue: safeTotalValue,
          discount: safeDiscount,
          paymentMethod: sale.paymentMethod || "orçamento",
          validityDays: 10,
          preloadedBase64s,
        });

        const budgetDocName = `Orcamento_${safeClientName.replace(/[^a-zA-Z0-9_-]+/g, "_")}_${formattedDocId}.pdf`;
        const ok = savePdfDocument(doc, budgetDocName);
        if (ok) {
          emitGlobalToast(`PDF do orçamento gerado e baixado: ${budgetDocName}`, "quote");
        } else {
          emitGlobalToast("Não foi possível baixar o PDF do orçamento. Tente novamente.", "error");
        }
        return;
      }

      // Helper to draw a single copy of the receipt at yOffset (layout RECIBO DE VENDA 100% preservado)
      const drawReceiptCopy = (yOffset: number, label: "VIA DO CLIENTE" | "VIA DA EMPRESA") => {
        const headerBottomY = drawModernReceiptHeader({
          doc,
          yOffset,
          company,
          companyLogoBase64,
          docTitle: "RECIBO DE VENDA",
          formattedDate,
          formattedDocId,
          viaLabel: label,
          isDelivery,
        });

        const customerBottomY = drawModernCustomerBlock({
          doc,
          startY: headerBottomY + 2.2,
          clientName: safeClientName,
          clientPhone: sale.clientPhone || "",
          isDelivery,
          deliveryAddress: resolvedDeliveryAddress,
          orderDate: sale.orderDate,
          deliveryDate: sale.deliveryDate,
        });

        const shiftY = Math.max(0, customerBottomY + 2.5 - (yOffset + 49));

        // Products & Services Table
        doc.setFillColor(15, 23, 42);
        doc.rect(10, yOffset + 49 + shiftY, 190, 6, "F");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text("DESCRIÇÃO DO ITEM / SERVIÇO", 13, yOffset + 53 + shiftY);
        doc.text("QTD", 115, yOffset + 53 + shiftY);
        doc.text("V. UNITÁRIO", 138, yOffset + 53 + shiftY);
        doc.text("V. TOTAL", 170, yOffset + 53 + shiftY);

        let itemY = yOffset + 55 + shiftY;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);

        const itemsToRender = safeSaleItems;
        const maxItemsH = 36;
        const rowH = Math.max(3.0, Math.min(5.0, maxItemsH / Math.max(1, itemsToRender.length)));
        const fontSize = Math.max(5.0, Math.min(7.5, 7.5 * (rowH / 5.0)));

        itemsToRender.forEach((item, idx) => {
          if (idx % 2 === 0) {
            doc.setFillColor(248, 250, 252);
            doc.rect(10, itemY, 190, rowH, "F");
          }
          doc.setTextColor(15, 23, 42);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(fontSize);
          const desc = item.description || "Sem descrição";
          const truncatedDesc = desc.length > 55 ? desc.substring(0, 52) + "..." : desc;
          doc.text(truncatedDesc, 13, itemY + rowH * 0.7);
          doc.text(String(item.quantity), 115, itemY + rowH * 0.7);
          doc.text(formatCurrency(item.unitValue), 138, itemY + rowH * 0.7);
          doc.text(formatCurrency(item.totalValue), 170, itemY + rowH * 0.7);
          itemY += rowH;
        });

        // Draw bottom table border
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.3);
        doc.line(10, itemY, 200, itemY);

        // Financial Calculation box & Image placement
        const calcY = itemY + 2.0;
        const calcBoxX = 120;

        let topBoxHeight = 4.5;
        if (sale.useMotoboy) topBoxHeight += 3.8;

        // Draw top neutral calculator box
        doc.setFillColor(248, 250, 252);
        doc.rect(calcBoxX, calcY, 80, topBoxHeight, "F");
        doc.setDrawColor(226, 232, 240);
        doc.rect(calcBoxX, calcY, 80, topBoxHeight, "D");

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);

        let calcRowY = calcY + 3.2;
        doc.text("Subtotal:", calcBoxX + 3, calcRowY);
        doc.text(formatCurrency(subtotal), calcBoxX + 77, calcRowY, { align: "right" });

        if (sale.useMotoboy) {
          calcRowY += 3.8;
          doc.text("Motoboy:", calcBoxX + 3, calcRowY);
          doc.text(formatCurrency(safeMotoboyCost), calcBoxX + 77, calcRowY, { align: "right" });
        }

        // Stacked Colored Boxes for main metrics
        let blockY = calcY + topBoxHeight + 1.2;
        const cardH = 5.3;
        const cardStep = 6.1;
        const cardTextOffset = 3.75;

        // 1. VALOR TOTAL (Green Highlight Frame)
        doc.setFillColor(240, 253, 244); // emerald-50 (light green)
        doc.rect(calcBoxX, blockY, 80, cardH, "F");
        doc.setDrawColor(34, 197, 94); // green-500
        doc.rect(calcBoxX, blockY, 80, cardH, "D");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.8);
        doc.setTextColor(21, 128, 61); // green-700
        doc.text("VALOR TOTAL:", calcBoxX + 3, blockY + cardTextOffset);
        doc.text(formatCurrency(safeTotalValue), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

        // 2. SINAL (Orange Highlight Frame)
        blockY += cardStep;
        doc.setFillColor(255, 247, 237); // orange-50 (light orange)
        doc.rect(calcBoxX, blockY, 80, cardH, "F");
        doc.setDrawColor(249, 115, 22); // orange-500
        doc.rect(calcBoxX, blockY, 80, cardH, "D");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.8);
        doc.setTextColor(194, 65, 12); // orange-700
        doc.text("Sinal Pago:", calcBoxX + 3, blockY + cardTextOffset);
        doc.text(formatCurrency(safeDownPayment), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

        // 3. RESTA (Blue Highlight Frame)
        blockY += cardStep;
        doc.setFillColor(239, 246, 255); // blue-50 (light blue)
        doc.rect(calcBoxX, blockY, 80, cardH, "F");
        doc.setDrawColor(59, 130, 246); // blue-500
        doc.rect(calcBoxX, blockY, 80, cardH, "D");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.8);
        doc.setTextColor(30, 58, 138); // blue-900 (deep navy)
        doc.text("Resta:", calcBoxX + 3, blockY + cardTextOffset);
        doc.text(formatCurrency(safeBalanceDue), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

        // 4. DESCONTO (Salmon Highlight Frame)
        blockY += cardStep;
        doc.setFillColor(254, 242, 242); // red-50 (light salmon/rose-50)
        doc.rect(calcBoxX, blockY, 80, cardH, "F");
        doc.setDrawColor(250, 128, 114); // salmon (#FA8072)
        doc.rect(calcBoxX, blockY, 80, cardH, "D");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.8);
        doc.setTextColor(153, 27, 27); // red-800
        doc.text("Desconto:", calcBoxX + 3, blockY + cardTextOffset);
        doc.text(formatCurrency(safeDiscount), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

        // 5. FORMA DE PAGAMENTO (Sky Highlight Frame)
        const chosenPaymentLabel = formatPaymentMethodPdfLabel(sale.paymentMethod, false);
        blockY += cardStep;
        doc.setFillColor(224, 242, 254); // sky-100
        doc.rect(calcBoxX, blockY, 80, cardH, "F");
        doc.setDrawColor(14, 165, 233); // sky-500
        doc.rect(calcBoxX, blockY, 80, cardH, "D");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.2);
        doc.setTextColor(3, 105, 161); // sky-700
        doc.text("FORMA DE PAGAMENTO:", calcBoxX + 3, blockY + cardTextOffset);
        doc.text(chosenPaymentLabel, calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

        if (preloadedBase64s.length > 0) {
          const imgWidth = 45;
          const imgHeight = 22;

          preloadedBase64s.slice(0, 2).forEach((base64Data, imgIndex) => {
            const shiftX = imgIndex * 48;
            const startX = 10 + shiftX;

            doc.setFillColor(248, 250, 252);
            doc.rect(startX, calcY, imgWidth, imgHeight, "F");
            doc.setDrawColor(226, 232, 240);
            doc.rect(startX, calcY, imgWidth, imgHeight, "D");

            try {
              let format = "JPEG";
              if (base64Data.includes("image/png")) format = "PNG";
              else if (base64Data.includes("image/webp")) format = "WEBP";
              doc.addImage(base64Data, format, startX + 1, calcY + 1, imgWidth - 2, imgHeight - 2, undefined, "FAST");
            } catch {
              doc.setTextColor(220, 38, 38);
              doc.setFont("helvetica", "bold");
              doc.setFontSize(6);
              doc.text("Erro imagem.", startX + 2, calcY + 12);
            }
          });

          doc.setFont("helvetica", "bold");
          doc.setFontSize(6.5);
          doc.setTextColor(15, 23, 42);
          doc.text("COMPROVAÇÃO VISUAL DO SERVIÇO", 10, calcY + imgHeight + 3.5);
        }

        // Bottom-left welcoming footer beside untouched financial values box
        drawModernReceiptFooter({
          doc,
          startY:
            preloadedBase64s.length > 0
              ? Math.min(calcY + 26.2, yOffset + 118.2)
              : calcY + 2.2,
          companyPhone: company?.phone,
          viaLabel: label,
          compact: preloadedBase64s.length > 0,
        });
      };

      // Draw Top Half - VIA DO CLIENTE
      drawReceiptCopy(5, "VIA DO CLIENTE");

      // Dash Line Divider exactly in the middle!
      doc.setDrawColor(148, 163, 184); // slate-400
      doc.setLineWidth(0.5);
      for (let i = 0; i < 210; i += 4) {
        doc.line(i, 148.5, i + 2, 148.5);
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text("✂ Corte aqui", 105, 149.5, { align: "center" });

      // Draw Bottom Half - VIA DA GRÁFICA / PRODUÇÃO
      drawReceiptCopy(153.5, "VIA DA GRÁFICA / PRODUÇÃO");

      // Save PDF file reliably
      const docName = `Recibo_${safeClientName.replace(/[^a-zA-Z0-9_-]+/g, "_")}_${formattedDocId}.pdf`;
      const ok = savePdfDocument(doc, docName);
      if (ok) {
        emitGlobalToast(`PDF gerado e baixado: ${docName}`, "quote");
      } else {
        emitGlobalToast("Não foi possível baixar o PDF do recibo. Tente novamente.", "error");
      }
    } catch (err: any) {
      console.error("Erro ao gerar PDF da venda:", err);
      emitGlobalToast(`Erro ao gerar PDF: ${err?.message || "falha inesperada"}`, "error");
    }
  };

  const handleShareWhatsApp = (sale: Sale) => {
    const phoneDigits = sale.clientPhone.replace(/\D/g, "");
    if (!phoneDigits) {
      emitGlobalToast("O cliente não possui um número de telefone celular registrado.", "warning");
      return;
    }

    const companyName = company?.tradingName || "Sistema de Vendas Núcleo";
    const docId = sale.id;
    const formattedTotal = new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(sale.totalValue);

    const balanceMessage = sale.balanceDue > 0 
      ? ` Restante a Pagar: ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(sale.balanceDue)}.`
      : " Pago integralmente!";

    const messageText = `Olá, *${sale.clientName}*!\n\nSegue o resumo de sua compra na *${companyName}*:\n\n📄 *Recibo:* #${docId}\n💰 *Valor Total:* ${formattedTotal}\n📥 *Sinal/Pago:* ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(sale.downPayment)}${balanceMessage}\n\nSeu recibo digital em PDF foi gerado e registrado no sistema! Agradecemos a preferência.\n\nAtenciosamente,\n*${companyName}*`;
    
    const encodedMessage = encodeURIComponent(messageText);
    
    let destinationPhone = phoneDigits;
    if (phoneDigits.length === 10 || phoneDigits.length === 11) {
      destinationPhone = "55" + phoneDigits;
    }

    const url = `https://api.whatsapp.com/send?phone=${destinationPhone}&text=${encodedMessage}`;
    window.open(url, "_blank");
  };


  const resolveQuickPayExtraCost = (sale: Sale) => {
    const baseOpCost = getSaleBaseOperationCost(sale);
    const editedTotalExtra = quickPayExtraCostInput.trim() !== ""
      ? Math.max(0, parsePriceInput(quickPayExtraCostInput))
      : 0;
    const addedDeliveryExtra = quickPayAdditionalCostInput.trim() !== ""
      ? Math.max(0, parsePriceInput(quickPayAdditionalCostInput))
      : 0;
    const finalExtraCost = Number((editedTotalExtra + addedDeliveryExtra).toFixed(2));
    const finalOperationCost = Number((baseOpCost + finalExtraCost).toFixed(2));
    const finalExtraReason = finalExtraCost > 0 ? (quickPayExtraReason.trim() || undefined) : undefined;
    const updatedNetProfit = Number(((Number(sale.totalValue) || 0) - finalOperationCost).toFixed(2));
    return {
      baseOpCost,
      finalExtraCost,
      finalOperationCost,
      finalExtraReason,
      updatedNetProfit,
    };
  };

  const executeQuickPay = (sale: Sale, amountPaidNow: number) => {
    const updatedDownPayment = Number((sale.downPayment + amountPaidNow).toFixed(2));
    const rawBalanceDue = Number((sale.totalValue - updatedDownPayment).toFixed(2));
    const updatedBalanceDue = rawBalanceDue >= 0.01 ? rawBalanceDue : 0;
    const isFullyPaid = updatedBalanceDue === 0;
    const {
      finalExtraCost,
      finalOperationCost,
      finalExtraReason,
      updatedNetProfit,
    } = resolveQuickPayExtraCost(sale);

    let updatedDate = sale.date;
    if (updateDateToToday) {
      updatedDate = new Date().toISOString();
    }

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

    const opRole: "atendente" | "administrador" = isAttendant ? "atendente" : "administrador";
    const opName = currentUser?.name || currentUser?.username || (isAttendant ? "Atendente" : "Administrador");

    const updatedPayments = [...currentPayments, {
      id: Math.random().toString(36).substring(2, 9).toUpperCase(),
      amount: amountPaidNow,
      date: new Date().toISOString(), // ALWAYS today because the payment occurred today
      method: payMethod,
      recordedBy: opName,
      recordedRole: opRole
    }];

    const originalOrderDate = sale.orderDate || (sale.date ? getLocalDateFromISO(sale.date) : getLocalDateFromISO(new Date().toISOString()));

    const extraAuditSuffix = finalExtraCost > 0
      ? ` Custo extra interno: R$ ${finalExtraCost.toFixed(2)}${finalExtraReason ? ` (${finalExtraReason})` : ""}.`
      : "";

    const auditEntry = {
      action: "pagamento" as const,
      timestamp: new Date().toISOString(),
      userId: currentUser?.id || "",
      userName: opName,
      userRole: opRole,
      details: (isFullyPaid
        ? `Baixa de saldo de R$ ${amountPaidNow.toFixed(2)} (${payMethod}). Material entregue ao cliente.`
        : `Pagamento parcial de R$ ${amountPaidNow.toFixed(2)} (${payMethod}). Saldo restante: R$ ${updatedBalanceDue.toFixed(2)} (Pendente).`) + extraAuditSuffix
    };

    const updatedSale: Sale = {
      ...sale,
      downPayment: updatedDownPayment,
      balanceDue: updatedBalanceDue,
      operationCost: finalOperationCost,
      extraCost: finalExtraCost,
      extraCostReason: finalExtraReason,
      netProfit: updatedNetProfit,
      ...(currentPayments.length === 0 ? { paymentMethod: payMethod } : {}),
      date: updatedDate,
      deliveryDate: isFullyPaid ? new Date().toISOString() : sale.deliveryDate,
      materialEntregue: isFullyPaid ? true : false,
      deliveredBy: isFullyPaid ? opName : sale.deliveredBy,
      deliveredAt: isFullyPaid ? new Date().toISOString() : sale.deliveredAt,
      deliveredRole: isFullyPaid ? opRole : sale.deliveredRole,
      orderDate: originalOrderDate,
      payments: updatedPayments,
      auditLog: [
        ...(sale.auditLog || []),
        auditEntry
      ]
    };

    updateSaleLocally(updatedSale);
    setQuickPaySale(updatedSale);

    // Show success confirmation screen
    setPaySuccessMsg(
      isFullyPaid
        ? `Baixa registrada com sucesso! Foi recebido o valor de ${formatBRL(amountPaidNow)}.`
        : `Pagamento parcial de ${formatBRL(amountPaidNow)} registrado! Status mantido como Pendente (falta ${formatBRL(updatedBalanceDue)}).`
    );
  };

  // Settle outstanding balance & material withdrawal ("Dar Baixa e entregar")
  const handleConfirmQuickPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPaySale) return;

    // Case: Order already fully paid, confirming delivery + optional extra cost
    if ((quickPaySale.balanceDue || 0) <= 0.001) {
      const {
        finalExtraCost,
        finalOperationCost,
        finalExtraReason,
        updatedNetProfit,
      } = resolveQuickPayExtraCost(quickPaySale);

      const opRole: "atendente" | "administrador" = isAttendant ? "atendente" : "administrador";
      const opName = currentUser?.name || currentUser?.username || (isAttendant ? "Atendente" : "Administrador");
      const nowIso = new Date().toISOString();
      const originalOrderDate = quickPaySale.orderDate || (quickPaySale.date ? getLocalDateFromISO(quickPaySale.date) : getLocalDateFromISO(nowIso));
      const extraAuditSuffix = finalExtraCost > 0
        ? ` Custo extra interno na entrega: R$ ${finalExtraCost.toFixed(2)}${finalExtraReason ? ` (${finalExtraReason})` : ""}.`
        : "";

      const updatedSale: Sale = {
        ...quickPaySale,
        operationCost: finalOperationCost,
        extraCost: finalExtraCost,
        extraCostReason: finalExtraReason,
        netProfit: updatedNetProfit,
        materialEntregue: true,
        deliveredBy: opName,
        deliveredAt: nowIso,
        deliveredRole: opRole,
        deliveryDate: quickPaySale.deliveryDate || nowIso.substring(0, 10),
        orderDate: originalOrderDate,
        auditLog: [
          ...(quickPaySale.auditLog || []),
          {
            action: "entrega_material" as const,
            timestamp: nowIso,
            userId: currentUser?.id || "",
            userName: opName,
            userRole: opRole,
            details: `Material entregue ao cliente.${extraAuditSuffix}`,
          },
        ],
      };

      updateSaleLocally(updatedSale);
      setQuickPaySale(updatedSale);
      setPaySuccessMsg(
        finalExtraCost > 0
          ? `Entrega confirmada para ${quickPaySale.clientName}! Custo extra interno de ${formatBRL(finalExtraCost)} integrado ao custo da venda.`
          : `Entrega confirmada com sucesso para ${quickPaySale.clientName}!`
      );
      return;
    }

    const amountPaidNow = parsePriceInput(payAmount);
    if (amountPaidNow <= 0) {
      emitGlobalToast("Por favor, insira um valor válido de pagamento.", "error");
      return;
    }

    if (amountPaidNow > quickPaySale.balanceDue) {
      setOverpaidWarningInfo({
        amountPaidNow,
        quickPaySale,
        callback: () => {
          executeQuickPay(quickPaySale, amountPaidNow);
          setOverpaidWarningInfo(null);
        }
      });
      return;
    }

    executeQuickPay(quickPaySale, amountPaidNow);
  };

  // Synchronized counts for quick filters
  const counts = React.useMemo(() => {
    const list = currentView === "sales" ? localSales : localBudgets;
    
    // Today's date string
    const localDate = new Date();
    const currentYear = localDate.getFullYear();
    const currentMonthStr = String(localDate.getMonth() + 1).padStart(2, '0');
    const currentDayStr = String(localDate.getDate()).padStart(2, '0');
    const todayStr = `${currentYear}-${currentMonthStr}-${currentDayStr}`;

    const yesterdayStr = shiftYmdLocal(todayStr, -1);
    const weekStartStr = shiftYmdLocal(todayStr, -6);

    let today = 0;
    let yesterday = 0;
    let week = 0;
    let month = 0;
    let all = 0;
    let custom = 0;

    const matchesSearch = (item: Sale) => 
      item.clientName.toLowerCase().includes(debouncedSearchTerm.toLowerCase()) ||
      item.clientPhone.replace(/\D/g, "").includes(debouncedSearchTerm.replace(/\D/g, ""));

    const matchesStatus = (item: Sale) => {
      if (activeStatusFilter === "pending") {
        return isPendingRetiradaOrBaixa(item);
      } else if (activeStatusFilter === "paid") {
        return (item.balanceDue || 0) <= 0.001;
      }
      return true;
    };

    const matchesFilterBase = (item: Sale) => {
      const cname = String(item?.clientName || "").trim().toUpperCase();
      const sid = String(item?.id || "").trim().toLowerCase();
      if (cname === "CASH_REGISTER_SYNCED_STATE" || cname.startsWith("CASH_REGISTER") || sid.startsWith("cash_register_state")) {
        return false;
      }
      if (!matchesSegmentFilter(item)) return false;
      const searchOk = matchesSearch(item);
      if (currentView === "sales") {
        return searchOk && matchesStatus(item);
      }
      return searchOk;
    };

    list.forEach((item) => {
      if (!matchesFilterBase(item)) return;
      
      all++;

      if (currentView === "sales" && !item.isBudget) {
        if (doesSaleMatchPeriod(item, (d) => getLocalDateFromISO(d) === todayStr)) {
          today++;
        }
        if (doesSaleMatchPeriod(item, (d) => getLocalDateFromISO(d) === yesterdayStr)) {
          yesterday++;
        }
        if (doesSaleMatchPeriod(item, (d) => {
          const clean = getLocalDateFromISO(d);
          return !!clean && clean >= weekStartStr && clean <= todayStr;
        })) {
          week++;
        }
        if (doesSaleMatchPeriod(item, (d) => isDateInCurrentMonth(getLocalDateFromISO(d)))) {
          month++;
        }
        if (
          doesSaleMatchPeriod(item, (d) => {
            const cleanDate = getLocalDateFromISO(d);
            if (!cleanDate) return false;
            if (activeStartDate && activeEndDate) {
              const lo = activeStartDate <= activeEndDate ? activeStartDate : activeEndDate;
              const hi = activeStartDate <= activeEndDate ? activeEndDate : activeStartDate;
              return cleanDate >= lo && cleanDate <= hi;
            }
            if (activeStartDate) return cleanDate >= activeStartDate;
            if (activeEndDate) return cleanDate <= activeEndDate;
            return cleanDate === activeSelectedDate;
          })
        ) {
          custom++;
        }
        return;
      }

      const targetLocalDate = getCreatedDateLocal(item);
      const rawDateToCheck = item.orderDate || item.date;
      if (!rawDateToCheck) return;

      if (targetLocalDate === todayStr) {
        today++;
      }
      if (targetLocalDate === yesterdayStr) {
        yesterday++;
      }
      if (targetLocalDate >= weekStartStr && targetLocalDate <= todayStr) {
        week++;
      }
      if (isDateInCurrentMonth(targetLocalDate)) {
        month++;
      }
      if (activeStartDate && activeEndDate) {
        const lo = activeStartDate <= activeEndDate ? activeStartDate : activeEndDate;
        const hi = activeStartDate <= activeEndDate ? activeEndDate : activeStartDate;
        if (targetLocalDate >= lo && targetLocalDate <= hi) {
          custom++;
        }
      } else if (activeStartDate) {
        if (targetLocalDate >= activeStartDate) custom++;
      } else if (activeEndDate) {
        if (targetLocalDate <= activeEndDate) custom++;
      } else if (targetLocalDate === activeSelectedDate) {
        custom++;
      }
    });

    return { today, yesterday, week, month, all, custom };
  }, [localSales, localBudgets, currentView, selectedSegment, activeSelectedDate, activeStartDate, activeEndDate, debouncedSearchTerm, activeStatusFilter]);

  return (
    <div className="bg-[#111827]/85 backdrop-blur-md border border-cyan-500/35 rounded-2xl p-3.5 md:p-6 space-y-3.5 md:space-y-6 max-w-full overflow-x-hidden shadow-[0_0_28px_rgba(6,182,212,0.11)]">
      {/* ROW 1: Header + Vendas/Orçamentos Section switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4 border-b border-slate-700/60 pb-4 md:pb-5">
        <div className="min-w-0">
          <h2 className="text-lg md:text-xl font-black text-white flex items-center gap-2.5">
            <span className={`h-5 w-1.5 rounded-full shrink-0 ${currentView === "sales" ? "bg-gradient-to-b from-pink-400 to-violet-500 shadow-[0_0_10px_rgba(236,72,153,0.6)]" : "bg-gradient-to-b from-cyan-400 to-blue-500 shadow-[0_0_10px_rgba(6,182,212,0.6)]"}`}></span>
            {currentView === "sales" ? "Histórico e Listagem de Vendas" : "Painel & Relatório de Orçamentos"}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {currentView === "sales" 
              ? `Total de ${filteredSales.length} vendas registradas no período`
              : `Total de ${filteredBudgets.length} orçamentos registrados (aguardando autorização para virar venda)`
            }
          </p>
        </div>

        {/* Tab Switcher between Vendas and Orçamentos */}
        <div className="flex bg-[#0A0F1C] p-1 rounded-xl border border-slate-700/70 shrink-0 select-none self-start md:self-auto w-full md:w-auto">
          <button
            type="button"
            onClick={() => setCurrentView("sales")}
            className={`flex-1 md:flex-none justify-center px-4 py-2 text-[11px] md:text-xs font-extrabold uppercase rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              currentView === "sales"
                ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_16px_rgba(236,72,153,0.4)] border border-pink-300/35"
                : "text-slate-400 hover:text-slate-100"
            }`}
          >
            💰 Vendas 
            <span className="bg-black/25 px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums text-white ml-1">
              {filteredSales.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView("budgets")}
            className={`flex-1 md:flex-none justify-center px-4 py-2 text-[11px] md:text-xs font-extrabold uppercase rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              currentView === "budgets"
                ? "bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-[0_0_16px_rgba(6,182,212,0.4)] font-extrabold"
                : "text-slate-400 hover:text-slate-100"
            }`}
          >
            📋 Orçamentos
            <span className="bg-black/25 px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums text-white ml-1">
              {filteredBudgets.length}
            </span>
          </button>
        </div>
      </div>

      {/* KPI Cards when viewing Budgets */}
      {currentView === "budgets" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-3">
            <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-xl flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Qtd. Orçamentos</p>
                <p className="text-xl font-black text-white mt-0.5">{budgetKPIs.totalCount}</p>
                <p className="text-[10px] text-brand-cyan mt-0.5">
                  {activeDateFilter === "today" ? "Do dia de hoje" : activeDateFilter === "week" ? "Desta semana" : activeDateFilter === "month" ? "Deste mês" : activeDateFilter === "custom" ? "Período selecionado" : "Todos os registros"}
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-brand-cyan/15 border border-brand-cyan/30 flex items-center justify-center text-brand-cyan">
                <FileText className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-xl flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Total Previsto</p>
                <p className="text-xl font-black text-brand-cyan mt-0.5">{formatBRL(budgetKPIs.totalEstimatedValue)}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Valor bruto das propostas</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <DollarSign className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-xl flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Sinais / Entradas</p>
                <p className="text-xl font-black text-emerald-400 mt-0.5">{formatBRL(budgetKPIs.totalDownPayment)}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Adiantamentos pagos</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Coins className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-xl flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Saldo a Faturar</p>
                <p className="text-xl font-black text-amber-400 mt-0.5">{formatBRL(budgetKPIs.totalBalanceToBill)}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">A receber após autorização</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Clock className="h-5 w-5" />
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-r from-cyan-950/40 via-slate-950/50 to-emerald-950/30 border border-cyan-500/20 p-3 rounded-xl flex items-center gap-3 text-xs text-slate-300">
            <ShieldCheck className="h-5 w-5 text-brand-cyan shrink-0" />
            <div className="flex-1">
              <span className="font-bold text-brand-cyan">Controle de Autorização de Orçamento:</span>
              <span className="text-slate-300 ml-1">
                Estes registros são propostas comerciais. Eles <strong>NÃO</strong> entram no faturamento de vendas do dia nem no caixa até você autorizar. Para aprovar um orçamento e lançá-lo como venda oficial, clique em <strong>AUTORIZAR</strong>.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ROW 2: CONTROL BAR (ALIGN EVERYTHING PERFECTLY) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 md:gap-4 bg-slate-900/20 p-3 md:p-4 rounded-xl border border-slate-850/50">
        {/* Left Span: Filters Group */}
        <div className="flex flex-col md:flex-row md:items-center gap-2.5 md:gap-3 w-full lg:w-auto flex-wrap min-w-0">
          {/* Status Filters */}
          {currentView === "sales" && (
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-850 shrink-0 w-full md:w-auto overflow-x-auto">
              {(["all", "pending", "paid"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => activeSetStatusFilter(status)}
                  className={`flex-1 md:flex-none px-3 py-1.5 text-[10px] md:text-xs font-bold uppercase rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    activeStatusFilter === status
                      ? "bg-brand-magenta/15 text-brand-magenta border border-brand-magenta/35 font-extrabold"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {status === "all" ? "Todos os Pedidos" : status === "pending" ? "⚠️ Em Aberto" : "✅ Baixados"}
                </button>
              ))}
            </div>
          )}

          {/* Segment / Category Filters */}
          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-850 shrink-0 w-full md:w-auto overflow-x-auto">
            {([
              {
                key: "all" as const,
                label: "TODOS",
                activeCls:
                  "bg-cyan-500/15 text-cyan-300 border border-cyan-400/45 shadow-[0_0_12px_rgba(6,182,212,0.2)] font-extrabold",
              },
              {
                key: "Gráfica" as const,
                label: "GRÁFICA",
                activeCls:
                  "bg-brand-magenta/15 text-brand-magenta border border-brand-magenta/40 shadow-[0_0_12px_rgba(236,72,153,0.2)] font-extrabold",
              },
              {
                key: "Papelaria" as const,
                label: "PAPELARIA",
                activeCls:
                  "bg-amber-500/15 text-amber-300 border border-amber-400/40 shadow-[0_0_12px_rgba(245,158,11,0.2)] font-extrabold",
              },
              {
                key: "Celular" as const,
                label: "CELULAR",
                activeCls:
                  "bg-violet-500/20 text-violet-300 border border-violet-400/45 shadow-[0_0_12px_rgba(139,92,246,0.25)] font-extrabold",
              },
            ] as const)
              .filter((btn) =>
                btn.key === "all" ? activeSegments.length > 1 : activeSegments.includes(btn.key)
              )
              .map(({ key, label, activeCls }) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedSegment(key)}
                className={`flex-1 md:flex-none px-3 py-1.5 text-[10px] md:text-xs font-bold uppercase rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  selectedSegment === key
                    ? activeCls
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Date Filters Group with counts on the LEFT side */}
          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-850 overflow-x-auto w-full md:w-auto shrink-0">
            {([
              { key: "today", label: "Hoje (Dia)", count: counts.today },
              { key: "yesterday", label: "Ontem", count: counts.yesterday },
              { key: "week", label: "7 dias", count: counts.week },
              { key: "month", label: "Este Mês", count: counts.month },
              { key: "all", label: "Todas", count: counts.all },
              { key: "custom", label: "Por Data", count: counts.custom }
            ] as const).map(({ key, label, count }) => (
              <button
                key={key}
                type="button"
                onClick={() => activeSetDateFilter(key)}
                className={`flex-1 md:flex-none px-2.5 py-1.5 text-[10px] md:text-xs font-bold uppercase rounded-lg transition-all flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap ${
                  activeDateFilter === key
                    ? currentView === "sales" 
                      ? "bg-brand-magenta/15 text-brand-magenta border border-brand-magenta/30 shadow-sm"
                      : "bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/40 shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/50"
                }`}
              >
                <span>{label}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono ${
                  activeDateFilter === key 
                    ? currentView === "sales" ? "bg-brand-magenta text-white" : "bg-brand-cyan text-slate-950 font-bold"
                    : "bg-slate-850 text-slate-400"
                }`}>
                  {count}
                </span>
              </button>
            ))}
          </div>

          {/* Date Picker (visible when "custom" is activated) */}
          {activeDateFilter === "custom" && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-400 w-full md:w-auto shrink-0">
              <span>De:</span>
              <input
                type="date"
                value={activeStartDate}
                onChange={(e) => {
                  const next = e.target.value;
                  if (onDateRangeChange) {
                    onDateRangeChange(next, activeEndDate);
                  } else {
                    activeSetStartDate(next);
                  }
                }}
                className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white lg:text-brand-magenta font-mono font-bold focus:outline-none focus:border-brand-magenta transition-all"
              />
              <span>Até:</span>
              <input
                type="date"
                value={activeEndDate}
                onChange={(e) => {
                  const next = e.target.value;
                  if (onDateRangeChange) {
                    onDateRangeChange(activeStartDate, next);
                  } else {
                    activeSetEndDate(next);
                  }
                }}
                className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white lg:text-brand-magenta font-mono font-bold focus:outline-none focus:border-brand-magenta transition-all"
              />
            </div>
          )}
        </div>

        {/* Right Span: Search & Import/Export buttons */}
        <div className="flex flex-col md:flex-row items-center gap-3 w-full lg:w-auto justify-end min-w-0">
          {/* Search Bar */}
          <div className="relative w-full md:flex-1 lg:w-60 min-w-0 md:min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar por cliente ou celular..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 pl-9 pr-4 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-magenta transition-all"
            />
          </div>
        </div>
      </div>

      {/* Attendants Breakdown & Synchronization Bar */}
      {attendantsStats.length > 0 && (
        <div className="bg-slate-950/80 border border-slate-800/80 p-3 rounded-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 shadow-inner">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-slate-100 uppercase tracking-wider">
                  Vendas por Atendente
                </span>
                <span className="inline-flex items-center gap-1.5 text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Sincronizado p/ Todos
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Todos veem as vendas em tempo real. Filtre por atendente abaixo ou veja o total:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setSelectedAttendant("all")}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer border ${
                selectedAttendant === "all"
                  ? "bg-brand-magenta/20 text-brand-magenta border-brand-magenta/40 shadow-sm"
                  : "bg-slate-900/70 text-slate-400 hover:text-slate-200 border-slate-800"
              }`}
            >
              <span>Todos da Equipe</span>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                selectedAttendant === "all" ? "bg-brand-magenta text-white" : "bg-slate-800 text-slate-300"
              }`}>
                {totalAttendantsItemsCount} • {formatBRL(totalAttendantsItemsSum)}
              </span>
            </button>

            {(Array.isArray(attendantsStats) ? attendantsStats : []).map((att) => (
              <button
                key={att.name}
                type="button"
                onClick={() => setSelectedAttendant(att.name)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-2 cursor-pointer border ${
                  selectedAttendant === att.name
                    ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm"
                    : "bg-slate-900/70 text-slate-400 hover:text-slate-200 border-slate-800"
                }`}
              >
                <span>{att.role === "administrador" ? "👑" : "👤"} {att.name}</span>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                  selectedAttendant === att.name ? "bg-cyan-400 text-slate-950" : "bg-slate-800 text-cyan-300"
                }`}>
                  {att.count} {att.count === 1 ? 'venda' : 'vendas'} • {formatBRL(att.total)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* History table list */}
      {currentView === "sales" ? (
        filteredSales.length === 0 ? (
          <div className="text-center py-12 bg-slate-950/30 rounded-2xl border border-slate-850">
            <p className="text-slate-400 text-sm">Nenhuma venda encontrada que coincida com a pesquisa.</p>
            <p className="text-slate-500 text-xs mt-1">Lançe uma nova venda ou altere os termos de busca.</p>
          </div>
        ) : (
          <>
            {/* Tablet Portrait / Mobile (< 1024px): Cartões verticais compactos de 2 linhas (SEM barra de rolagem horizontal) */}
            <div className="lg:hidden space-y-2.5 w-full">
              {(Array.isArray(filteredSales) ? filteredSales.slice(0, visibleSalesCount) : []).map((sale) => {
                const saleTotalCost = getSaleTotalCost(sale);
                const totalPaid = Array.isArray(sale.payments) && sale.payments.length > 0
                  ? sale.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
                  : (Number(sale.downPayment) || 0);
                const realProfit = Number((totalPaid - saleTotalCost).toFixed(2));
                const predictedProfit = Number(((Number(sale.totalValue) || 0) - saleTotalCost).toFixed(2));

                return (
                  <div
                    key={sale.id}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-2.5"
                  >
                    {/* Linha 1: Cliente + Contato + Status + Data */}
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <div className="h-8 w-8 rounded-lg bg-brand-magenta/10 border border-brand-magenta/20 flex items-center justify-center text-brand-magenta font-bold text-xs shrink-0">
                          {sale.clientName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="font-bold text-slate-100 text-xs sm:text-sm leading-tight break-words">
                              {sale.clientName}
                            </p>
                            <span className="text-[10px] text-slate-400 font-mono shrink-0">
                              {formatDate(sale.date)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {(sale.balanceDue || 0) <= 0.001 ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                                <Check className="h-2.5 w-2.5" />
                                Quitada
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenQuickPay(sale)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-yellow-500/15 text-yellow-300 border border-yellow-500/30 cursor-pointer font-mono"
                              >
                                Pendente • {formatBRL(sale.balanceDue)}
                              </button>
                            )}
                            {sale.materialEntregue ? (
                              <button
                                type="button"
                                onClick={(e) => handleQuickToggleDelivery(sale, e)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 font-mono cursor-pointer"
                              >
                                <PackageCheck className="h-2.5 w-2.5" />
                                Entregue
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => handleQuickConfirmDelivery(sale, e)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono cursor-pointer"
                              >
                                <Clock className="h-2.5 w-2.5" />
                                Retirar
                              </button>
                            )}
                            {sale.sellerName && (
                              <span className="text-[9px] font-bold text-slate-400 bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded">
                                {sale.sellerRole === "atendente" ? "👤" : "👑"} {sale.sellerName}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Linha 2: Métricas financeiras + Ações */}
                    <div className="pt-2 border-t border-slate-800/80 space-y-2">
                      <div className="grid grid-cols-5 gap-1.5 text-center font-mono">
                        <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 py-1 px-1 min-w-0">
                          <span className="block text-[8px] uppercase text-slate-400">Itens</span>
                          <span className="block text-[11px] font-bold text-slate-200 tabular-nums">{sale.items.length}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 py-1 px-1 min-w-0">
                          <span className="block text-[8px] uppercase text-slate-400">Gasto</span>
                          <span className="block text-[10px] font-bold text-red-400 tabular-nums truncate">{formatBRL(saleTotalCost)}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 py-1 px-1 min-w-0">
                          <span className="block text-[8px] uppercase text-slate-400">Venda</span>
                          <span className="block text-[10px] font-bold text-white tabular-nums truncate">{formatBRL(sale.totalValue)}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 py-1 px-1 min-w-0">
                          <span className="block text-[8px] uppercase text-slate-400">Pago</span>
                          <span className="block text-[10px] font-bold text-emerald-400 tabular-nums truncate">{formatBRL(totalPaid)}</span>
                        </div>
                        <div className="rounded-lg bg-slate-900/80 border border-slate-800/80 py-1 px-1 min-w-0" title={`Previsto: ${formatBRL(predictedProfit)}`}>
                          <span className="block text-[8px] uppercase text-brand-cyan">Lucro</span>
                          <span className={`block text-[10px] font-bold tabular-nums truncate ${realProfit >= 0 ? "text-brand-cyan" : "text-rose-400"}`}>
                            {formatBRL(realProfit)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {(sale.balanceDue || 0) > 0.001 ? (
                          <button
                            type="button"
                            onClick={() => handleOpenQuickPay(sale)}
                            className="py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            <span>Baixa</span>
                          </button>
                        ) : !sale.materialEntregue ? (
                          <button
                            type="button"
                            onClick={() => handleOpenQuickPay(sale)}
                            className="py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer"
                          >
                            <PackageCheck className="h-3 w-3" />
                            <span>Entregar</span>
                          </button>
                        ) : null}

                        {sale.clientImage && (
                          <button
                            type="button"
                            onClick={() => setSelectedImage(sale.clientImage)}
                            className="py-1.5 px-2 rounded-lg bg-brand-cyan/10 border border-brand-cyan/25 text-brand-cyan font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span>Foto</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDownloadPDF(sale);
                          }}
                          className="py-1.5 px-2 rounded-lg bg-slate-900 border border-slate-700 text-brand-cyan font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <FileDown className="h-3 w-3" />
                          <span>PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleShareWhatsApp(sale)}
                          className="py-1.5 px-2 rounded-lg bg-slate-900 border border-slate-700 text-emerald-400 font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <span>Whats</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRequestEdit(sale)}
                          className="py-1.5 px-2 rounded-lg bg-slate-900 border border-slate-700 text-amber-400 font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="h-3 w-3" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRequestDelete(sale)}
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-red-500 cursor-pointer"
                          title="Excluir"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Resumo TOTAL DO PERÍODO compacto (tablet em pé / celular) */}
              <div className="w-full rounded-xl bg-slate-950/95 border-2 border-cyan-400/60 p-3 font-mono space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-brand-cyan">
                    Total do Período
                  </span>
                  <span className="text-[10px] font-bold text-slate-400">
                    {salesTableTotals.count} {salesTableTotals.count === 1 ? "venda" : "vendas"} • {salesTableTotals.totalItems} itens
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-left">
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                    <span className="block text-[9px] uppercase text-slate-400">Gasto Op.</span>
                    <span className="block text-xs font-black text-red-400 tabular-nums">{formatBRL(salesTableTotals.totalCost)}</span>
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                    <span className="block text-[9px] uppercase text-slate-400">Valor Venda</span>
                    <span className="block text-xs font-black text-white tabular-nums">{formatBRL(salesTableTotals.totalValue)}</span>
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                    <span className="block text-[9px] uppercase text-slate-400">Sinal / Pago</span>
                    <span className="block text-xs font-black text-emerald-400 tabular-nums">{formatBRL(salesTableTotals.totalPaid)}</span>
                    {salesTableTotals.totalPending > 0.001 && (
                      <span className="block text-[9px] font-bold text-yellow-400 tabular-nums">
                        Pend: {formatBRL(salesTableTotals.totalPending)}
                      </span>
                    )}
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-cyan-500/35 p-2">
                    <span className="block text-[9px] uppercase text-brand-cyan">Lucro Real</span>
                    <span className={`block text-xs font-black tabular-nums ${salesTableTotals.totalRealProfit >= 0 ? "text-brand-cyan" : "text-rose-400"}`}>
                      {formatBRL(salesTableTotals.totalRealProfit)}
                    </span>
                    <span className="block text-[9px] text-slate-400 tabular-nums">
                      Prev: {formatBRL(salesTableTotals.totalPredictedProfit)}
                    </span>
                  </div>
                </div>
              </div>

              {Array.isArray(filteredSales) && filteredSales.length > visibleSalesCount && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs">
                  <span className="text-slate-400 font-mono">
                    Mostrando <strong className="text-slate-200">{Math.min(visibleSalesCount, filteredSales.length)}</strong> de{" "}
                    <strong className="text-slate-200">{filteredSales.length}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleSalesCount((prev) => prev + 30)}
                    className="px-3 py-1.5 rounded-lg bg-brand-cyan/15 hover:bg-brand-cyan/25 border border-brand-cyan/40 text-brand-cyan font-bold text-xs cursor-pointer"
                  >
                    Carregar mais (+30)
                  </button>
                </div>
              )}
            </div>

            {/* Desktop (>= 1024px): Tabela original 100% intacta */}
            <div className="hidden lg:block w-full overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950 text-slate-400 font-mono border-b border-slate-850 uppercase text-[10px] tracking-wider">
                  <th className="p-2.5 md:p-4 font-bold">Cliente / Contato</th>
                  <th className="p-2.5 md:p-4 font-bold text-center">Atendente</th>
                  <th className="p-2.5 md:p-4 font-bold">Data</th>
                  <th className="p-2.5 md:p-4 font-bold text-center">Itens</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Gasto Operacional</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Valor Venda</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Sinal / Pago</th>
                  <th className="p-2.5 md:p-4 font-bold text-right text-brand-cyan">Lucro (Real / Previsto)</th>
                  <th className="p-2.5 md:p-4 font-bold text-center">Comprovante</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850/60 bg-slate-950/20 font-medium">
                <AnimatePresence mode="popLayout">
                  {(Array.isArray(filteredSales) ? filteredSales.slice(0, visibleSalesCount) : []).map((sale, index) => {
                    const saleTotalCost = getSaleTotalCost(sale);
                    const totalPaid = Array.isArray(sale.payments) && sale.payments.length > 0
                      ? sale.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
                      : (Number(sale.downPayment) || 0);
                    const realProfit = Number((totalPaid - saleTotalCost).toFixed(2));
                    const isProfitable = sale.netProfit > 0;
                    
                    return (
                      <motion.tr
                        key={sale.id}
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.3), ease: "easeOut" }}
                        className="hover:bg-slate-900/40 transition-colors"
                      >
                      {/* Customer Info */}
                      <td className="p-4">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-lg bg-brand-magenta/10 border border-brand-magenta/20 flex items-center justify-center text-brand-magenta font-bold text-sm shrink-0">
                            {sale.clientName.charAt(0).toUpperCase()}
                          </div>
                          <div className="space-y-1">
                            <p className="font-bold text-slate-100 text-sm leading-tight">{sale.clientName}</p>
                            <p className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                              <Phone className="h-2.5 w-2.5 text-slate-500" />
                              {sale.clientPhone}
                            </p>

                            {/* Status Badges Group: Pagamento + Entrega */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {/* Financeiro: Quitada vs Falta */}
                              {(sale.balanceDue || 0) <= 0.001 ? (
                                <span 
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono shadow-xs"
                                  title="Pedido 100% quitado (sem saldo devedor)"
                                >
                                  <Check className="h-2.5 w-2.5" />
                                  <span>Quitada</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenQuickPay(sale)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase tracking-wider bg-yellow-500/15 text-yellow-300 border border-yellow-500/30 hover:bg-yellow-500/25 transition-all cursor-pointer font-mono shadow-xs"
                                  title="Saldo em aberto. Clique para dar baixa"
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-yellow-400 animate-pulse" />
                                  <span>Pendente • {formatBRL(sale.balanceDue)}</span>
                                </button>
                              )}

                              {/* Logística: Entregue vs Aguardando Retirada */}
                              {sale.materialEntregue ? (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickToggleDelivery(sale, e)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 font-mono shadow-xs hover:bg-emerald-500/30 transition-all cursor-pointer"
                                  title={sale.deliveredBy ? `Material ENTREGUE por ${sale.deliveredBy}${sale.deliveryDate ? ` em ${formatDate(sale.deliveryDate)}` : ''}. Clique se desejar alterar.` : "Material ENTREGUE. Clique se desejar alterar."}
                                >
                                  <PackageCheck className="h-2.5 w-2.5 text-emerald-400" />
                                  <span>ENTREGUE</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickConfirmDelivery(sale, e)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-emerald-500/20 hover:text-emerald-300 hover:border-emerald-500/40 transition-all cursor-pointer font-mono shadow-xs group"
                                  title="Aguardando retirada. Clique para confirmar a entrega imediatamente!"
                                >
                                  <Clock className="h-2.5 w-2.5 text-amber-400 group-hover:hidden" />
                                  <Check className="h-2.5 w-2.5 text-emerald-400 hidden group-hover:inline" />
                                  <span className="group-hover:hidden">AGUARDANDO RETIRADA</span>
                                  <span className="hidden group-hover:inline font-bold">CONFIRMAR ENTREGA</span>
                                </button>
                              )}
                            </div>

                            {(sale.orderDate || sale.deliveryDate) && (
                              <div className="flex gap-2 text-[9px] text-slate-400 font-mono pt-0.5">
                                {sale.orderDate && (
                                  <span>Ped: {sale.orderDate.split("-").reverse().join("/")}</span>
                                )}
                                {sale.deliveryDate && (
                                  <span className={sale.materialEntregue ? "text-emerald-400" : "text-brand-magenta"}>
                                    Ent: {sale.deliveryDate.split("-").reverse().join("/")}
                                  </span>
                                )}
                              </div>
                            )}
                            {sale.sellerName && (
                              <div className="mt-0.5">
                                <span className={`inline-flex items-center gap-1 text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                  sale.sellerRole === "atendente"
                                    ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/20"
                                    : "bg-amber-500/10 text-amber-300 border-amber-500/20"
                                }`}>
                                  {sale.sellerRole === "atendente" ? "👤 " : "👑 "}
                                  {sale.sellerName}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Attendant / Seller */}
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border ${
                          sale.sellerRole === "administrador"
                            ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                            : "bg-cyan-500/10 text-cyan-300 border-cyan-500/20"
                        }`}>
                          {sale.sellerRole === "administrador" ? "👑" : "👤"}
                          <span>{sale.sellerName || "Balcão"}</span>
                        </span>
                        {sale.deliveredBy && sale.deliveredBy !== sale.sellerName && (
                          <div className="text-[8px] text-slate-400 font-mono mt-0.5" title={`Entregue por ${sale.deliveredBy}`}>
                            Entr: {sale.deliveredBy}
                          </div>
                        )}
                      </td>

                      {/* Date */}
                      <td className="p-4 text-slate-300 font-mono whitespace-nowrap">
                        {formatDate(sale.date)}
                      </td>

                      {/* Quantity of items */}
                      <td className="p-4 text-center text-slate-300 font-mono">
                        {sale.items.length}
                      </td>

                      {/* Operatinal cost ("Gasto") */}
                      <td className="p-4 text-right text-red-450 font-mono">
                        {formatBRL(saleTotalCost)}
                      </td>

                      {/* Sum items total */}
                      <td className="p-4 text-right text-slate-100 font-bold font-mono">
                        {formatBRL(sale.totalValue)}
                      </td>

                      {/* Down payment / Signal received */}
                      <td className="p-4 text-right font-mono">
                        <div className="text-emerald-450 font-bold">{formatBRL(sale.downPayment)}</div>
                        {(sale.balanceDue || 0) > 0.001 ? (
                          <button
                            type="button"
                            onClick={() => handleOpenQuickPay(sale)}
                            className="text-[10px] text-yellow-400 font-bold bg-yellow-500/10 hover:bg-yellow-500/20 px-2 py-0.5 rounded-md mt-1 border border-yellow-500/30 transition-all inline-flex items-center gap-1 cursor-pointer font-mono"
                            title="Clique para dar baixa no saldo pendente"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-yellow-400 animate-pulse"></span>
                            <span>Pendente: {formatBRL(sale.balanceDue)}</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-[9px] text-emerald-400 font-black uppercase tracking-wider bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded mt-1 font-mono">
                            <Check className="h-2.5 w-2.5" />
                            <span>Quitada</span>
                          </div>
                        )}
                      </td>

                      {/* Pure Profit (Real vs Previsto) */}
                      <td className="p-4 text-right font-mono whitespace-nowrap">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${realProfit >= 0 ? "text-brand-cyan bg-brand-cyan/5 border border-brand-cyan/15" : "text-rose-500 bg-rose-500/5 border border-rose-500/15"}`} title="Lucro Real (Recebido - Custo)">
                            {formatBRL(realProfit)} <span className="text-[9px] font-normal text-slate-400">real</span>
                          </span>
                          <span className="text-[10px] text-slate-500 font-normal" title="Lucro Líquido Previsto (Valor Total - Custo)">
                            Previsto: {formatBRL(Number(((Number(sale.totalValue) || 0) - saleTotalCost).toFixed(2)))}
                          </span>
                        </div>
                      </td>

                      {/* Service Visual Image */}
                      <td className="p-4 text-center">
                        {sale.clientImage ? (
                          <button
                            onClick={() => setSelectedImage(sale.clientImage)}
                            className="inline-flex items-center gap-1 text-[10px] text-brand-cyan hover:underline font-mono bg-brand-cyan/10 px-2 py-0.5 rounded border border-brand-cyan/20 cursor-pointer"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span>Ver</span>
                          </button>
                        ) : (
                          <span className="text-slate-600 font-mono">-</span>
                        )}
                      </td>

                      {/* Actions tools */}
                      <td className="p-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {(sale.balanceDue || 0) > 0.001 ? (
                            <button
                              type="button"
                              onClick={() => handleOpenQuickPay(sale)}
                              className="p-1 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all hover:scale-[1.03] shadow-md shadow-emerald-950/40 animate-pulse hover:animate-none"
                              title="Dar baixa nesta venda (Registrar entrega de material e acertar o restante)"
                            >
                              <Check className="h-3 w-3" />
                              <span>DAR BAIXA</span>
                            </button>
                          ) : !sale.materialEntregue ? (
                            <button
                              type="button"
                              onClick={() => handleOpenQuickPay(sale)}
                              className="p-1 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-all hover:scale-[1.03] shadow-md shadow-emerald-950/40"
                              title="Confirmar entrega do material e lançar custo extra se houver"
                            >
                              <PackageCheck className="h-3 w-3" />
                              <span>ENTREGAR</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-md font-mono" title="Venda finalizada: quitada e entregue">
                              <CheckCheck className="h-3 w-3 text-emerald-400" />
                              <span>FINALIZADA</span>
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDownloadPDF(sale);
                            }}
                            className="p-1 px-2 rounded bg-slate-900 border border-slate-800 text-brand-cyan hover:bg-slate-800 flex items-center gap-1 cursor-pointer transition-all"
                            title="Gerar e salvar recibo como PDF"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            <span className="text-[10px] uppercase font-bold">PDF</span>
                          </button>

                          <button
                            onClick={() => handleShareWhatsApp(sale)}
                            className="p-1 px-2 rounded bg-slate-900 border border-slate-800 text-emerald-400 hover:bg-slate-800 hover:border-emerald-500/30 flex items-center gap-1 cursor-pointer transition-all"
                            title="Enviar recibo via WhatsApp para o cliente"
                          >
                            <svg className="h-3.5 w-3.5 fill-current text-emerald-450" viewBox="0 0 24 24">
                              <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.32 1.448 5.148 1.451h-.001c5.45-.002 9.88-4.416 9.884-9.84a9.75 9.75 0 0 0-2.882-6.956 9.773 9.773 0 0 0-6.968-2.891c-5.462 0-9.897 4.417-9.901 9.844a9.78 9.78 0 0 0 1.47 5.006l-.995 3.634 3.74-.984zm11.166-7.531c-.301-.15-1.78-.876-2.056-.976-.275-.1-.475-.15-.675.15-.199.3-.775.976-.95 1.176-.175.2-.35.225-.65.075-.301-.15-1.267-.467-2.414-1.485-.893-.795-1.495-1.778-1.671-2.078-.175-.3-.018-.462.13-.61.135-.133.301-.35.451-.524.15-.175.2-.3.3-.5.1-.2.05-.375-.025-.526-.075-.15-.675-1.625-.925-2.225-.244-.588-.493-.508-.675-.517-.175-.008-.375-.01-.575-.01-.2 0-.525.075-.8.376-.275.3-1.05 1.026-1.05 2.5 0 1.475 1.075 2.9 1.225 3.1.15.2 2.11 3.224 5.112 4.521.714.309 1.272.494 1.707.632.716.228 1.368.196 1.883.119.574-.086 1.78-.726 2.03-1.426.25-.7.25-1.299.175-1.424-.075-.125-.275-.199-.575-.35z"/>
                            </svg>
                            <span className="text-[10px] uppercase font-bold">Whats</span>
                          </button>
                          
                          <button
                            onClick={() => handleRequestEdit(sale)}
                            className="p-1 px-2 rounded bg-slate-900 border border-slate-800 text-amber-500 hover:bg-slate-800 flex items-center gap-1 cursor-pointer transition-all"
                            title="Carregar venda para edição"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span className="text-[10px] uppercase font-bold">Editar</span>
                          </button>

                          <button
                            onClick={() => handleRequestDelete(sale)}
                            className="p-1.5 rounded bg-slate-900 border border-slate-800 text-red-500 hover:bg-red-950/40 cursor-pointer transition-all"
                            title="Excluir do histórico"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
              </AnimatePresence>
            </tbody>
            <tfoot>
              <tr className="bg-slate-950/95 border-t-2 border-cyan-400/60 shadow-[0_-6px_24px_rgba(34,211,238,0.12)] font-mono">
                <td colSpan={3} className="p-3 md:p-4 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] md:text-xs font-black uppercase tracking-wider text-brand-cyan">
                      TOTAL DO PERÍODO:
                    </span>
                    <span className="text-[10px] font-bold text-slate-400">
                      ({salesTableTotals.count} {salesTableTotals.count === 1 ? "venda" : "vendas"})
                    </span>
                  </div>
                </td>
                <td className="p-3 md:p-4 text-center text-white font-black text-xs md:text-sm tabular-nums">
                  {salesTableTotals.totalItems}
                </td>
                <td className="p-3 md:p-4 text-right text-red-400 font-black text-xs md:text-sm tabular-nums whitespace-nowrap">
                  {formatBRL(salesTableTotals.totalCost)}
                </td>
                <td className="p-3 md:p-4 text-right text-white font-black text-xs md:text-sm tabular-nums whitespace-nowrap">
                  {formatBRL(salesTableTotals.totalValue)}
                </td>
                <td className="p-3 md:p-4 text-right tabular-nums whitespace-nowrap">
                  <div className="text-emerald-400 font-black text-xs md:text-sm">
                    {formatBRL(salesTableTotals.totalPaid)}
                  </div>
                  {salesTableTotals.totalPending > 0.001 && (
                    <div className="text-[10px] font-bold text-yellow-400 mt-0.5">
                      Pendente: {formatBRL(salesTableTotals.totalPending)}
                    </div>
                  )}
                </td>
                <td className="p-3 md:p-4 text-right tabular-nums whitespace-nowrap">
                  <div className="flex flex-col items-end gap-0.5">
                    <span className={`px-2 py-0.5 rounded text-xs font-black border ${
                      salesTableTotals.totalRealProfit >= 0
                        ? "text-brand-cyan bg-brand-cyan/10 border-brand-cyan/35 shadow-[0_0_10px_rgba(34,211,238,0.18)]"
                        : "text-rose-400 bg-rose-500/10 border-rose-500/35"
                    }`}>
                      {formatBRL(salesTableTotals.totalRealProfit)} <span className="text-[9px] font-normal text-slate-300">real</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold">
                      Previsto: {formatBRL(salesTableTotals.totalPredictedProfit)}
                    </span>
                  </div>
                </td>
                <td colSpan={2} className="p-3 md:p-4" />
              </tr>
            </tfoot>
            </table>
            {Array.isArray(filteredSales) && filteredSales.length > visibleSalesCount && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-slate-950/80 border-t border-slate-800 text-xs">
                <span className="text-slate-400 font-mono">
                  Mostrando <strong className="text-slate-200">{Math.min(visibleSalesCount, filteredSales.length)}</strong> de{" "}
                  <strong className="text-slate-200">{filteredSales.length}</strong> vendas (totais acima somam todo o período)
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleSalesCount((prev) => prev + 30)}
                  className="px-3 py-1.5 rounded-lg bg-brand-cyan/15 hover:bg-brand-cyan/25 border border-brand-cyan/40 text-brand-cyan font-bold text-xs cursor-pointer transition-colors"
                >
                  Carregar mais (+30)
                </button>
              </div>
            )}
          </div>
          </>
        )
      ) : (
        /* Render Budgets list */
        filteredBudgets.length === 0 ? (
          <div className="text-center py-12 bg-slate-950/30 rounded-2xl border border-slate-850">
            <p className="text-slate-400 text-sm">Nenhum orçamento encontrado que coincida com a pesquisa.</p>
            <p className="text-slate-500 text-xs mt-1">Lançe um novo orçamento para visualizar aqui.</p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950 text-slate-400 font-mono border-b border-slate-850 uppercase text-[10px] tracking-wider">
                  <th className="p-2.5 md:p-4 font-bold">Cliente / Contato</th>
                  <th className="p-2.5 md:p-4 font-bold text-center">Atendente</th>
                  <th className="p-2.5 md:p-4 font-bold">Data</th>
                  <th className="p-2.5 md:p-4 font-bold text-center">Itens</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Valor Orçamento</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Sinal / Entrada</th>
                  <th className="p-2.5 md:p-4 font-bold text-center">Comprovante</th>
                  <th className="p-2.5 md:p-4 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850/60 bg-slate-950/20 font-medium">
                <AnimatePresence mode="popLayout">
                  {(Array.isArray(filteredBudgets) ? filteredBudgets.slice(0, visibleBudgetsCount) : []).map((budget, index) => {
                    return (
                      <motion.tr
                        key={budget.id}
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.3), ease: "easeOut" }}
                        className="hover:bg-slate-900/40 transition-colors"
                      >
                      {/* Customer Info */}
                      <td className="p-4">
                        <div className="flex items-center gap-2.5">
                          <div className="h-7 w-7 rounded bg-brand-cyan/10 border border-brand-cyan/20 flex items-center justify-center text-brand-cyan font-bold">
                            {budget.clientName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-slate-200">{budget.clientName}</p>
                            <p className="text-[10px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                              <Phone className="h-2.5 w-2.5 text-slate-600" />
                              {budget.clientPhone}
                            </p>
                            {(budget.orderDate || budget.deliveryDate) && (
                              <div className="flex gap-2 text-[9px] text-slate-350 font-mono mt-1 bg-slate-950/85 border border-slate-850 rounded px-1.5 py-0.5 w-fit">
                                {budget.orderDate && (
                                  <span>Ped: {budget.orderDate.split("-").reverse().join("/")}</span>
                                )}
                                {budget.deliveryDate && (
                                  <span className="text-brand-magenta">Ent: {budget.deliveryDate.split("-").reverse().join("/")}</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Attendant / Seller */}
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border ${
                          budget.sellerRole === "administrador"
                            ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                            : "bg-cyan-500/10 text-cyan-300 border-cyan-500/20"
                        }`}>
                          {budget.sellerRole === "administrador" ? "👑" : "👤"}
                          <span>{budget.sellerName || "Balcão"}</span>
                        </span>
                      </td>

                      {/* Date */}
                      <td className="p-4 text-slate-300 font-mono whitespace-nowrap">
                        {formatDate(budget.date)}
                      </td>

                      {/* Quantity of items */}
                      <td className="p-4 text-center text-slate-300 font-mono">
                        <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-[11px] font-bold">
                          {budget.items.length} {budget.items.length === 1 ? 'item' : 'itens'}
                        </span>
                      </td>

                      {/* Sum items total */}
                      <td className="p-4 text-right text-brand-cyan font-bold font-mono text-sm">
                        {formatBRL(budget.totalValue)}
                      </td>

                      {/* Down payment / Signal received */}
                      <td className="p-4 text-right font-mono">
                        {budget.downPayment > 0 ? (
                          <div className="text-emerald-400 font-semibold">{formatBRL(budget.downPayment)}</div>
                        ) : (
                          <div className="text-slate-500 text-[11px]">Sem sinal</div>
                        )}
                      </td>

                      {/* Service Visual Image */}
                      <td className="p-4 text-center">
                        {budget.clientImage ? (
                          <button
                            onClick={() => setSelectedImage(budget.clientImage)}
                            className="inline-flex items-center gap-1 text-[10px] text-brand-cyan hover:underline font-mono bg-brand-cyan/10 px-2 py-0.5 rounded border border-brand-cyan/20 cursor-pointer"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span>Ver</span>
                          </button>
                        ) : (
                          <span className="text-slate-600 font-mono">-</span>
                        )}
                      </td>

                      {/* Actions tools */}
                      <td className="p-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* EXECUTE BUDGET (Convert to sale) */}
                          <button
                            type="button"
                            onClick={() => {
                              setExecuteSaleDateOption("today");
                              const existingDown = Number(budget.downPayment) || 0;
                              setExecuteDownPaymentInput(existingDown > 0 ? existingDown.toFixed(2) : "");
                              const rawPm = String(budget.paymentMethod || "").trim().toLowerCase();
                              if (rawPm === "pix") setExecutePaymentMethod("pix");
                              else if (rawPm === "débito" || rawPm === "debito") setExecutePaymentMethod("débito");
                              else if (rawPm === "crédito" || rawPm === "credito" || rawPm === "cartão" || rawPm === "cartao") setExecutePaymentMethod("crédito");
                              else setExecutePaymentMethod("dinheiro");
                              setBudgetToExecute(budget);
                            }}
                            className="p-1 px-3 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-black text-[10px] uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-all shadow-md shadow-emerald-950/40 hover:scale-[1.03]"
                            title="Autorizar este Orçamento e converter em Venda Oficial"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-white" />
                            <span>AUTORIZAR</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDownloadPDF(budget);
                            }}
                            className="p-1 px-2 rounded bg-slate-900 border border-slate-800 text-brand-cyan hover:bg-slate-800 flex items-center gap-1 cursor-pointer transition-all"
                            title="Gerar e salvar orçamento como PDF"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            <span className="text-[10px] uppercase font-bold">PDF</span>
                          </button>

                          <button
                            onClick={() => handleShareWhatsApp(budget)}
                            className="p-1 px-2 rounded bg-slate-900 border border-slate-800 text-emerald-400 hover:bg-slate-800 hover:border-emerald-500/30 flex items-center gap-1 cursor-pointer transition-all"
                            title="Enviar orçamento via WhatsApp para o cliente"
                          >
                            <svg className="h-3.5 w-3.5 fill-current text-emerald-450" viewBox="0 0 24 24">
                              <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.32 1.448 5.148 1.451h-.001c5.45-.002 9.88-4.416 9.884-9.84a9.75 9.75 0 0 0-2.882-6.956 9.773 9.773 0 0 0-6.968-2.891c-5.462 0-9.897 4.417-9.901 9.844a9.78 9.78 0 0 0 1.47 5.006l-.995 3.634 3.74-.984zm11.166-7.531c-.301-.15-1.78-.876-2.056-.976-.275-.1-.475-.15-.675.15-.199.3-.775.976-.95 1.176-.175.2-.35.225-.65.075-.301-.15-1.267-.467-2.414-1.485-.893-.795-1.495-1.778-1.671-2.078-.175-.3-.018-.462.13-.61.135-.133.301-.35.451-.524.15-.175.2-.3.3-.5.1-.2.05-.375-.025-.526-.075-.15-.675-1.625-.925-2.225-.244-.588-.493-.508-.675-.517-.175-.008-.375-.01-.575-.01-.2 0-.525.075-.8.376-.275.3-1.05 1.026-1.05 2.5 0 1.475 1.075 2.9 1.225 3.1.15.2 2.11 3.224 5.112 4.521.714.309 1.272.494 1.707.632.716.228 1.368.196 1.883.119.574-.086 1.78-.726 2.03-1.426.25-.7.25-1.299.175-1.424-.075-.125-.275-.199-.575-.35z"/>
                            </svg>
                            <span className="text-[10px] uppercase font-bold">Whats</span>
                          </button>
                          
                          <button
                            onClick={() => handleRequestEditBudget(budget)}
                            className="p-1 px-2 rounded bg-slate-900 border border-slate-800 text-amber-500 hover:bg-slate-800 flex items-center gap-1 cursor-pointer transition-all"
                            title="Carregar orçamento para edição"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span className="text-[10px] uppercase font-bold">Editar</span>
                          </button>

                          <button
                            onClick={() => handleRequestDeleteBudget(budget)}
                            className="p-1.5 rounded bg-slate-900 border border-slate-800 text-red-500 hover:bg-red-950/40 cursor-pointer transition-all"
                            title="Excluir do histórico de orçamentos"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
              </AnimatePresence>
            </tbody>
            </table>
            {Array.isArray(filteredBudgets) && filteredBudgets.length > visibleBudgetsCount && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-slate-950/80 border-t border-slate-800 text-xs">
                <span className="text-slate-400 font-mono">
                  Mostrando <strong className="text-slate-200">{Math.min(visibleBudgetsCount, filteredBudgets.length)}</strong> de{" "}
                  <strong className="text-slate-200">{filteredBudgets.length}</strong> orçamentos
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleBudgetsCount((prev) => prev + 30)}
                  className="px-3 py-1.5 rounded-lg bg-brand-cyan/15 hover:bg-brand-cyan/25 border border-brand-cyan/40 text-brand-cyan font-bold text-xs cursor-pointer transition-colors"
                >
                  Carregar mais (+30)
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* Image zoom popup Modal */}
      {selectedImage && (() => {
        const parsedImgs = parseClientImages(selectedImage);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 md:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in text-slate-100">
            <div className="relative max-w-3xl w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
              <div className="p-3.5 md:p-4 border-b border-slate-800 flex justify-between items-center bg-slate-950 shrink-0">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Paperclip className="h-4 w-4 text-brand-cyan" />
                  Visualizar Imagens do Serviço ({parsedImgs.length})
                </h3>
                <button
                  onClick={() => setSelectedImage(null)}
                  className="p-1 hover:bg-slate-800 text-slate-400 hover:text-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-3.5 md:p-6 bg-slate-950 max-h-[75dvh] md:max-h-[75vh] overflow-y-auto space-y-4">
                <div className={`grid gap-3 md:gap-4 ${parsedImgs.length === 1 ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"}`}>
                  {(Array.isArray(parsedImgs) ? parsedImgs : []).map((imgUrl, idx) => (
                    <div key={idx} className="relative group border border-slate-800 rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center p-2 min-h-[200px] md:min-h-[250px]">
                      <img
                        src={imgUrl}
                        alt={`Anexo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="max-h-[50dvh] md:max-h-[50vh] object-contain rounded"
                      />
                      <div className="absolute bottom-2 left-2 bg-slate-950/70 backdrop-blur-sm py-1 px-2.5 rounded-lg text-[10px] font-mono text-slate-300">
                        Imagem #{idx + 1}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Pay & Settle Outstanding Balance Modal (DAR BAIXA) */}
      {quickPaySale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 md:p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in">
          <div className="relative max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl max-h-[92dvh] overflow-y-auto">
            {/* Modal Header */}
            <div className="p-3.5 md:p-4 border-b border-slate-800 flex justify-between items-center bg-slate-950">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Coins className="h-5 w-5 text-emerald-450 animate-bounce" />
                <span>
                  {(quickPaySale.balanceDue || 0) <= 0.001
                    ? "Confirmar Entrega & Custo Extra"
                    : "Registrar Retirada & Dar Baixa"}
                </span>
              </h3>
              <button
                onClick={() => { setQuickPaySale(null); setPaySuccessMsg(null); }}
                className="p-1 hover:bg-slate-800 text-slate-400 hover:text-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {paySuccessMsg ? (
              /* Success message block status */
              <div className="p-4 md:p-6 space-y-5 md:space-y-6 text-center">
                <div className="mx-auto h-12 w-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Check className="h-6 w-6" />
                </div>
                <div className="space-y-2">
                  <h4 className="text-base font-bold text-white">
                    {(quickPaySale.balanceDue || 0) <= 0.001 && paySuccessMsg.includes("Entrega")
                      ? "Entrega Confirmada!"
                      : "Baixa Registrada com Sucesso!"}
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">{paySuccessMsg}</p>
                </div>

                <div className="flex flex-col md:flex-row gap-2.5 pt-2 justify-center">
                  <button
                    onClick={() => {
                      if (quickPaySale) {
                        const current = localSales.find(s => s.id === quickPaySale.id) || quickPaySale;
                        handleShareWhatsApp(current);
                      }
                    }}
                    className="flex items-center justify-center gap-2 px-4 py-2 border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    <svg className="h-4 w-4 fill-current text-emerald-450" viewBox="0 0 24 24">
                      <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.32 1.448 5.148 1.451h-.001c5.45-.002 9.88-4.416 9.884-9.84a9.75 9.75 0 0 0-2.882-6.956 9.773 9.773 0 0 0-6.968-2.891c-5.462 0-9.897 4.417-9.901 9.844a9.78 9.78 0 0 0 1.47 5.006l-.995 3.634 3.74-.984zm11.166-7.531c-.301-.15-1.78-.876-2.056-.976-.275-.1-.475-.15-.675.15-.199.3-.775.976-.95 1.176-.175.2-.35.225-.65.075-.301-.15-1.267-.467-2.414-1.485-.893-.795-1.495-1.778-1.671-2.078-.175-.3-.018-.462.13-.61.135-.133.301-.35.451-.524.15-.175.2-.3.3-.5.1-.2.05-.375-.025-.526-.075-.15-.675-1.625-.925-2.225-.244-.588-.493-.508-.675-.517-.175-.008-.375-.01-.575-.01-.2 0-.525.075-.8.376-.275.3-1.05 1.026-1.05 2.5 0 1.475 1.075 2.9 1.225 3.1.15.2 2.11 3.224 5.112 4.521.714.309 1.272.494 1.707.632.716.228 1.368.196 1.883.119.574-.086 1.78-.726 2.03-1.426.25-.7.25-1.299.175-1.424-.075-.125-.275-.199-.575-.35z"/>
                    </svg>
                    <span>Enviar no Whats</span>
                  </button>

                  <button
                    onClick={() => {
                      if (quickPaySale) {
                        const current = localSales.find(s => s.id === quickPaySale.id) || quickPaySale;
                        handleDownloadPDF(current);
                      }
                    }}
                    className="flex items-center justify-center gap-2 px-4 py-2 border border-slate-800 bg-slate-950 hover:bg-slate-850 text-slate-350 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    <FileDown className="h-4 w-4" />
                    <span>Reimprimir (PDF)</span>
                  </button>
                  
                  <button
                    onClick={() => { setQuickPaySale(null); setPaySuccessMsg(null); }}
                    className="px-4 py-2 bg-brand-cyan/20 hover:bg-brand-cyan/35 text-brand-cyan rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmQuickPay} className="p-5 space-y-4">
                {/* Sale overview */}
                <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-850 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400 text-[11px] uppercase tracking-wider">Cliente</span>
                    <strong className="text-white text-xs">{quickPaySale.clientName}</strong>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400 text-[11px] uppercase tracking-wider">Contato</span>
                    <span className="text-slate-300 text-xs font-mono">{quickPaySale.clientPhone}</span>
                  </div>
                  <div className="flex justify-between items-center border-t border-slate-850/60 pt-2 mt-1">
                    <span className="text-slate-400 text-[11px] uppercase tracking-wider">Valor total</span>
                    <span className="text-slate-300 text-xs font-mono">{formatBRL(quickPaySale.totalValue)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400 text-[11px] uppercase tracking-wider">Já pago (Sinal)</span>
                    <span className="text-emerald-450 text-xs font-mono font-bold">{formatBRL(quickPaySale.downPayment)}</span>
                  </div>
                </div>

                {(quickPaySale.balanceDue || 0) > 0.001 ? (
                  <>
                    {/* Balance indicators card */}
                    <div className="py-2.5 px-4 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 text-yellow-500 shrink-0" />
                        <div>
                          <h4 className="text-[11px] font-bold text-yellow-400 uppercase tracking-wide">Saldo devedor restante</h4>
                          <p className="text-[10px] text-slate-400">Total a acertar na retirada</p>
                        </div>
                      </div>
                      <span className="text-lg font-extrabold font-mono text-yellow-500 tracking-tight">
                        {formatBRL(quickPaySale.balanceDue)}
                      </span>
                    </div>

                    {/* Input form */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-300 uppercase tracking-widest block">
                        Valor Recebido Hoje (R$)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-slate-500 font-mono text-xs font-bold">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          required
                          min="0.01"
                          max={(quickPaySale.balanceDue + 10000).toString()}
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 pl-9 pr-24 text-xs font-mono font-bold text-white focus:outline-none focus:border-brand-cyan transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setPayAmount(quickPaySale.balanceDue.toFixed(2))}
                          className="absolute right-2 top-1.5 px-2 py-1 rounded bg-yellow-500 text-slate-950 font-bold text-[9px] hover:bg-yellow-400 transition-colors uppercase cursor-pointer"
                        >
                          Quitar Tudo
                        </button>
                      </div>
                    </div>

                    {/* Forma de Pagamento Recebida Hoje */}
                    <div className="text-left space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-300 uppercase tracking-widest block">
                        Meio de Recebimento
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['dinheiro', 'pix', 'cartão'] as const).map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPayMethod(method)}
                            className={`py-2 px-3 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                              payMethod === method
                                ? "bg-brand-cyan/15 border-brand-cyan text-brand-cyan shadow-sm shadow-brand-cyan/20"
                                : "bg-slate-950 border-slate-850 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                            }`}
                          >
                            {method}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Options / Updates */}
                    <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-850/60">
                      <label className="flex items-center gap-2.5 text-slate-300 text-xs cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={updateDateToToday}
                          onChange={(e) => setUpdateDateToToday(e.target.checked)}
                          className="h-4 w-4 rounded bg-slate-950 border-slate-850 text-brand-cyan focus:ring-brand-cyan cursor-pointer"
                        />
                        <div className="space-y-0.5">
                          <span className="font-bold">Lançar data de hoje</span>
                          <p className="text-[10px] text-slate-400 font-mono">
                            Insere esta venda no caixa de hoje ({new Date().toLocaleDateString("pt-BR")})
                          </p>
                        </div>
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="py-2.5 px-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5">
                    <PackageCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                    <div>
                      <h4 className="text-[11px] font-bold text-emerald-300 uppercase tracking-wide">Pedido já quitado</h4>
                      <p className="text-[10px] text-slate-400">Confirme a entrega do material e informe abaixo se houve custo extra absorvido pela loja.</p>
                    </div>
                  </div>
                )}

                {/* Custo Extra / Gasto Adicional na Entrega (Interno) */}
                {(() => {
                  const existingExtra = Math.max(0, Number(quickPaySale.extraCost) || 0);
                  const preview = resolveQuickPayExtraCost(quickPaySale);
                  return (
                    <div className="p-3 bg-amber-950/15 border border-amber-500/30 rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10.5px] font-bold text-amber-300 uppercase tracking-wider">
                          CUSTO EXTRA / GASTO ADICIONAL NA ENTREGA (R$)
                        </label>
                        {existingExtra > 0 && (
                          <span className="text-[9px] font-mono text-amber-300/90 bg-amber-500/10 border border-amber-500/25 px-1.5 py-0.5 rounded">
                            Antes: {formatBRL(existingExtra)}
                          </span>
                        )}
                      </div>
                      <div className={`grid ${existingExtra > 0 ? "grid-cols-2" : "grid-cols-1"} gap-2`}>
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-[10px] font-mono font-bold text-amber-400/80">R$</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0,00"
                            value={quickPayExtraCostInput}
                            onChange={(e) => setQuickPayExtraCostInput(e.target.value)}
                            className="w-full bg-slate-950 border border-amber-500/30 rounded-lg py-1.5 pl-8 pr-2.5 text-xs font-mono font-bold text-amber-200 focus:outline-none focus:border-amber-400"
                          />
                        </div>
                        {existingExtra > 0 && (
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-[10px] font-mono font-bold text-rose-400/90">+ R$</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="Somar novo"
                              value={quickPayAdditionalCostInput}
                              onChange={(e) => setQuickPayAdditionalCostInput(e.target.value)}
                              className="w-full bg-slate-950 border border-rose-500/30 rounded-lg py-1.5 pl-10 pr-2.5 text-xs font-mono font-bold text-rose-200 focus:outline-none focus:border-rose-400"
                              title="Digite apenas o novo gasto na entrega para somar ao custo extra anterior"
                            />
                          </div>
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Motivo opcional (Ex: Arte, terceirizado, material extra...)"
                        value={quickPayExtraReason}
                        onChange={(e) => setQuickPayExtraReason(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
                      />
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-0.5">
                        <span>Custo total: <strong className="text-red-400">{formatBRL(preview.finalOperationCost)}</strong></span>
                        <span>Lucro real: <strong className={preview.updatedNetProfit >= 0 ? "text-brand-cyan" : "text-rose-400"}>{formatBRL(preview.updatedNetProfit)}</strong></span>
                      </div>
                    </div>
                  );
                })()}

                {/* Action buttons */}
                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setQuickPaySale(null)}
                    className="flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-xs font-bold text-white transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/40"
                  >
                    <Check className="h-4 w-4" />
                    <span>{(quickPaySale.balanceDue || 0) <= 0.001 ? "Confirmar Entrega" : "Confirmar Baixa"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Visual confirmation dialog for deleting a standard sale */}
      <AnimatePresence>
        {saleToDelete && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[110] p-2.5 md:p-4 font-sans">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-card border border-slate-800 p-4 md:p-6 rounded-2xl space-y-4 md:space-y-6 shadow-2xl text-left max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3 bg-red-950/60 text-red-400 rounded-xl border border-red-900/30">
                  <Trash2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Confirmar Exclusão de Venda</h3>
                  <p className="text-xs text-slate-400 mt-1">Essa operação excluirá permanentemente o registro da venda de forma definitiva.</p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-950 border border-slate-850 rounded-xl space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-500 font-mono text-[10px] block uppercase">CLIENTE:</span>
                  <span className="text-slate-200 font-bold text-sm">{saleToDelete.clientName.toUpperCase()}</span>
                </div>
                <div className="flex justify-between items-center pt-1.5 border-t border-slate-900">
                  <div>
                    <span className="text-slate-500 font-mono text-[10px] block uppercase">TOTAL:</span>
                    <span className="text-slate-300 font-mono font-bold">{formatBRL(saleToDelete.totalValue)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-mono text-[10px] block uppercase">PAGO:</span>
                    <span className="text-emerald-450 font-mono font-bold">{formatBRL(saleToDelete.downPayment)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={isDeletingSale}
                  onClick={() => setSaleToDelete(null)}
                  className="flex-grow py-2.5 border border-slate-800 text-slate-300 hover:bg-slate-900 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeletingSale}
                  onClick={async () => {
                    if (isDeletingSale) return;
                    setIsDeletingSale(true);
                    try {
                      await onDeleteSale(saleToDelete.id);
                    } finally {
                      setIsDeletingSale(false);
                      setSaleToDelete(null);
                    }
                  }}
                  className="flex-grow py-2.5 bg-gradient-to-r from-red-500 to-red-650 hover:from-red-650 text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-red-500/10 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{isDeletingSale ? "Excluindo..." : "Excluir Registro"}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Visual confirmation dialog for deleting a budget */}
      <AnimatePresence>
        {budgetToDelete && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[110] p-2.5 md:p-4 font-sans">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-card border border-slate-800 p-4 md:p-6 rounded-2xl space-y-4 md:space-y-6 shadow-2xl text-left max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3 bg-red-950/60 text-red-400 rounded-xl border border-red-900/30">
                  <Trash2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Confirmar Exclusão de Orçamento</h3>
                  <p className="text-xs text-slate-400 mt-1">Deseja realmente remover o registro deste orçamento? Esta operação não pode ser desfeita.</p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-950 border border-slate-850 rounded-xl space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-500 font-mono text-[10px] block uppercase">CLIENTE COM ORÇAMENTO:</span>
                  <span className="text-slate-200 font-bold text-sm">{budgetToDelete.clientName.toUpperCase()}</span>
                </div>
                <div className="pt-1.5 border-t border-slate-900">
                  <span className="text-slate-500 font-mono text-[10px] block uppercase">VALOR ESTIMADO:</span>
                  <span className="text-brand-cyan font-mono font-bold">{formatBRL(budgetToDelete.totalValue)}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setBudgetToDelete(null)}
                  className="flex-grow py-2.5 border border-slate-800 text-slate-300 hover:bg-slate-900 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onDeleteBudget) {
                      onDeleteBudget(budgetToDelete.id);
                    }
                    setBudgetToDelete(null);
                  }}
                  className="flex-grow py-2.5 bg-gradient-to-r from-red-500 to-red-650 hover:from-red-600 text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-red-500/10 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Visual confirmation dialog for executing/promoting a budget to a sale */}
      <AnimatePresence>
        {budgetToExecute && (() => {
          const parsedExecuteDown = Math.max(
            0,
            Number(String(executeDownPaymentInput || "0").replace(",", ".")) || 0
          );
          const liveSinalPago = Number(Math.min(budgetToExecute.totalValue, parsedExecuteDown).toFixed(2));
          const liveAReceber = Number(Math.max(0, budgetToExecute.totalValue - liveSinalPago).toFixed(2));

          return (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[110] p-2.5 md:p-4 font-sans">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-brand-card border border-slate-800 p-4 md:p-6 rounded-2xl space-y-4 md:space-y-5 shadow-2xl text-left max-h-[92dvh] overflow-y-auto"
            >
              <div className="flex items-start gap-3.5 border-b border-slate-850 pb-4">
                <div className="p-3 bg-emerald-950/80 text-emerald-400 rounded-xl border border-emerald-800/40">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Autorizar e Converter em Venda</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Este orçamento será aprovado e inserido oficialmente no histórico de vendas e no faturamento do caixa.
                  </p>
                </div>
              </div>

              {/* Customer & Items Details */}
              <div className="p-3.5 bg-slate-950 border border-slate-850 rounded-xl space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <div>
                    <span className="text-slate-500 font-mono text-[10px] block uppercase font-bold">CLIENTE:</span>
                    <span className="text-slate-200 font-bold text-sm">{budgetToExecute.clientName.toUpperCase()}</span>
                  </div>
                  {budgetToExecute.clientPhone && (
                    <div className="text-right">
                      <span className="text-slate-500 font-mono text-[10px] block uppercase font-bold">CONTATO:</span>
                      <span className="text-slate-300 font-mono text-xs">{budgetToExecute.clientPhone}</span>
                    </div>
                  )}
                </div>

                {/* Items preview list */}
                {budgetToExecute.items && budgetToExecute.items.length > 0 && (
                  <div className="pt-2 border-t border-slate-900">
                    <span className="text-slate-500 font-mono text-[10px] block uppercase font-bold mb-1">
                      ITENS DO ORÇAMENTO ({budgetToExecute.items.length}):
                    </span>
                    <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                      {(Array.isArray(budgetToExecute.items) ? budgetToExecute.items : []).map((item, idx) => (
                        <div key={idx} className="flex justify-between items-center text-[11px] bg-slate-900/60 px-2 py-1 rounded border border-slate-850/50">
                          <span className="text-slate-300 font-medium truncate max-w-[240px]">
                            {item.quantity}x {item.description}
                          </span>
                          <span className="text-slate-200 font-mono font-bold">
                            {formatBRL(item.totalValue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Financial overview (real-time recalculated) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-slate-900 font-mono text-xs">
                  <div>
                    <span className="text-slate-500 text-[10px] block font-bold">VALOR TOTAL:</span>
                    <span className="text-brand-cyan font-bold text-sm">{formatBRL(budgetToExecute.totalValue)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block font-bold">SINAL PAGO:</span>
                    <span className="text-emerald-400 font-bold text-sm">{formatBRL(liveSinalPago)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block font-bold">A RECEBER:</span>
                    <span className="text-amber-400 font-bold text-sm">{formatBRL(liveAReceber)}</span>
                  </div>
                </div>

                {/* SINAL / ENTRADA RECEBIDA (R$) + Pagar Total (100%) */}
                <div className="pt-2 border-t border-slate-900 space-y-2">
                  <label className="text-emerald-400 text-[11px] font-bold uppercase tracking-wider block">
                    SINAL / ENTRADA RECEBIDA (R$)
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-xs font-mono text-emerald-500/80">
                        R$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0,00"
                        value={executeDownPaymentInput}
                        onChange={(e) => setExecuteDownPaymentInput(e.target.value.replace(",", "."))}
                        className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500 rounded-lg py-2 pl-9 pr-3 text-sm font-mono font-bold text-emerald-300 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setExecuteDownPaymentInput(Number(budgetToExecute.totalValue || 0).toFixed(2))}
                      className="px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/50 text-emerald-300 font-bold text-[11px] uppercase tracking-wider transition-all cursor-pointer shrink-0"
                    >
                      Pagar Total (100%)
                    </button>
                  </div>
                </div>

                {/* Seletor Rápido de Forma de Pagamento */}
                <div className="pt-1 space-y-1.5">
                  <label className="text-slate-400 text-[11px] font-bold uppercase tracking-wider block">
                    Forma de Pagamento:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {([
                      { id: 'dinheiro', label: 'DINHEIRO', icon: '💵' },
                      { id: 'débito', label: 'DÉBITO', icon: '💳' },
                      { id: 'crédito', label: 'CRÉDITO', icon: '💳' },
                      { id: 'pix', label: 'PIX', icon: '🌀' },
                    ] as const).map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setExecutePaymentMethod(pm.id)}
                        className={`py-2 px-2 rounded-lg border text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          executePaymentMethod === pm.id
                            ? "bg-brand-cyan/15 border-brand-cyan text-brand-cyan shadow-sm shadow-brand-cyan/20"
                            : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                        }`}
                      >
                        <span>{pm.icon}</span>
                        <span>{pm.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date selection option */}
                <div className="pt-2 border-t border-slate-900">
                  <label className="text-slate-400 text-[11px] font-bold block mb-1.5">
                    Data da Venda Oficial:
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setExecuteSaleDateOption("today")}
                      className={`p-2 rounded-lg border text-left text-xs transition-all cursor-pointer ${
                        executeSaleDateOption === "today"
                          ? "bg-emerald-950/40 border-emerald-500/50 text-white font-bold"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <div className={`h-2.5 w-2.5 rounded-full ${executeSaleDateOption === "today" ? "bg-emerald-400" : "bg-slate-700"}`} />
                        <span>Data de Hoje ({formatDate(new Date().toISOString())})</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExecuteSaleDateOption("original")}
                      className={`p-2 rounded-lg border text-left text-xs transition-all cursor-pointer ${
                        executeSaleDateOption === "original"
                          ? "bg-emerald-950/40 border-emerald-500/50 text-white font-bold"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <div className={`h-2.5 w-2.5 rounded-full ${executeSaleDateOption === "original" ? "bg-emerald-400" : "bg-slate-700"}`} />
                        <span>Data do Orçamento ({formatDate(budgetToExecute.date)})</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 md:gap-3">
                <button
                  type="button"
                  onClick={() => setBudgetToExecute(null)}
                  className="flex-grow py-2.5 border border-slate-800 text-slate-300 hover:bg-slate-900 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onExecuteBudget) {
                      const officialDate =
                        executeSaleDateOption === "today"
                          ? new Date().toISOString()
                          : budgetToExecute.date;
                      const updatedBudgetToSave: Sale = {
                        ...budgetToExecute,
                        date: officialDate,
                        downPayment: liveSinalPago,
                        balanceDue: liveAReceber,
                        paymentMethod: executePaymentMethod,
                        payments: liveSinalPago > 0
                          ? [{
                              id: Math.random().toString(36).substring(2, 9).toUpperCase(),
                              amount: liveSinalPago,
                              date: officialDate,
                              method: executePaymentMethod,
                            }]
                          : [],
                      };
                      onExecuteBudget(updatedBudgetToSave);
                    }
                    setBudgetToExecute(null);
                  }}
                  className="flex-grow py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-emerald-500/20 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  <span>Confirmar e Faturar Venda</span>
                </button>
              </div>
            </motion.div>
          </div>
          );
        })()}
      </AnimatePresence>

      {/* Custom dialog alert warning for overpaid situations in Quick Pay */}
      <AnimatePresence>
        {overpaidWarningInfo && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[120] p-2.5 md:p-4 font-sans">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-card border border-slate-800 p-4 md:p-6 rounded-2xl space-y-4 md:space-y-6 shadow-2xl text-left max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3 bg-amber-950/60 text-amber-400 rounded-xl border border-amber-900/30">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Alerta de Valor Excedente!</h3>
                  <p className="text-xs text-slate-400 mt-1">O valor informado excede o saldo devedor restante do cliente.</p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-950 border border-slate-850 rounded-xl space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-500 font-mono text-[10px] block font-semibold">CLIENTE:</span>
                  <span className="text-slate-200 font-bold">{overpaidWarningInfo.quickPaySale.clientName.toUpperCase()}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-900 font-mono text-xs">
                  <div>
                    <span className="text-slate-500 text-[10px] block font-semibold">SALDO RESTANTE:</span>
                    <span className="text-amber-400 font-bold">{formatBRL(overpaidWarningInfo.quickPaySale.balanceDue)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block font-semibold">DIGITADO AGORA:</span>
                    <span className="text-emerald-450 font-bold">{formatBRL(overpaidWarningInfo.amountPaidNow)}</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 pt-1.5 border-t border-slate-900 font-sans leading-relaxed">
                  O valor de <strong>{formatBRL(overpaidWarningInfo.amountPaidNow)}</strong> registrará uma baixa maior do que o saldo devedor restante de <strong>{formatBRL(overpaidWarningInfo.quickPaySale.balanceDue)}</strong>. Deseja realizar a baixa com este valor e prosseguir de qualquer forma?
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setOverpaidWarningInfo(null)}
                  className="flex-grow py-2.5 border border-slate-800 text-slate-300 hover:bg-slate-900 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  Reajustar Valor
                </button>
                <button
                  type="button"
                  onClick={overpaidWarningInfo.callback}
                  className="flex-grow py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-emerald-500/10 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  <span>Sim, Prosseguir</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
