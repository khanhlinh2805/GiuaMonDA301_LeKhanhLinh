export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "NA";
  return Math.round(n).toLocaleString("vi-VN");
}

export function fmtVnd(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "NA";
  return `${Math.round(n).toLocaleString("vi-VN")} ₫`;
}

export function fmtBillion(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "NA";
  return `${(n / 1e9).toFixed(2)} tỷ ₫`;
}

export function fmtMillion(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "NA";
  return `${(n / 1e6).toFixed(2)} tr ₫`;
}

export function fmtPctFromRatio(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "NA";
  return `${(n * 100).toFixed(digits)}%`;
}

export function fmtPct(n: number | null | undefined, digits = 2, showSign = false): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "NA";
  const prefix = showSign && n > 0 ? "+" : "";
  return `${prefix}${n.toFixed(digits)}%`;
}
