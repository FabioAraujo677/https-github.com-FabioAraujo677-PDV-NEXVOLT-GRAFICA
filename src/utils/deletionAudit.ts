import { DeletionAuditRecord } from "../types";
import { getSupabase, isSupabaseConfigured, resolveCompanyId, isMissingColumnError } from "../supabase";

const LOCAL_STORAGE_KEY_PREFIX = "NUCLEO_DELETION_AUDIT_LOG_";

export function getLocalDeletionAuditRecords(ownerId: string): DeletionAuditRecord[] {
  try {
    if (!ownerId) return [];
    const key = `${LOCAL_STORAGE_KEY_PREFIX}${ownerId}`;
    const raw = localStorage.getItem(key);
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
    const current = getLocalDeletionAuditRecords(ownerId);
    const updated = [record, ...current.filter(r => r.id !== record.id)];
    localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${ownerId}`, JSON.stringify(updated));

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("deletion-audit-updated", { detail: updated }));
    }

    if (isSupabaseConfigured() && ownerId) {
      syncDeletionAuditToSupabase(ownerId, updated).catch(err => {
        console.warn("Notice: Failed background sync of deletion audit to Supabase:", err);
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
    localStorage.removeItem(`${LOCAL_STORAGE_KEY_PREFIX}${ownerId}`);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("deletion-audit-updated", { detail: [] }));
    }
    if (isSupabaseConfigured() && ownerId) {
      syncDeletionAuditToSupabase(ownerId, []).catch(console.warn);
    }
  } catch (err) {
    console.error("Erro ao limpar registros de exclusão:", err);
  }
}

export async function syncDeletionAuditToSupabase(ownerId: string, records: DeletionAuditRecord[]): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase || !ownerId) return false;
  const companyId = resolveCompanyId(ownerId);

  try {
    const rowId = `deletion_audit_log_${companyId || ownerId}`;
    const payload: any = {
      id: rowId,
      user_id: ownerId,
      company_id: companyId || ownerId,
      client_name: "DELETION_AUDIT_LOG",
      client_phone: "AUDIT",
      items: records,
      date: new Date().toISOString()
    };
    let { error } = await supabase.from("sales").upsert(payload);
    if (error && isMissingColumnError(error, "company_id")) {
      const { company_id: _omit, ...fallbackPayload } = payload;
      const retry = await supabase.from("sales").upsert(fallbackPayload);
      error = retry.error;
    }

    if (error) {
      console.warn("Notice syncing deletion audit to Supabase:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("Supabase deletion audit upsert notice:", err);
    return false;
  }
}

export async function fetchDeletionAuditFromSupabase(ownerId: string): Promise<DeletionAuditRecord[]> {
  const supabase = getSupabase();
  if (!supabase || !ownerId) return getLocalDeletionAuditRecords(ownerId);
  const companyId = resolveCompanyId(ownerId);

  try {
    const rowId = `deletion_audit_log_${companyId || ownerId}`;
    let { data, error } = await supabase
      .from("sales")
      .select("items")
      .eq("id", rowId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await supabase
        .from("sales")
        .select("items")
        .eq("id", `deletion_audit_log_${ownerId}`)
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.warn("Notice fetching deletion audit from Supabase:", error.message);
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

      localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${ownerId}`, JSON.stringify(merged));
      return merged;
    }

    return getLocalDeletionAuditRecords(ownerId);
  } catch (err) {
    console.warn("Error fetching remote deletion audit:", err);
    return getLocalDeletionAuditRecords(ownerId);
  }
}
