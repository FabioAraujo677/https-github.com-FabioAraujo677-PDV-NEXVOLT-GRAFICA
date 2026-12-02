import React, { useState, useEffect } from "react";
import { ShieldAlert, KeyRound, AlertCircle, X, RefreshCw, Mail } from "lucide-react";
import { User } from "../types";
import {
  isSuperDbConfigured,
  dbGetUsers,
  resolveCompanyId,
  getAuthenticatedOwnerUserId,
  parseJsonResponseSafe,
  sanitizeApiErrorMessage
} from "../superdb";
import { motion } from "motion/react";

interface AdminUnlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  currentUser: User | null;
  message?: string;
}

export function AdminUnlockModal({
  isOpen,
  onClose,
  onSuccess,
  currentUser,
  message = "Esta operação ou área exige autorização do Administrador."
}: AdminUnlockModalProps) {
  const [password, setPassword] = useState("");
  const [adminIdentifier, setAdminIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);
  const [selectedAdminId, setSelectedAdminId] = useState<string>("");

  useEffect(() => {
    if (isOpen) {
      setPassword("");
      setAdminIdentifier("");
      setError(null);
      loadAdministrators();
    }
  }, [isOpen]);

  const loadAdministrators = async () => {
    setLoading(true);
    const activeCompanyId = resolveCompanyId(currentUser);
    const ownerId = getAuthenticatedOwnerUserId(currentUser) || currentUser?.owner_id || currentUser?.id || "";
    let allUsers: User[] = [];

    if (activeCompanyId || ownerId) {
      try {
        const res = await fetch(
          `/api/sub-users?ownerId=${encodeURIComponent(ownerId)}&companyId=${encodeURIComponent(activeCompanyId || ownerId)}`
        );
        if (res.ok) {
          const json = await res.json();
          if (json?.success && Array.isArray(json.users)) {
            allUsers = json.users;
          }
        }
      } catch {}
    }

    if (allUsers.length === 0 && isSuperDbConfigured() && (activeCompanyId || currentUser?.id)) {
      try {
        const dbUsers = await dbGetUsers(activeCompanyId || currentUser?.id);
        if (Array.isArray(dbUsers) && dbUsers.length > 0) {
          allUsers = dbUsers;
        }
      } catch (err) {
        console.warn("Could not load users database for unlock:", err);
      }
    }

    if (allUsers.length === 0) {
      try {
        const saved = localStorage.getItem("NUCLEO_USERS");
        if (saved) {
          const parsed = JSON.parse(saved);
          allUsers = Array.isArray(parsed) ? parsed : [];
        }
      } catch {}
    }

    const admins = allUsers.filter((u) => {
      const sameCompany = !activeCompanyId || !u.company_id || u.company_id === activeCompanyId;
      if (!sameCompany) return false;
      const isRoleAdmin =
        u.is_admin === true ||
        u.role === "administrador" ||
        u.role === "admin" ||
        u.role === "master";
      const hasNoOwnerId = !u.owner_id || u.owner_id.trim() === "" || u.owner_id === u.id;
      const isAttendantsOwner = ownerId ? u.id === ownerId : false;
      return isRoleAdmin || hasNoOwnerId || isAttendantsOwner;
    });

    setAdminUsers(admins);

    if (ownerId) {
      const match = admins.find((a) => a.id === ownerId);
      if (match) {
        setSelectedAdminId(match.id);
      } else if (admins.length > 0) {
        setSelectedAdminId(admins[0].id);
      } else {
        setSelectedAdminId("");
      }
    } else if (admins.length > 0) {
      setSelectedAdminId(admins[0].id);
    } else {
      setSelectedAdminId("");
    }
    setLoading(false);
  };

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError("Por favor, preencha a senha do Administrador.");
      return;
    }

    const selectedAdmin = adminUsers.find((a) => a.id === selectedAdminId);
    const identifier = (
      selectedAdmin?.email ||
      selectedAdmin?.username ||
      adminIdentifier
    ).trim();

    if (!identifier) {
      setError("Informe o e-mail do Administrador responsável.");
      return;
    }

    setVerifying(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usernameOrEmail: identifier,
          password
        })
      });
      const parsed = await parseJsonResponseSafe(response, "Erro ao validar autorização do Administrador.");
      const data = parsed.data || {};
      if (!response.ok || !data?.user) {
        setError(
          sanitizeApiErrorMessage(
            data.error || data.message,
            response.status,
            "Senha incorreta de Administrador."
          )
        );
        return;
      }

      const authUser = data.user as User;
      const isAuthUserAdmin =
        authUser.is_admin === true ||
        authUser.role === "administrador" ||
        authUser.role === "admin" ||
        authUser.role === "master" ||
        !authUser.owner_id ||
        authUser.owner_id === authUser.id;

      if (!isAuthUserAdmin) {
        setError("A conta informada não possui perfil de Administrador.");
        return;
      }

      const currentCompanyId = resolveCompanyId(currentUser);
      const authCompanyId = resolveCompanyId(authUser);
      const isMaster = authUser.role === "master" || authUser.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";

      if (!isMaster && currentCompanyId && authCompanyId && currentCompanyId !== authCompanyId) {
        setError("Este Administrador pertence a outra empresa.");
        return;
      }

      setPassword("");
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(sanitizeApiErrorMessage(err?.message, undefined, "Falha de conexão ao autorizar Administrador."));
    } finally {
      setVerifying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center z-[200] p-2.5 md:p-4 animate-fade-in">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-md bg-brand-card border border-slate-800 p-4 md:p-6 rounded-2xl space-y-4 md:space-y-5 shadow-2xl relative select-none max-h-[92dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-all"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3.5">
          <div className="p-3 bg-brand-magenta/10 text-brand-magenta rounded-xl border border-brand-magenta/25 shrink-0">
            <ShieldAlert className="h-6 w-6 text-brand-magenta" />
          </div>
          <div>
            <h3 className="font-bold text-white text-base">Autorização Requerida</h3>
            <p className="text-xs text-slate-450 mt-1">{message}</p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-405 font-medium text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleAuthorize} className="space-y-4">
          {/* Admin Account Selection */}
          <div className="space-y-1.5">
            <label className="block text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
              Administrador Responsável
            </label>
            {loading ? (
              <div className="w-full bg-slate-950 border border-slate-850 rounded-xl py-2.5 px-3 outline-none text-slate-100 text-xs flex items-center gap-2">
                <RefreshCw className="h-3 w-3 animate-spin text-brand-magenta" />
                <span>Carregando administradores...</span>
              </div>
            ) : adminUsers.length > 0 ? (
              <select
                value={selectedAdminId}
                onChange={(e) => setSelectedAdminId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-850 focus:border-brand-magenta rounded-xl py-2.5 px-3 outline-none text-slate-105 text-xs transition-all font-bold"
              >
                {adminUsers.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.email || `@${a.username}`})
                  </option>
                ))}
              </select>
            ) : (
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
                  <Mail className="h-4 w-4 text-slate-500" />
                </span>
                <input
                  type="email"
                  required
                  value={adminIdentifier}
                  onChange={(e) => setAdminIdentifier(e.target.value)}
                  placeholder="E-mail do Administrador da gráfica"
                  className="w-full bg-slate-950 font-medium text-slate-100 placeholder-slate-650 text-xs border border-slate-850 rounded-xl py-2.5 pl-10 pr-4 outline-none focus:border-brand-magenta transition-colors"
                />
              </div>
            )}
          </div>

          {/* Admin Password */}
          <div className="space-y-1.5">
            <label className="block text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
              Senha do Administrador
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
                <KeyRound className="h-4 w-4 text-slate-500" />
              </span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Insira a senha do administrador"
                className="w-full bg-slate-950 font-medium text-slate-100 placeholder-slate-650 text-sm border border-slate-850 rounded-xl py-2.5 pl-10 pr-4 outline-none focus:border-brand-magenta transition-colors font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse md:flex-row gap-2.5 md:gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={verifying}
              className="flex-1 py-2.5 border border-slate-800 text-slate-300 hover:bg-slate-900 rounded-xl font-bold text-xs transition-all disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={verifying || loading}
              className="flex-1 py-2.5 bg-brand-magenta hover:brightness-110 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-brand-magenta/20 flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {verifying ? (
                <RefreshCw className="h-4 w-4 text-white shrink-0 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4 text-white shrink-0" />
              )}
              <span>{verifying ? "Verificando..." : "Autorizar Entrada"}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
