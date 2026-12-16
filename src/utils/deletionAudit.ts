import { DeletionAuditRecord } from "../types";
import { getSuperdb, isSuperDbConfigured, resolveCompanyId, getAuthenticatedOwnerUserId, isMissingColumnError } from "../superdb";
import { sanitizeRecordForDb } from "./sanitize";

const LOCAL_STORAGE_KEY_PREFIX = "NUCLEO_DELETION_AUDIT_LOG_";

function getAuditScopeId(ownerId: string): string {
  return resolveCompanyId(ownerId) || ownerId;
}

export function getLocalDeletionAuditRecords(ownerId: string): DeletionAuditRecord[] {
  try {
    if (!ownerId) return [];
    const scopeId = getAuditScopeId(ownerId);
    const key = `${LOCAL_STORAGE_KEY_PREFIX}${scopeId}`;
    const raw = localStorage.getItem(key) || (scopeId !== ownerId ? localStorage.getItem(`${LOCAL_STORAGE_KEY_PREFIX}${ownerId}`) : null);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (err) {
    console.error("Erro ao ler registros locais de exclusão:", err);
    return [];
  }
}

export function saveLocalDeletionAuditRecord(record: DeletionAuditRecord, ownerId: string): DeletionAuditRecord[] {
  try {
    if (!ownerId) return [];
    const scopeId = getAuditScopeId(ownerId);
    const current = getLocalDeletionAuditRecords(ownerId);
    const updated = [record, ...current.filter(r => r.id !== record.id)];
    localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${scopeId}`, JSON.stringify(updated));

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("deletion-audit-updated", { detail: updated }));
    }

    if (isSuperDbConfigured() && ownerId) {
      syncDeletionAuditToSuperDB(ownerId, updated).catch(err => {
        console.warn("Notice: Failed background sync of deletion audit to SuperDB:", err);
      });
    }

    return updated;
  } catch (err) {
    console.error("Erro ao salvar registro de exclusão:", err);
    return [];
  }
}

export function clearLocalDeletionAuditRecords(ownerId: string): void {
  try {
    if (!ownerId) return;
    const scopeId = getAuditScopeId(ownerId);
    localStorage.removeItem(`${LOCAL_STORAGE_KEY_PREFIX}${scopeId}`);
    if (scopeId !== ownerId) {
      localStorage.removeItem(`${LOCAL_STORAGE_KEY_PREFIX}${ownerId}`);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("deletion-audit-updated", { detail: [] }));
    }
    if (isSuperDbConfigured() && ownerId) {
      syncDeletionAuditToSuperDB(ownerId, []).catch(console.warn);
    }
  } catch (err) {
    console.error("Erro ao limpar registros de exclusão:", err);
  }
}

export async function syncDeletionAuditToSuperDB(ownerId: string, records: DeletionAuditRecord[]): Promise<boolean> {
  const superdb = getSuperdb();
  if (!superdb || !ownerId) return false;
  const companyId = getAuditScopeId(ownerId);
  const authOwnerId = getAuthenticatedOwnerUserId(ownerId) || ownerId;

  try {
    const rowId = `deletion_audit_log_${companyId}`;
    const payload: any = sanitizeRecordForDb({
      id: rowId,
      user_id: authOwnerId,
      company_id: companyId,
      client_name: "DELETION_AUDIT_LOG",
      client_phone: "AUDIT",
      items: records,
      date: new Date().toISOString()
    });
    let { error } = await superdb.from("sales").upsert(payload);
    if (error && isMissingColumnError(error, "company_id")) {
      const { company_id: _omit, ...fallbackPayload } = payload;
      const retry = await superdb.from("sales").upsert(fallbackPayload);
      error = retry.error;
    }

    if (error) {
      console.warn("Notice syncing deletion audit to SuperDB:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("SuperDB deletion audit upsert notice:", err);
    return false;
  }
}

export async function fetchDeletionAuditFromSuperDB(ownerId: string): Promise<DeletionAuditRecord[]> {
  const superdb = getSuperdb();
  if (!superdb || !ownerId) return getLocalDeletionAuditRecords(ownerId);
  const companyId = getAuditScopeId(ownerId);
  const authOwnerId = getAuthenticatedOwnerUserId(ownerId) || ownerId;

  try {
    const rowId = `deletion_audit_log_${companyId}`;
    let { data, error } = await superdb
      .from("sales")
      .select("items")
      .eq("id", rowId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await superdb
        .from("sales")
        .select("items")
        .eq("id", rowId)
        .eq("user_id", authOwnerId)
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.warn("Notice fetching deletion audit from SuperDB:", error.message);
      return getLocalDeletionAuditRecords(ownerId);
    }

    if (data?.items && Array.isArray(data.items)) {
      const remoteRecords: DeletionAuditRecord[] = data.items;
      const localRecords = getLocalDeletionAuditRecords(ownerId);

      const map = new Map<string, DeletionAuditRecord>();
      remoteRecords.forEach(r => map.set(r.id, r));
      localRecords.forEach(r => map.set(r.id, r));

      const merged = Array.from(map.values()).sort(
        (a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime()
      );

      localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${companyId}`, JSON.stringify(merged));
      return merged;
    }

    return getLocalDeletionAuditRecords(ownerId);
  } catch (err) {
    console.warn("Error fetching remote deletion audit:", err);
    return getLocalDeletionAuditRecords(ownerId);
  }
}
