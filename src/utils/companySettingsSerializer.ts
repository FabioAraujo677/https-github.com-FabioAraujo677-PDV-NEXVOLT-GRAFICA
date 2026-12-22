import { BusinessHours, CompanyProfile } from "../types";

const WEEKDAY_KEYS: (keyof BusinessHours)[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export function extractSettingsFromBusinessHours(rawBusinessHours: any): {
  cleanBusinessHours: BusinessHours | undefined;
  extractedSettings: Partial<CompanyProfile>;
} {
  if (!rawBusinessHours || typeof rawBusinessHours !== "object") {
    return { cleanBusinessHours: undefined, extractedSettings: {} };
  }

  const sys = rawBusinessHours._systemSettings || {};
  const extractedSettings: Partial<CompanyProfile> = {};

  if (typeof (sys.dailyAutoBackupEnabled ?? rawBusinessHours.dailyAutoBackupEnabled) === "boolean") {
    extractedSettings.dailyAutoBackupEnabled =
      sys.dailyAutoBackupEnabled ?? rawBusinessHours.dailyAutoBackupEnabled;
  }
  if (sys.dailyAutoBackupMode || rawBusinessHours.dailyAutoBackupMode) {
    extractedSettings.dailyAutoBackupMode =
      sys.dailyAutoBackupMode || rawBusinessHours.dailyAutoBackupMode;
  }
  if (sys.dailyAutoBackupTime || rawBusinessHours.dailyAutoBackupTime) {
    extractedSettings.dailyAutoBackupTime =
      sys.dailyAutoBackupTime || rawBusinessHours.dailyAutoBackupTime;
  }
  if (
    typeof (sys.dailyAutoBackupUseClosingTime ?? rawBusinessHours.dailyAutoBackupUseClosingTime) ===
    "boolean"
  ) {
    extractedSettings.dailyAutoBackupUseClosingTime =
      sys.dailyAutoBackupUseClosingTime ?? rawBusinessHours.dailyAutoBackupUseClosingTime;
  }
  if (
    typeof (sys.autoBackupDownloadEnabled ?? rawBusinessHours.autoBackupDownloadEnabled) === "boolean"
  ) {
    extractedSettings.autoBackupDownloadEnabled =
      sys.autoBackupDownloadEnabled ?? rawBusinessHours.autoBackupDownloadEnabled;
  }
  if (
    typeof (sys.cashClosingReminderEnabled ?? rawBusinessHours.cashClosingReminderEnabled) ===
    "boolean"
  ) {
    extractedSettings.cashClosingReminderEnabled =
      sys.cashClosingReminderEnabled ?? rawBusinessHours.cashClosingReminderEnabled;
  }
  if (sys.cashClosingReminderTime || rawBusinessHours.cashClosingReminderTime) {
    extractedSettings.cashClosingReminderTime =
      sys.cashClosingReminderTime || rawBusinessHours.cashClosingReminderTime;
  }
  if (sys.cashClosingReminderMessage || rawBusinessHours.cashClosingReminderMessage) {
    extractedSettings.cashClosingReminderMessage =
      sys.cashClosingReminderMessage || rawBusinessHours.cashClosingReminderMessage;
  }
  if (
    typeof (sys.overduePickupAlertEnabled ?? rawBusinessHours.overduePickupAlertEnabled) ===
    "boolean"
  ) {
    extractedSettings.overduePickupAlertEnabled =
      sys.overduePickupAlertEnabled ?? rawBusinessHours.overduePickupAlertEnabled;
  }
  if (
    typeof (sys.overduePickupAlertMessage ?? rawBusinessHours.overduePickupAlertMessage) ===
    "string"
  ) {
    extractedSettings.overduePickupAlertMessage =
      sys.overduePickupAlertMessage ?? rawBusinessHours.overduePickupAlertMessage;
  }
  if (
    typeof (sys.todayDeliveryAlertEnabled ?? rawBusinessHours.todayDeliveryAlertEnabled) ===
    "boolean"
  ) {
    extractedSettings.todayDeliveryAlertEnabled =
      sys.todayDeliveryAlertEnabled ?? rawBusinessHours.todayDeliveryAlertEnabled;
  }
  if (
    typeof (sys.todayDeliveryAlertMessage ?? rawBusinessHours.todayDeliveryAlertMessage) ===
    "string"
  ) {
    extractedSettings.todayDeliveryAlertMessage =
      sys.todayDeliveryAlertMessage ?? rawBusinessHours.todayDeliveryAlertMessage;
  }
  if (
    typeof (sys.overdueBillsAlertEnabled ?? rawBusinessHours.overdueBillsAlertEnabled) ===
    "boolean"
  ) {
    extractedSettings.overdueBillsAlertEnabled =
      sys.overdueBillsAlertEnabled ?? rawBusinessHours.overdueBillsAlertEnabled;
  }
  if (
    typeof (sys.overdueBillsAlertMessage ?? rawBusinessHours.overdueBillsAlertMessage) ===
    "string"
  ) {
    extractedSettings.overdueBillsAlertMessage =
      sys.overdueBillsAlertMessage ?? rawBusinessHours.overdueBillsAlertMessage;
  }
  if (typeof (sys.goalsReminderEnabled ?? rawBusinessHours.goalsReminderEnabled) === "boolean") {
    extractedSettings.goalsReminderEnabled =
      sys.goalsReminderEnabled ?? rawBusinessHours.goalsReminderEnabled;
  }
  if (sys.goalsReminderTime || rawBusinessHours.goalsReminderTime) {
    extractedSettings.goalsReminderTime = sys.goalsReminderTime || rawBusinessHours.goalsReminderTime;
  }
  if (sys.openingTime || rawBusinessHours.openingTime) {
    extractedSettings.openingTime = sys.openingTime || rawBusinessHours.openingTime;
  }
  if (sys.closingTime || rawBusinessHours.closingTime) {
    extractedSettings.closingTime = sys.closingTime || rawBusinessHours.closingTime;
  }
  const rawPrinterFormat = sys.printerFormat ?? rawBusinessHours.printerFormat;
  if (
    rawPrinterFormat === "a4" ||
    rawPrinterFormat === "thermal_80mm" ||
    rawPrinterFormat === "thermal_58mm"
  ) {
    extractedSettings.printerFormat = rawPrinterFormat;
  }
  if (typeof (sys.enableGrafica ?? rawBusinessHours.enableGrafica) === "boolean") {
    const val = sys.enableGrafica ?? rawBusinessHours.enableGrafica;
    extractedSettings.enableGrafica = val;
    extractedSettings.enable_grafica = val;
  }
  if (typeof (sys.enablePapelaria ?? rawBusinessHours.enablePapelaria) === "boolean") {
    const val = sys.enablePapelaria ?? rawBusinessHours.enablePapelaria;
    extractedSettings.enablePapelaria = val;
    extractedSettings.enable_papelaria = val;
  }
  if (typeof (sys.enableCelular ?? rawBusinessHours.enableCelular) === "boolean") {
    const val = sys.enableCelular ?? rawBusinessHours.enableCelular;
    extractedSettings.enableCelular = val;
    extractedSettings.enable_celular = val;
  }
  const rawCustomPdvColors = sys.customPdvColors ?? rawBusinessHours.customPdvColors;
  if (Array.isArray(rawCustomPdvColors)) {
    extractedSettings.customPdvColors = rawCustomPdvColors.filter(
      (c: any) =>
        c &&
        typeof c.value === "string" &&
        typeof c.color1 === "string" &&
        typeof c.color2 === "string"
    );
  }
  const rawCelularShortcuts =
    sys.celularQuickShortcuts ?? rawBusinessHours.celularQuickShortcuts;
  if (Array.isArray(rawCelularShortcuts)) {
    extractedSettings.celularQuickShortcuts = rawCelularShortcuts
      .filter((s: any) => s && typeof (s.desc ?? s.label) === "string")
      .map((s: any, idx: number) => {
        const desc = String(s.desc || s.label || "").replace(/^\+\s*/, "").trim();
        const label = String(s.label || (desc ? `+ ${desc}` : "")).trim();
        return {
          id: String(s.id || `cel-sc-${idx}`),
          label: label || `+ ${desc}`,
          desc: desc || label.replace(/^\+\s*/, "").trim(),
          unitCost: Math.max(0, Number(s.unitCost ?? s.cost ?? 0) || 0),
          unitValue: Math.max(0, Number(s.unitValue ?? s.price ?? 0) || 0),
          ...(s.productId ? { productId: String(s.productId) } : {}),
        };
      });
  }

  if (typeof (sys.autoRenew ?? rawBusinessHours.autoRenew) === "boolean") {
    const val = sys.autoRenew ?? rawBusinessHours.autoRenew;
    extractedSettings.autoRenew = val;
    extractedSettings.auto_renew = val;
  }
  const rawPreapprovalId = sys.mpPreapprovalId ?? rawBusinessHours.mpPreapprovalId;
  if (typeof rawPreapprovalId === "string" && rawPreapprovalId.trim()) {
    extractedSettings.mpPreapprovalId = rawPreapprovalId.trim();
    extractedSettings.mp_preapproval_id = rawPreapprovalId.trim();
  }

  const hasDayKeys = WEEKDAY_KEYS.some((k) => rawBusinessHours[k] !== undefined);
  if (!hasDayKeys) {
    return { cleanBusinessHours: undefined, extractedSettings };
  }

  const cleanBusinessHours: Partial<BusinessHours> = {};
  for (const key of WEEKDAY_KEYS) {
    if (rawBusinessHours[key]) {
      cleanBusinessHours[key] = rawBusinessHours[key];
    }
  }

  return {
    cleanBusinessHours: cleanBusinessHours as BusinessHours,
    extractedSettings,
  };
}

export function packBusinessHoursWithSettings(profile: CompanyProfile): Record<string, any> | null {
  const baseHours: Record<string, any> = profile.businessHours
    ? {
        monday: profile.businessHours.monday,
        tuesday: profile.businessHours.tuesday,
        wednesday: profile.businessHours.wednesday,
        thursday: profile.businessHours.thursday,
        friday: profile.businessHours.friday,
        saturday: profile.businessHours.saturday,
        sunday: profile.businessHours.sunday,
      }
    : {};

  const resolvedGrafica =
    (profile.enableGrafica ?? profile.enable_grafica) !== undefined
      ? Boolean(profile.enableGrafica ?? profile.enable_grafica)
      : true;
  const resolvedPapelaria = Boolean(profile.enablePapelaria ?? profile.enable_papelaria);
  const resolvedCelular = Boolean(profile.enableCelular ?? profile.enable_celular);

  baseHours._systemSettings = {
    dailyAutoBackupEnabled: Boolean(profile.dailyAutoBackupEnabled),
    dailyAutoBackupMode: profile.dailyAutoBackupMode || "auto_save_and_download",
    dailyAutoBackupTime: profile.dailyAutoBackupTime || "18:00",
    dailyAutoBackupUseClosingTime: profile.dailyAutoBackupUseClosingTime ?? true,
    autoBackupDownloadEnabled: profile.autoBackupDownloadEnabled ?? true,
    cashClosingReminderEnabled: Boolean(profile.cashClosingReminderEnabled),
    cashClosingReminderTime: profile.cashClosingReminderTime || "",
    cashClosingReminderMessage: profile.cashClosingReminderMessage || "",
    overduePickupAlertEnabled: profile.overduePickupAlertEnabled ?? true,
    overduePickupAlertMessage: profile.overduePickupAlertMessage || "",
    todayDeliveryAlertEnabled: profile.todayDeliveryAlertEnabled ?? true,
    todayDeliveryAlertMessage: profile.todayDeliveryAlertMessage || "",
    overdueBillsAlertEnabled: profile.overdueBillsAlertEnabled ?? true,
    overdueBillsAlertMessage: profile.overdueBillsAlertMessage || "",
    goalsReminderEnabled: Boolean(profile.goalsReminderEnabled),
    goalsReminderTime: profile.goalsReminderTime || "09:00",
    openingTime: profile.openingTime || "08:00",
    closingTime: profile.closingTime || "18:00",
    printerFormat: profile.printerFormat || "a4",
    enableGrafica: !resolvedGrafica && !resolvedPapelaria && !resolvedCelular ? true : resolvedGrafica,
    enablePapelaria: resolvedPapelaria,
    enableCelular: resolvedCelular,
    customPdvColors: Array.isArray(profile.customPdvColors) ? profile.customPdvColors : [],
    ...(typeof (profile.autoRenew ?? profile.auto_renew) === "boolean"
      ? { autoRenew: Boolean(profile.autoRenew ?? profile.auto_renew) }
      : {}),
    ...((profile.mpPreapprovalId ?? profile.mp_preapproval_id)
      ? { mpPreapprovalId: String(profile.mpPreapprovalId ?? profile.mp_preapproval_id) }
      : {}),
    ...(Array.isArray(profile.celularQuickShortcuts)
      ? { celularQuickShortcuts: profile.celularQuickShortcuts }
      : {}),
  };

  return baseHours;
}
