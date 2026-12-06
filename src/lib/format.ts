import type { ExpirationSource, FreshnessStatus } from "./types";

export function formatShortDate(isoDate: string | null): string {
  if (!isoDate) return "No date";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function formatCountdown(daysUntilExpiration: number | null): string {
  if (daysUntilExpiration === null) return "No expiry";
  if (daysUntilExpiration < -1) return `Expired ${Math.abs(daysUntilExpiration)}d ago`;
  if (daysUntilExpiration === -1) return "Expired yesterday";
  if (daysUntilExpiration === 0) return "Expires today";
  if (daysUntilExpiration === 1) return "Expires tomorrow";
  if (daysUntilExpiration < 14) return `${daysUntilExpiration}d left`;
  if (daysUntilExpiration < 60) {
    const weeks = Math.round(daysUntilExpiration / 7);
    return `${weeks}w left`;
  }
  if (daysUntilExpiration >= 365) {
    const years = Math.round(daysUntilExpiration / 365);
    return `${years}yr left`;
  }
  const months = Math.round(daysUntilExpiration / 30);
  return `${months}mo left`;
}

export function formatDurationDays(days: number | null): string {
  if (days === null) return "—";
  if (days >= 365 && days % 365 === 0) {
    const yrs = days / 365;
    return `${yrs}yr`;
  }
  if (days >= 60 && days % 30 === 0) {
    return `${days / 30}mo`;
  }
  return `${days}d`;
}

export function formatExpirationSource(source: ExpirationSource): string {
  switch (source) {
    case "printed":
      return "Best-by date";
    case "opened_rule":
      return "Opened rule";
    case "frozen_rule":
      return "Frozen rule";
    case "thawed_rule":
      return "Thawed rule";
    case "manual":
      return "Manual date";
    case "inferred":
    default:
      return "Estimated";
  }
}

export function formatQuantity(quantity: number, unit: string): string {
  const formattedQty = Number.isInteger(quantity)
    ? String(quantity)
    : Number(quantity.toFixed(2)).toString();

  if (unit === "count" || unit === "item") {
    return quantity === 1 ? "1" : formattedQty;
  }

  // Simple pluralization for common kitchen units
  const shouldPluralize =
    quantity !== 1 &&
    !unit.endsWith("s") &&
    !["oz", "lb", "g", "kg", "ml", "l", "dozen"].includes(unit.toLowerCase());

  if (shouldPluralize && unit.toLowerCase() === "box") {
    return `${formattedQty} boxes`;
  }
  if (shouldPluralize && unit.toLowerCase() === "bunch") {
    return `${formattedQty} bunches`;
  }
  if (shouldPluralize && unit.toLowerCase() === "loaf") {
    return `${formattedQty} loaves`;
  }

  return `${formattedQty} ${shouldPluralize ? `${unit}s` : unit}`;
}

export function freshnessBadgeClasses(status: FreshnessStatus): string {
  switch (status) {
    case "expired":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "urgent":
      return "bg-amber-100 text-amber-900 border-amber-200";
    case "soon":
      return "bg-yellow-50 text-amber-800 border-yellow-200";
    case "fresh":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "no_date":
    default:
      return "bg-stone-100 text-stone-600 border-stone-200";
  }
}
