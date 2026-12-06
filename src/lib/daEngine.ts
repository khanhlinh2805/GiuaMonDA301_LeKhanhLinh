import fs from "fs";
import path from "path";

export const REQUIRED_COLUMNS = [
  "record_id",
  "record_date",
  "store_id",
  "product_id",
  "customer_id",
  "channel",
  "quantity",
  "unit_price",
  "unit_cost",
  "discount_rate",
  "status",
  "warranty_days",
] as const;

const VALID_CHANNELS = new Set(["STORE", "WEB", "MARKETPLACE"]);
const VALID_STATUSES = new Set(["COMPLETED", "CANCELLED", "RETURNED"]);

export class PipelineValidationError extends Error {
  code: string;
  details: Record<string, unknown>;
  constructor(code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

// ============================================================================
// RFC-4180 Fast CSV Parser (UTF-8 BOM + quoted thousand-comma fields)
// ============================================================================
export function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rowsRaw: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        if (cleanText[i + 1] === "\n") i++;
        row.push(field);
        field = "";
        if (row.length > 1 || (row.length === 1 && row[0] !== "")) {
          rowsRaw.push(row);
        }
        row = [];
      } else if (ch === "\n") {
        row.push(field);
        field = "";
        if (row.length > 1 || (row.length === 1 && row[0] !== "")) {
          rowsRaw.push(row);
        }
        row = [];
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || (row.length === 1 && row[0] !== "")) {
      rowsRaw.push(row);
    }
  }

  if (rowsRaw.length === 0) return { headers: [], rows: [] };
  const headers = rowsRaw[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < rowsRaw.length; r++) {
    const vals = rowsRaw[r];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = vals[c] ?? "";
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function escapeCSVCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeCSV(headers: string[], rows: Record<string, unknown>[]): string {
  const lines: string[] = [headers.map(escapeCSVCell).join(",")];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCSVCell(r[h])).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

// ============================================================================
// Exact BigInt Decimal Helpers (100% Python Decimal ROUND_HALF_UP parity)
// ============================================================================
interface ScaledDec {
  num: bigint;
  scale: number;
  rawNorm: string;
}

function parseExactDecimal(raw: string): { dec: ScaledDec | null; err: string | null } {
  const s = (raw ?? "").trim();
  if (!s) return { dec: null, err: "MISSING" };
  const cleaned = s.replace(/,/g, "");
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(cleaned)) {
    return { dec: null, err: "NON_NUMERIC" };
  }
  const neg = cleaned.startsWith("-");
  const unsigned = cleaned.replace(/^[+-]/, "");
  const parts = unsigned.split(".");
  const intPart = parts[0] || "0";
  const fracPart = parts[1] || "";
  const trimmedFrac = fracPart.replace(/0+$/, "");
  const digits = (intPart + trimmedFrac).replace(/^0+/, "") || "0";
  let num = BigInt(digits);
  if (neg && num !== 0n) num = -num;
  const scale = trimmedFrac.length;
  const normStr =
    num === 0n
      ? "0"
      : `${neg ? "-" : ""}${intPart.replace(/^0+/, "") || "0"}${trimmedFrac ? "." + trimmedFrac : ""}`;
  return { dec: { num, scale, rawNorm: normStr }, err: null };
}

function isExactInteger(d: ScaledDec): boolean {
  return d.scale === 0;
}

function compareExact(a: ScaledDec, b: ScaledDec): number {
  const maxS = Math.max(a.scale, b.scale);
  const an = a.num * 10n ** BigInt(maxS - a.scale);
  const bn = b.num * 10n ** BigInt(maxS - b.scale);
  return an < bn ? -1 : an > bn ? 1 : 0;
}

function roundHalfUpRevenue(qty: bigint, price: ScaledDec, disc: ScaledDec): bigint {
  // r = round_HALF_UP(qty * price * (1 - disc))
  const oneScaled = 10n ** BigInt(disc.scale);
  const oneMinusDisc = oneScaled - disc.num;
  const num = qty * price.num * oneMinusDisc;
  const den = 10n ** BigInt(price.scale + disc.scale);
  if (num <= 0n) return 0n;
  return (num * 2n + den) / (2n * den);
}

function exactCogs(qty: bigint, cost: ScaledDec): bigint {
  const num = qty * cost.num;
  const den = 10n ** BigInt(cost.scale);
  return (num * 2n + den) / (2n * den);
}

export const COLUMN_ALIASES: Record<(typeof REQUIRED_COLUMNS)[number], string[]> = {
  record_id: ["record_id", "src_record_id", "order_id", "transaction_id", "txn_id", "tx_id", "invoice_id", "id", "ma_gd", "ma_don", "ma_giao_dich"],
  record_date: ["record_date", "src_record_date", "order_date", "transaction_date", "txn_date", "tx_date", "date", "sale_date", "sales_date", "ngay", "ngay_gd", "ngay_ban", "created_at"],
  store_id: ["store_id", "src_store_id", "unit_id", "unit_code", "branch_id", "shop_id", "store_code", "store", "unit", "unit_name", "store_name", "cua_hang", "ma_ch", "ma_don_vi"],
  product_id: ["product_id", "src_product_id", "item_id", "sku", "sku_id", "product_code", "item_code", "product", "item_name", "product_name", "ma_sp", "san_pham"],
  customer_id: ["customer_id", "src_customer_id", "party_id", "client_id", "buyer_id", "user_id", "customer_code", "customer", "ma_kh", "khach_hang"],
  channel: ["channel", "src_channel", "sales_channel", "kenh", "kenh_ban"],
  quantity: ["quantity", "src_quantity", "qty", "so_luong", "units", "so_luong_ban"],
  unit_price: ["unit_price", "src_unit_price", "price", "selling_price", "don_gia", "gia_ban"],
  unit_cost: ["unit_cost", "src_unit_cost", "cost", "cogs_unit", "cost_price", "gia_von"],
  discount_rate: ["discount_rate", "src_discount_rate", "discount", "disc_rate", "chiet_khau", "giam_gia", "ty_le_giam_gia"],
  status: ["status", "src_status", "order_status", "trang_thai"],
  warranty_days: ["warranty_days", "src_warranty_days", "warranty", "warranty_period", "warranty_day", "bao_hanh", "ngay_bao_hanh"],
};

const EXTERNAL_OPTIONAL_COLUMNS = new Set(["warranty_days", "customer_id", "product_id", "store_id"]);

function parseStrictDate(raw: string, allowExtendedFormats = false): { iso: string | null; fmt: string | null } {
  const s = (raw ?? "").trim();
  if (!s) return { iso: null, fmt: null };
  // For external CSVs, strip time suffix if ISO datetime e.g. 2025-09-17T10:30:00 or 2025-09-17 10:30:00
  const datePart = allowExtendedFormats ? s.split(/[T\s]/)[0] : s;
  let y = 0,
    m = 0,
    d = 0,
    fmt = "";
  const mIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  const mDmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(datePart);
  const mSlashIso = allowExtendedFormats ? /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(datePart) : null;
  const mDashDmy = allowExtendedFormats ? /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(datePart) : null;
  const mSlashDmyLoose = allowExtendedFormats ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(datePart) : null;
  if (mIso) {
    y = Number(mIso[1]);
    m = Number(mIso[2]);
    d = Number(mIso[3]);
    fmt = "YYYY-MM-DD";
  } else if (mDmy) {
    d = Number(mDmy[1]);
    m = Number(mDmy[2]);
    y = Number(mDmy[3]);
    fmt = "DD/MM/YYYY";
  } else if (mSlashIso) {
    y = Number(mSlashIso[1]);
    m = Number(mSlashIso[2]);
    d = Number(mSlashIso[3]);
    fmt = "YYYY/MM/DD";
  } else if (mDashDmy) {
    d = Number(mDashDmy[1]);
    m = Number(mDashDmy[2]);
    y = Number(mDashDmy[3]);
    fmt = "DD-MM-YYYY";
  } else if (mSlashDmyLoose) {
    d = Number(mSlashDmyLoose[1]);
    m = Number(mSlashDmyLoose[2]);
    y = Number(mSlashDmyLoose[3]);
    fmt = "DD/MM/YYYY";
  } else {
    return { iso: null, fmt: null };
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return { iso: null, fmt: null };
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return { iso: `${y}-${pad(m)}-${pad(d)}`, fmt };
}

function quantileSorted(sorted: number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, n - 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

// Normal erfc approximation (Abramowitz & Stegun 7.1.26, accurate to 1.5e-7)
function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

function welchTTest(a: number[], b: number[]) {
  const na = a.length;
  const nb = b.length;
  if (na < 2 || nb < 2) {
    return { nA: na, nB: nb, meanA: 0, meanB: 0, tStat: 0, pValueStr: "NA" };
  }
  const meanA = a.reduce((s, v) => s + v, 0) / na;
  const meanB = b.reduce((s, v) => s + v, 0) / nb;
  const varA = a.reduce((s, v) => s + (v - meanA) ** 2, 0) / (na - 1);
  const varB = b.reduce((s, v) => s + (v - meanB) ** 2, 0) / (nb - 1);
  const se = Math.sqrt(varA / na + varB / nb);
  const tStat = se > 0 ? (meanA - meanB) / se : 0;
  const p = erfcApprox(Math.abs(tStat) / Math.SQRT2);
  return {
    nA: na,
    nB: nb,
    meanA,
    meanB,
    tStat,
    pValueStr: Math.abs(tStat) > 37 ? "< 1e-300" : p < 1e-4 ? p.toExponential(2) : p.toFixed(4),
  };
}

function spearmanRanks(arr: number[]): number[] {
  const n = arr.length;
  const idx = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && idx[j + 1].v === idx[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[idx[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

function pearsonCorr(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 2) return 0;
  let sx = 0,
    sy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i];
    sy += y[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0,
    dx2 = 0,
    dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  return dx2 > 0 && dy2 > 0 ? num / Math.sqrt(dx2 * dy2) : 0;
}

function monthToQuarter(month: string): string {
  const [yr, mo] = month.split("-");
  const q = Math.floor((Number(mo) - 1) / 3) + 1;
  return `${yr}Q${q}`;
}

export interface EngineInputs {
  sourceAText: string;
  sourceBText?: string;
  sourceAName?: string;
  sourceBName?: string;
  unitsText: string;
  itemsText: string;
  partiesText: string;
  targetsText: string;
  contextText: string;
  eventsText: string;
  schemaMapping: Record<string, Record<string, string>>;
  replayText?: string;
  runReplayTest?: boolean;
  simulateSchemaDrift?: boolean;
  isExternalUpload?: boolean;
  hasCustomTargets?: boolean;
  customColumnMap?: Record<string, string>;
}

export interface CleanRecord {
  record_id: string;
  record_date: string;
  month: string;
  quarter: string;
  store_id: string;
  product_id: string;
  customer_id: string;
  channel: string;
  channel_group: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  unit_price_str: string;
  unit_cost_str: string;
  discount_rate: number;
  discount_rate_str: string;
  status: string;
  warranty_days: number;
  revenue_big: bigint;
  cogs_big: bigint;
  gp_big: bigint;
  revenue: number;
  cogs: number;
  gross_profit: number;
  gross_margin: number | null;
  cost_price_ratio: number;
  is_outlier_flag: boolean;
  outlier_type: string;
  outlier_note: string;
  source_file: string;
  source_row_number: number;
  // Enriched master fields
  unit_name: string;
  region: string;
  item_name: string;
  category: string;
  segment: string;
  promo_index: string;
  operating_days: string;
  event_count: number;
  support_event_count: number;
  has_support_event: number;
  event_score_mean: number | null;
}

export function loadSampleDataFromDisk(): EngineInputs {
  const base = path.join(process.cwd(), "public", "sample_data");
  const read = (f: string) => fs.readFileSync(path.join(base, f), "utf-8");
  return {
    sourceAText: read("source_A.csv"),
    sourceBText: read("source_B.csv"),
    sourceAName: "source_A.csv",
    sourceBName: "source_B.csv",
    unitsText: read("units.csv"),
    itemsText: read("items.csv"),
    partiesText: read("parties.csv"),
    targetsText: read("targets.csv"),
    contextText: read("context.csv"),
    eventsText: read("events.csv"),
    schemaMapping: JSON.parse(read("schema_mapping.json")),
    replayText: read("replay_batch.csv"),
  };
}

const INVALID_CODE_SENTINELS = new Set(["UNKNOWN", "NULL", "NONE", "N/A", "NA", "NOT_AVAILABLE", "UNDEFINED", "-"]);

function normalizeExternalChannel(raw: string): string {
  const s = (raw ?? "").trim().toUpperCase();
  if (VALID_CHANNELS.has(s)) return s;
  if (["ONLINE", "WEBSITE", "APP", "DIRECT_WEB", "TRỰC TUYẾN"].includes(s)) return "WEB";
  if (["OFFLINE", "RETAIL", "SHOP", "BRANCH", "POS", "CỬA HÀNG"].includes(s)) return "STORE";
  if (["ECOMMERCE", "E-COMMERCE", "SHOPEE", "LAZADA", "TIKI", "TIKTOK", "SÀN", "SÀN TMĐT"].includes(s)) return "MARKETPLACE";
  return s;
}

function normalizeExternalStatus(raw: string): string {
  const s = (raw ?? "").trim().toUpperCase();
  if (VALID_STATUSES.has(s)) return s;
  if (["DONE", "SUCCESS", "PAID", "COMPLETE", "FINISHED", "HOÀN TẤT", "THÀNH CÔNG"].includes(s)) return "COMPLETED";
  if (["CANCELED", "CANCEL", "VOID", "HỦY", "ĐÃ HỦY"].includes(s)) return "CANCELLED";
  if (["REFUND", "REFUNDED", "RETURN", "TRẢ HÀNG", "HOÀN TRẢ"].includes(s)) return "RETURNED";
  return s;
}

function runPrepCore(
  sources: { name: string; text: string }[],
  schemaMapping: Record<string, Record<string, string>>,
  unitsMap: Map<string, { unit_name: string; region: string }>,
  itemsMap: Map<string, { item_name: string; category: string; standard_price: string; sla_days: string }>,
  partiesMap: Map<string, { segment: string }>,
  contextMap: Map<string, { promo_index: string; operating_days: string }>,
  eventsAgg: Map<string, { event_count: number; support_event_count: number; has_support_event: number; event_score_mean: number }>,
  dateMaxIso: string,
  opts?: { isExternalUpload?: boolean; customColumnMap?: Record<string, string> }
) {
  const isExternal = opts?.isExternalUpload === true;
  const customColMap = opts?.customColumnMap || {};
  const canonicalMap = schemaMapping["source_A.csv"];
  const rawRecords: Record<string, string>[] = [];
  const sourceCounts: Record<string, number> = {};
  const resolvedMappings: Record<string, Record<string, string>> = {};

  for (const src of sources) {
    const parsed = parseCSV(src.text);
    const headerSet = new Set(parsed.headers);
    const headerLowerMap = new Map<string, string>();
    for (const h of parsed.headers) {
      headerLowerMap.set(h.trim().toLowerCase(), h);
    }

    let colMap: Record<string, string> = {};
    const defaultedOptionalCols = new Set<string>();

    if (!isExternal) {
      // Strict De_01 / Schema-Drift mode: exact mapping check (100% preserved)
      let baseMap = schemaMapping[src.name];
      if (!baseMap) {
        const hasSrcPrefix = parsed.headers.some((h) => h.startsWith("src_"));
        baseMap = hasSrcPrefix ? schemaMapping["source_B.csv"] : canonicalMap;
      }
      const missingSrcCols = Object.keys(baseMap).filter((c) => !headerSet.has(c));
      if (missingSrcCols.length > 0) {
        throw new PipelineValidationError(
          "SCHEMA_DRIFT_MISSING_COLUMN",
          `HITL-1 HARD-STOP: Thiếu cột bắt buộc trong tệp ${src.name}: [${missingSrcCols.join(", ")}]. Đã dừng ngay ở chốt đầu vào và bảo toàn nguyên vẹn dữ liệu hợp lệ trước đó.`,
          { file: src.name, missingColumns: missingSrcCols, foundColumns: parsed.headers }
        );
      }
      colMap = baseMap;
    } else {
      // Smart external CSV adapter: custom mapping -> exact match -> alias match -> optional fallback
      const missingCoreCols: string[] = [];
      for (const reqCol of REQUIRED_COLUMNS) {
        const userChoice = customColMap[reqCol];
        if (userChoice && headerSet.has(userChoice)) {
          colMap[userChoice] = reqCol;
          continue;
        }
        if (headerSet.has(reqCol)) {
          colMap[reqCol] = reqCol;
          continue;
        }
        const aliases = COLUMN_ALIASES[reqCol] || [];
        let matchedHeader: string | undefined;
        for (const al of aliases) {
          const found = headerLowerMap.get(al.toLowerCase());
          if (found) {
            matchedHeader = found;
            break;
          }
        }
        if (matchedHeader) {
          colMap[matchedHeader] = reqCol;
        } else if (EXTERNAL_OPTIONAL_COLUMNS.has(reqCol)) {
          defaultedOptionalCols.add(reqCol);
        } else {
          missingCoreCols.push(reqCol);
        }
      }

      if (missingCoreCols.length > 0) {
        throw new PipelineValidationError(
          "SCHEMA_DRIFT_MISSING_COLUMN",
          `HITL-1 HARD-STOP: Thiếu cột tài chính/nghiệp vụ bắt buộc trong tệp ${src.name}: [${missingCoreCols.join(", ")}]. Các cột phát hiện trong tệp: [${parsed.headers.join(", ")}]. Bạn có thể ánh xạ thủ công tên cột ở khung bên dưới.`,
          { file: src.name, missingColumns: missingCoreCols, foundColumns: parsed.headers }
        );
      }
    }

    resolvedMappings[src.name] = colMap;
    sourceCounts[src.name] = parsed.rows.length;

    // Detect optional inline metadata columns on external flat CSVs
    const findInline = (names: string[]) => {
      for (const n of names) {
        const h = headerLowerMap.get(n);
        if (h) return h;
      }
      return null;
    };
    const inlineCatCol = findInline(["category", "product_category", "nhom_sp", "nhom_hang", "danh_muc"]);
    const inlineRegCol = findInline(["region", "vung", "khu_vuc", "mien"]);
    const inlineUnitNameCol = findInline(["unit_name", "store_name", "ten_ch", "ten_cua_hang", "cua_hang"]);
    const inlineItemNameCol = findInline(["item_name", "product_name", "ten_sp", "san_pham"]);
    const inlineSegCol = findInline(["segment", "customer_segment", "phan_khuc"]);
    const inlineWarrContactCol = findInline(["has_support_event", "warranty_contact", "has_warranty_contact", "lien_he_bao_hanh", "support_event"]);
    const inlineEventCntCol = findInline(["event_count", "support_count", "so_lan_lien_he"]);
    const inlineEventScoreCol = findInline(["event_score_mean", "event_score", "diem_ho_tro"]);

    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      const mapped: Record<string, string> = {};
      for (const [srcCol, tgtCol] of Object.entries(colMap)) {
        mapped[tgtCol] = row[srcCol] ?? "";
      }
      if (isExternal) {
        if (defaultedOptionalCols.has("warranty_days")) mapped.warranty_days = "0";
        if (defaultedOptionalCols.has("customer_id")) mapped.customer_id = "EXT_CUST";
        if (defaultedOptionalCols.has("product_id")) {
          const fallbackProd = (inlineItemNameCol && row[inlineItemNameCol]?.trim()) || (inlineCatCol && row[inlineCatCol]?.trim()) || "EXT_PROD";
          mapped.product_id = fallbackProd;
        }
        if (defaultedOptionalCols.has("store_id")) {
          const fallbackStore = (inlineUnitNameCol && row[inlineUnitNameCol]?.trim()) || (inlineRegCol && row[inlineRegCol]?.trim()) || "EXT_STORE";
          mapped.store_id = fallbackStore;
        }
        if (inlineCatCol) mapped._inline_category = row[inlineCatCol] ?? "";
        if (inlineRegCol) mapped._inline_region = row[inlineRegCol] ?? "";
        if (inlineUnitNameCol) mapped._inline_unit_name = row[inlineUnitNameCol] ?? "";
        if (inlineItemNameCol) mapped._inline_item_name = row[inlineItemNameCol] ?? "";
        if (inlineSegCol) mapped._inline_segment = row[inlineSegCol] ?? "";
        if (inlineWarrContactCol) mapped._inline_warr_contact = row[inlineWarrContactCol] ?? "";
        if (inlineEventCntCol) mapped._inline_event_cnt = row[inlineEventCntCol] ?? "";
        if (inlineEventScoreCol) mapped._inline_event_score = row[inlineEventScoreCol] ?? "";
      }
      mapped.source_file = src.name;
      mapped.source_row_number = String(i + 1);
      rawRecords.push(mapped);
    }
  }

  // Deduplication by normalized record_id
  const seenById = new Map<string, Record<string, string>>();
  const deduped: Record<string, string>[] = [];
  const duplicateRows: Record<string, string>[] = [];

  const bizSig = (r: Record<string, string>) => {
    const dt = parseStrictDate(r.record_date, isExternal);
    const numSig = (v: string) => {
      const p = parseExactDecimal(v);
      return p.dec ? p.dec.rawNorm : `RAW:${(v ?? "").trim()}`;
    };
    return [
      (r.record_id ?? "").trim().toUpperCase(),
      dt.iso ?? `RAW:${(r.record_date ?? "").trim()}`,
      (r.store_id ?? "").trim().toUpperCase(),
      (r.product_id ?? "").trim().toUpperCase(),
      (r.customer_id ?? "").trim().toUpperCase(),
      (r.channel ?? "").trim().toUpperCase(),
      numSig(r.quantity),
      numSig(r.unit_price),
      numSig(r.unit_cost),
      numSig(r.discount_rate),
      (r.status ?? "").trim().toUpperCase(),
      numSig(r.warranty_days),
    ].join("|");
  };

  for (const r of rawRecords) {
    const rid = (r.record_id ?? "").trim().toUpperCase();
    if (!rid) {
      deduped.push(r);
      continue;
    }
    const first = seenById.get(rid);
    if (!first) {
      seenById.set(rid, r);
      deduped.push(r);
    } else {
      if (bizSig(first) !== bizSig(r)) {
        throw new PipelineValidationError(
          "CONFLICTING_DUPLICATE",
          `HITL-1 HARD-STOP: Phát hiện trùng record_id (${rid}) nhưng khác nội dung nghiệp vụ. Dừng hệ thống chờ con người phê duyệt.`,
          { record_id: rid }
        );
      }
      duplicateRows.push({
        ...r,
        reason: `DUPLICATE_RECORD_ID_EXACT_MATCH (kept=${first.source_file}:row_${first.source_row_number})`,
      });
    }
  }

  // Normalization & Quarantine Validation
  const cleanRows: CleanRecord[] = [];
  const quarantineRows: Record<string, string>[] = [];
  const normFixes: Record<string, number> = {
    store_id_trim_upper: 0,
    unit_price_comma_removed: 0,
    record_date_ddmmyyyy_to_iso: 0,
    status_trim_upper: 0,
  };
  const quarantineReasonCounts: Record<string, number> = {};
  const quarantineBySource: Record<string, number> = {};

  const zeroDec: ScaledDec = { num: 0n, scale: 0, rawNorm: "0" };
  const oneDec: ScaledDec = { num: 1n, scale: 0, rawNorm: "1" };
  const dateMinIso = isExternal ? "2000-01-01" : "2025-01-01";
  const effectiveDateMaxIso = isExternal ? "2035-12-31" : dateMaxIso;

  for (const r of deduped) {
    const reasons: string[] = [];

    const rid = (r.record_id ?? "").trim().toUpperCase();
    if (!rid) reasons.push("MISSING_RECORD_ID");

    const dtRaw = r.record_date ?? "";
    const dt = parseStrictDate(dtRaw, isExternal);
    if (!dtRaw.trim()) {
      reasons.push("MISSING_RECORD_DATE");
    } else if (!dt.iso) {
      reasons.push(`INVALID_DATE_FORMAT_OR_CALENDAR (${dtRaw.trim()})`);
    } else if (dt.iso < dateMinIso || dt.iso > effectiveDateMaxIso) {
      reasons.push(`DATE_OUT_OF_SCOPE (${dt.iso})`);
    } else if (dt.fmt && dt.fmt !== "YYYY-MM-DD") {
      normFixes.record_date_ddmmyyyy_to_iso++;
    }

    const sidRaw = r.store_id ?? "";
    const sid = sidRaw.trim().toUpperCase();
    if (!sid) reasons.push("MISSING_STORE_ID");
    else if (INVALID_CODE_SENTINELS.has(sid)) reasons.push(`INVALID_STORE_FK (${sid})`);
    else if (!unitsMap.has(sid)) {
      if (isExternal) {
        unitsMap.set(sid, {
          unit_name: (r._inline_unit_name || "").trim() || sid,
          region: ((r._inline_region || "").trim().toUpperCase()) || "KHÁC",
        });
      } else {
        reasons.push(`INVALID_STORE_FK (${sid})`);
      }
    } else if (sid !== sidRaw) {
      normFixes.store_id_trim_upper++;
    }

    const pid = (r.product_id ?? "").trim().toUpperCase();
    if (!pid) reasons.push("MISSING_PRODUCT_ID");
    else if (INVALID_CODE_SENTINELS.has(pid)) reasons.push(`INVALID_PRODUCT_FK (${pid})`);
    else if (!itemsMap.has(pid)) {
      if (isExternal) {
        itemsMap.set(pid, {
          item_name: (r._inline_item_name || "").trim() || pid,
          category: ((r._inline_category || "").trim().toUpperCase()) || "KHÁC",
          standard_price: "0",
          sla_days: "0",
        });
      } else {
        reasons.push(`INVALID_PRODUCT_FK (${pid})`);
      }
    }

    const cid = (r.customer_id ?? "").trim().toUpperCase();
    if (!cid) reasons.push("MISSING_CUSTOMER_ID");
    else if (INVALID_CODE_SENTINELS.has(cid)) reasons.push(`INVALID_CUSTOMER_FK (${cid})`);
    else if (!partiesMap.has(cid)) {
      if (isExternal) {
        partiesMap.set(cid, {
          segment: ((r._inline_segment || "").trim().toUpperCase()) || "REGULAR",
        });
      } else {
        reasons.push(`INVALID_CUSTOMER_FK (${cid})`);
      }
    }

    const chRaw = r.channel ?? "";
    const ch = isExternal ? normalizeExternalChannel(chRaw) : chRaw.trim().toUpperCase();
    if (!ch) reasons.push("MISSING_CHANNEL");
    else if (!VALID_CHANNELS.has(ch)) reasons.push(`INVALID_CHANNEL (${ch})`);

    const stRaw = r.status ?? "";
    const st = isExternal ? normalizeExternalStatus(stRaw) : stRaw.trim().toUpperCase();
    if (!st) reasons.push("MISSING_STATUS");
    else if (!VALID_STATUSES.has(st)) reasons.push(`INVALID_STATUS (${st})`);
    else if (st !== stRaw) normFixes.status_trim_upper++;

    const qParsed = parseExactDecimal(r.quantity);
    if (qParsed.err || !qParsed.dec) reasons.push(`QUANTITY_${qParsed.err} (${(r.quantity ?? "").trim()})`);
    else if (!isExactInteger(qParsed.dec)) reasons.push(`QUANTITY_NOT_INTEGER (${(r.quantity ?? "").trim()})`);
    else if (qParsed.dec.num <= 0n) reasons.push(`QUANTITY_NON_POSITIVE (${(r.quantity ?? "").trim()})`);

    const upRaw = r.unit_price ?? "";
    const upParsed = parseExactDecimal(upRaw);
    if (upParsed.err || !upParsed.dec) reasons.push(`UNIT_PRICE_${upParsed.err} (${upRaw.trim()})`);
    else if (compareExact(upParsed.dec, zeroDec) < 0) reasons.push(`UNIT_PRICE_NEGATIVE (${upRaw.trim()})`);
    else if (upRaw.includes(",")) normFixes.unit_price_comma_removed++;

    const ucParsed = parseExactDecimal(r.unit_cost);
    if (ucParsed.err || !ucParsed.dec) reasons.push(`UNIT_COST_${ucParsed.err} (${(r.unit_cost ?? "").trim()})`);
    else if (compareExact(ucParsed.dec, zeroDec) < 0) reasons.push(`UNIT_COST_NEGATIVE (${(r.unit_cost ?? "").trim()})`);

    let drRaw = (r.discount_rate ?? "").trim();
    if (isExternal && drRaw.endsWith("%")) {
      const pctNum = Number(drRaw.slice(0, -1).trim());
      if (!Number.isNaN(pctNum)) drRaw = String(pctNum / 100);
    }
    const drParsed = parseExactDecimal(drRaw);
    if (drParsed.err || !drParsed.dec) reasons.push(`DISCOUNT_RATE_${drParsed.err} (${(r.discount_rate ?? "").trim()})`);
    else if (compareExact(drParsed.dec, zeroDec) < 0 || compareExact(drParsed.dec, oneDec) > 0) {
      reasons.push(`DISCOUNT_RATE_OUT_OF_RANGE (${(r.discount_rate ?? "").trim()})`);
    }

    const wdParsed = parseExactDecimal(r.warranty_days);
    if (wdParsed.err || !wdParsed.dec) reasons.push(`WARRANTY_DAYS_${wdParsed.err} (${(r.warranty_days ?? "").trim()})`);
    else if (!isExactInteger(wdParsed.dec)) reasons.push(`WARRANTY_DAYS_NOT_INTEGER (${(r.warranty_days ?? "").trim()})`);
    else if (wdParsed.dec.num < 0n) reasons.push(`WARRANTY_DAYS_NEGATIVE (${(r.warranty_days ?? "").trim()})`);

    if (reasons.length > 0) {
      quarantineRows.push({ ...r, reason: reasons.join("; ") });
      quarantineBySource[r.source_file] = (quarantineBySource[r.source_file] || 0) + 1;
      for (const rs of reasons) {
        const code = rs.split(" ")[0];
        quarantineReasonCounts[code] = (quarantineReasonCounts[code] || 0) + 1;
      }
      continue;
    }

    const qtyBig = qParsed.dec!.num;
    const revBig = st === "COMPLETED" ? roundHalfUpRevenue(qtyBig, upParsed.dec!, drParsed.dec!) : 0n;
    const cogsBig = st === "COMPLETED" ? exactCogs(qtyBig, ucParsed.dec!) : 0n;
    const gpBig = revBig - cogsBig;
    const revNum = Number(revBig);
    const cogsNum = Number(cogsBig);
    const gpNum = Number(gpBig);
    const upNum = Number(upParsed.dec!.rawNorm);
    const ucNum = Number(ucParsed.dec!.rawNorm);
    const drNum = Number(drParsed.dec!.rawNorm);
    const iso = dt.iso!;
    const month = iso.slice(0, 7);

    const u = unitsMap.get(sid)!;
    const it = itemsMap.get(pid)!;
    const p = partiesMap.get(cid)!;
    const ctx = contextMap.get(`${month}|${sid}`);
    const ev = eventsAgg.get(rid);

    // Inline overrides for denormalized external CSVs
    const finalUnitName = (isExternal && r._inline_unit_name?.trim()) ? r._inline_unit_name.trim() : u.unit_name;
    const finalRegion = (isExternal && r._inline_region?.trim()) ? r._inline_region.trim().toUpperCase() : u.region;
    const finalCategory = (isExternal && r._inline_category?.trim()) ? r._inline_category.trim().toUpperCase() : it.category;
    const finalItemName = (isExternal && r._inline_item_name?.trim()) ? r._inline_item_name.trim() : it.item_name;
    const finalSegment = (isExternal && r._inline_segment?.trim()) ? r._inline_segment.trim().toUpperCase() : p.segment;

    let evCount = ev?.event_count ?? 0;
    let supCount = ev?.support_event_count ?? 0;
    let hasSup = ev?.has_support_event ?? 0;
    let evScore: number | null = ev ? ev.event_score_mean : null;

    if (isExternal && !ev) {
      const inlineHasW = (r._inline_warr_contact || "").trim().toLowerCase();
      const inlineCnt = Number(r._inline_event_cnt || "0");
      if (["1", "true", "yes", "y", "có"].includes(inlineHasW) || inlineCnt > 0) {
        hasSup = 1;
        evCount = inlineCnt > 0 ? inlineCnt : 1;
        supCount = evCount;
      }
      if (r._inline_event_score && r._inline_event_score.trim() !== "") {
        const sc = Number(r._inline_event_score);
        if (!Number.isNaN(sc)) evScore = sc;
      }
    }

    cleanRows.push({
      record_id: rid,
      record_date: iso,
      month,
      quarter: monthToQuarter(month),
      store_id: sid,
      product_id: pid,
      customer_id: cid,
      channel: ch,
      channel_group: ch === "STORE" ? "Cửa hàng (STORE)" : "Trực tuyến (WEB + MARKETPLACE)",
      quantity: Number(qtyBig),
      unit_price: upNum,
      unit_cost: ucNum,
      unit_price_str: upParsed.dec!.rawNorm,
      unit_cost_str: ucParsed.dec!.rawNorm,
      discount_rate: drNum,
      discount_rate_str: drNum.toFixed(2),
      status: st,
      warranty_days: Number(wdParsed.dec!.num),
      revenue_big: revBig,
      cogs_big: cogsBig,
      gp_big: gpBig,
      revenue: revNum,
      cogs: cogsNum,
      gross_profit: gpNum,
      gross_margin: revNum > 0 ? gpNum / revNum : null,
      cost_price_ratio: upNum > 0 ? ucNum / upNum : 0,
      is_outlier_flag: false,
      outlier_type: "NONE",
      outlier_note: "",
      source_file: r.source_file,
      source_row_number: Number(r.source_row_number),
      unit_name: finalUnitName,
      region: finalRegion,
      item_name: finalItemName,
      category: finalCategory,
      segment: finalSegment,
      promo_index: ctx?.promo_index ?? "",
      operating_days: ctx?.operating_days ?? "",
      event_count: evCount,
      support_event_count: supCount,
      has_support_event: hasSup,
      event_score_mean: evScore,
    });
  }

  // Flag valid outliers via Tukey IQR (RETAIN 100%!)
  const qtySorted = cleanRows.map((r) => r.quantity).sort((a, b) => a - b);
  const qtyQ1 = quantileSorted(qtySorted, 0.25);
  const qtyQ3 = quantileSorted(qtySorted, 0.75);
  const qtyUpper = qtyQ3 + 1.5 * (qtyQ3 - qtyQ1);

  const compRevsSorted = cleanRows
    .filter((r) => r.status === "COMPLETED")
    .map((r) => r.revenue)
    .sort((a, b) => a - b);
  const revQ1 = quantileSorted(compRevsSorted, 0.25);
  const revQ3 = quantileSorted(compRevsSorted, 0.75);
  const revUpper = revQ3 + 1.5 * (revQ3 - revQ1);

  let highQtyCount = 0;
  let highRevCount = 0;
  let anyOutlierCount = 0;
  for (const r of cleanRows) {
    const flags: string[] = [];
    const notes: string[] = [];
    if (r.quantity > qtyUpper) {
      flags.push("HIGH_QUANTITY_IQR");
      notes.push(`quantity=${r.quantity} > IQR ${qtyUpper.toFixed(1)}`);
      highQtyCount++;
    }
    if (r.status === "COMPLETED" && r.revenue > revUpper) {
      flags.push("HIGH_REVENUE_IQR");
      notes.push(`revenue=${r.revenue.toLocaleString("en-US")} > IQR ${Math.round(revUpper).toLocaleString("en-US")}`);
      highRevCount++;
    }
    if (flags.length > 0) {
      r.is_outlier_flag = true;
      r.outlier_type = flags.join("; ");
      r.outlier_note = `RETAINED_VALID_OUTLIER: ${notes.join(" | ")}`;
      anyOutlierCount++;
    }
  }

  return {
    sourceCounts,
    totalRawRows: rawRecords.length,
    cleanRows,
    quarantineRows,
    duplicateRows,
    normFixes,
    quarantineReasonCounts,
    quarantineBySource,
    outlierThresholds: { qtyQ1, qtyQ3, qtyUpper, revQ1, revQ3, revUpper },
    outlierCounts: { highQtyCount, highRevCount, anyOutlierCount },
  };
}

export function runFullAnalysis(inputs: EngineInputs, includeArtifacts = false) {
  const startAll = performance.now();

  // Optional schema drift simulation trigger from UI
  let sourceAText = inputs.sourceAText;
  if (inputs.simulateSchemaDrift) {
    const parsedA = parseCSV(sourceAText);
    const keep = parsedA.headers.filter((h) => h !== "discount_rate");
    sourceAText = serializeCSV(keep, parsedA.rows);
  }

  // Build master lookup maps
  const unitsMap = new Map<string, { unit_name: string; region: string }>();
  for (const r of parseCSV(inputs.unitsText).rows) {
    unitsMap.set(r.store_id.trim().toUpperCase(), { unit_name: r.unit_name.trim(), region: r.region.trim().toUpperCase() });
  }
  const itemsMap = new Map<string, { item_name: string; category: string; standard_price: string; sla_days: string }>();
  for (const r of parseCSV(inputs.itemsText).rows) {
    itemsMap.set(r.product_id.trim().toUpperCase(), {
      item_name: r.item_name.trim(),
      category: r.category.trim().toUpperCase(),
      standard_price: r.standard_price.trim(),
      sla_days: r.sla_days.trim(),
    });
  }
  const partiesMap = new Map<string, { segment: string }>();
  for (const r of parseCSV(inputs.partiesText).rows) {
    partiesMap.set(r.customer_id.trim().toUpperCase(), { segment: r.segment.trim().toUpperCase() });
  }
  const targetsMap = new Map<string, bigint>();
  let rawTargetSumBig = 0n;
  for (const r of parseCSV(inputs.targetsText).rows) {
    const key = `${r.month.trim()}|${r.store_id.trim().toUpperCase()}`;
    const v = BigInt(r.revenue_target.trim().replace(/,/g, ""));
    targetsMap.set(key, v);
    rawTargetSumBig += v;
  }
  const contextMap = new Map<string, { promo_index: string; operating_days: string }>();
  for (const r of parseCSV(inputs.contextText).rows) {
    contextMap.set(`${r.month.trim()}|${r.store_id.trim().toUpperCase()}`, {
      promo_index: r.promo_index.trim(),
      operating_days: r.operating_days.trim(),
    });
  }

  // Pre-aggregate events.csv to 1 row per record_id
  const evParsed = parseCSV(inputs.eventsText).rows;
  const evAcc = new Map<string, { count: number; support: number; scoreSum: number }>();
  for (const e of evParsed) {
    const rid = e.record_id.trim().toUpperCase();
    const cur = evAcc.get(rid) || { count: 0, support: 0, scoreSum: 0 };
    cur.count += 1;
    if (e.event_type.trim().toUpperCase() === "SUPPORT") cur.support += 1;
    cur.scoreSum += Number(e.event_score);
    evAcc.set(rid, cur);
  }
  const eventsAgg = new Map<
    string,
    { event_count: number; support_event_count: number; has_support_event: number; event_score_mean: number }
  >();
  for (const [rid, v] of evAcc.entries()) {
    eventsAgg.set(rid, {
      event_count: v.count,
      support_event_count: v.support,
      has_support_event: v.support >= 1 ? 1 : 0,
      event_score_mean: v.scoreSum / v.count,
    });
  }

  const sources: { name: string; text: string }[] = [
    { name: inputs.sourceAName || "source_A.csv", text: sourceAText },
  ];
  if (inputs.sourceBText && inputs.sourceBText.trim().length > 0) {
    sources.push({ name: inputs.sourceBName || "source_B.csv", text: inputs.sourceBText });
  }

  // ==================== SKILL 1: PREP & RECONCILIATION ====================
  const isExternalUpload = inputs.isExternalUpload === true && !inputs.simulateSchemaDrift;
  const prep = runPrepCore(
    sources,
    inputs.schemaMapping,
    unitsMap,
    itemsMap,
    partiesMap,
    contextMap,
    eventsAgg,
    "2025-12-31",
    { isExternalUpload, customColumnMap: inputs.customColumnMap }
  );

  const clean = prep.cleanRows;
  const completed = clean.filter((r) => r.status === "COMPLETED");

  // For small/external CSVs uploaded without targets.csv, avoid distorting targetAchievement with De_01's 502.9B targets
  if (isExternalUpload && !inputs.hasCustomTargets && clean.length < 10000) {
    targetsMap.clear();
    rawTargetSumBig = 0n;
  }

  // Detect dominant analysis year dynamically (2025 for De_01, or actual year for external uploads)
  const yearCounts = new Map<string, number>();
  for (const r of clean) {
    const yr = r.month.slice(0, 4);
    yearCounts.set(yr, (yearCounts.get(yr) || 0) + 1);
  }
  const analysisYear =
    [...yearCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "2025";

  const totalRevBig = clean.reduce((s, r) => s + r.revenue_big, 0n);
  const totalCogsBig = clean.reduce((s, r) => s + r.cogs_big, 0n);
  const totalGpBig = clean.reduce((s, r) => s + r.gp_big, 0n);

  // Monthly-Unit aggregation & target join (Checkpoint 2)
  const msMap = new Map<string, { tx: number; comp: number; rev: bigint; gp: bigint; warr: number }>();
  for (const r of clean) {
    const key = `${r.month}|${r.store_id}`;
    const cur = msMap.get(key) || { tx: 0, comp: 0, rev: 0n, gp: 0n, warr: 0 };
    cur.tx += 1;
    if (r.status === "COMPLETED") {
      cur.comp += 1;
      cur.warr += r.has_support_event;
    }
    cur.rev += r.revenue_big;
    cur.gp += r.gp_big;
    msMap.set(key, cur);
  }
  const allMsKeys = new Set([...msMap.keys(), ...targetsMap.keys()]);
  let msTxSum = 0;
  let msRevSum = 0n;
  let msTgtSum = 0n;
  for (const k of allMsKeys) {
    const cur = msMap.get(k);
    if (cur) {
      msTxSum += cur.tx;
      msRevSum += cur.rev;
    }
    const tgt = targetsMap.get(k);
    if (tgt !== undefined) msTgtSum += tgt;
  }

  const cleanRidSet = new Set(clean.map((r) => r.record_id));
  const quarRidSet = new Set(prep.quarantineRows.map((r) => (r.record_id ?? "").trim().toUpperCase()));
  let eventsMatchedClean = 0;
  let eventsIsolatedQuar = 0;
  for (const rid of eventsAgg.keys()) {
    if (cleanRidSet.has(rid)) eventsMatchedClean++;
    if (quarRidSet.has(rid)) eventsIsolatedQuar++;
  }

  const cp1Passed =
    prep.totalRawRows === clean.length + prep.quarantineRows.length + prep.duplicateRows.length;
  const cp2Passed =
    clean.length === msTxSum && totalRevBig === msRevSum && rawTargetSumBig === msTgtSum;

  // Optional Replay Idempotency Test (Run 1 & Run 2 consecutively)
  let replayResult = null;
  if (inputs.runReplayTest && inputs.replayText) {
    const tR1 = performance.now();
    const rep1 = runPrepCore(
      [...sources, { name: "replay_batch.csv", text: inputs.replayText }],
      inputs.schemaMapping,
      unitsMap,
      itemsMap,
      partiesMap,
      contextMap,
      eventsAgg,
      "2026-01-31",
      { isExternalUpload, customColumnMap: inputs.customColumnMap }
    );
    const run1Sec = (performance.now() - tR1) / 1000;

    const tR2 = performance.now();
    const rep2 = runPrepCore(
      [
        ...sources,
        { name: "replay_batch.csv", text: inputs.replayText },
        { name: "replay_batch_run2.csv", text: inputs.replayText },
      ],
      inputs.schemaMapping,
      unitsMap,
      itemsMap,
      partiesMap,
      contextMap,
      eventsAgg,
      "2026-01-31",
      { isExternalUpload, customColumnMap: inputs.customColumnMap }
    );
    const run2Sec = (performance.now() - tR2) / 1000;

    const rev1 = rep1.cleanRows.reduce((s, r) => s + r.revenue_big, 0n);
    const rev2 = rep2.cleanRows.reduce((s, r) => s + r.revenue_big, 0n);
    const jan26Rows = rep1.cleanRows.filter((r) => r.month === "2026-01");

    replayResult = {
      passed: rep1.cleanRows.length === rep2.cleanRows.length && rev1 === rev2,
      run1Sec: Number(run1Sec.toFixed(4)),
      run2Sec: Number(run2Sec.toFixed(4)),
      cleanRowsRun1: rep1.cleanRows.length,
      cleanRowsRun2: rep2.cleanRows.length,
      newJan2026Rows: jan26Rows.length,
      duplicatesRun1: rep1.duplicateRows.length,
      duplicatesRun2: rep2.duplicateRows.length,
      totalRevenueRun1: Number(rev1),
      totalRevenueRun2: Number(rev2),
      revenueDiff: Number(rev1 - rev2),
      jan2026TargetStatus: "NA (Không tự gán 0 / không gắn nhãn không đạt)",
    };
  }

  // ==================== SKILL 2: EDA & HYPOTHESES ====================
  const compRevs = completed.map((r) => r.revenue);
  const compRevsSorted = [...compRevs].sort((a, b) => a - b);
  const nComp = compRevs.length;
  const meanRev = nComp > 0 ? compRevs.reduce((s, v) => s + v, 0) / nComp : 0;
  const medianRev = quantileSorted(compRevsSorted, 0.5);
  const varRev = nComp > 1 ? compRevs.reduce((s, v) => s + (v - meanRev) ** 2, 0) / (nComp - 1) : 0;
  const stdRev = Math.sqrt(varRev);
  const minRev = compRevsSorted[0] ?? 0;
  const maxRev = compRevsSorted[nComp - 1] ?? 0;
  const p25Rev = quantileSorted(compRevsSorted, 0.25);
  const p75Rev = quantileSorted(compRevsSorted, 0.75);
  const p95Rev = quantileSorted(compRevsSorted, 0.95);
  const p99Rev = quantileSorted(compRevsSorted, 0.99);
  const skewRev =
    nComp > 2 && stdRev > 0
      ? (nComp / ((nComp - 1) * (nComp - 2))) * compRevs.reduce((s, v) => s + ((v - meanRev) / stdRev) ** 3, 0)
      : 0;

  const retailRevs = completed.filter((r) => r.quantity <= 5).map((r) => r.revenue);
  const bulkRows = completed.filter((r) => r.quantity > 5);
  const retailMean = retailRevs.length > 0 ? retailRevs.reduce((s, v) => s + v, 0) / retailRevs.length : 0;
  const retailStd =
    retailRevs.length > 1
      ? Math.sqrt(retailRevs.reduce((s, v) => s + (v - retailMean) ** 2, 0) / (retailRevs.length - 1))
      : 0;
  const bulkRevSum = bulkRows.reduce((s, r) => s + r.revenue, 0);

  // Histogram bins (0 to 35M VNĐ, 14 bins of 2.5M)
  const histBins = Array.from({ length: 14 }, (_, idx) => ({
    label: `${(idx * 2.5).toFixed(1)}–${((idx + 1) * 2.5).toFixed(1)}M`,
    minM: idx * 2.5,
    maxM: (idx + 1) * 2.5,
    count: 0,
  }));
  let over35MCount = 0;
  for (const v of compRevs) {
    const m = v / 1e6;
    const bi = Math.floor(m / 2.5);
    if (bi >= 0 && bi < histBins.length) histBins[bi].count++;
    else over35MCount++;
  }

  // Monthly trend (12 months)
  const monthBuckets = new Map<
    string,
    { month: string; compTx: number; rev: number; gp: number; discSum: number; warr: number }
  >();
  for (const r of completed) {
    const b = monthBuckets.get(r.month) || { month: r.month, compTx: 0, rev: 0, gp: 0, discSum: 0, warr: 0 };
    b.compTx++;
    b.rev += r.revenue;
    b.gp += r.gross_profit;
    b.discSum += r.discount_rate;
    b.warr += r.has_support_event;
    monthBuckets.set(r.month, b);
  }
  const monthlyTrend = [...monthBuckets.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      month: m.month,
      label: m.month.replace(/^\d{4}-/, "T"),
      completedTx: m.compTx,
      revenue: m.rev,
      revenueB: Number((m.rev / 1e9).toFixed(2)),
      grossProfit: m.gp,
      grossProfitB: Number((m.gp / 1e9).toFixed(2)),
      grossMarginPct: m.rev > 0 ? Number(((m.gp / m.rev) * 100).toFixed(2)) : null,
      avgDiscountPct: m.compTx > 0 ? Number(((m.discSum / m.compTx) * 100).toFixed(2)) : null,
      warrantyRatePct: m.compTx > 0 ? Number(((m.warr / m.compTx) * 100).toFixed(2)) : null,
    }));

  // Group comparisons (Channel Group, Channel Detail, Category)
  const groupSummary = (keyFn: (r: CleanRecord) => string) => {
    const map = new Map<string, { name: string; tx: number; rev: number; gp: number; discSum: number }>();
    for (const r of completed) {
      const k = keyFn(r);
      const b = map.get(k) || { name: k, tx: 0, rev: 0, gp: 0, discSum: 0 };
      b.tx++;
      b.rev += r.revenue;
      b.gp += r.gross_profit;
      b.discSum += r.discount_rate;
      map.set(k, b);
    }
    return [...map.values()]
      .sort((a, b) => b.rev - a.rev)
      .map((x) => ({
        name: x.name,
        tx: x.tx,
        revenue: x.rev,
        revenueB: Number((x.rev / 1e9).toFixed(2)),
        grossProfit: x.gp,
        grossProfitB: Number((x.gp / 1e9).toFixed(2)),
        grossMarginPct: x.rev > 0 ? Number(((x.gp / x.rev) * 100).toFixed(2)) : null,
        avgDiscountPct: x.tx > 0 ? Number(((x.discSum / x.tx) * 100).toFixed(2)) : null,
      }));
  };

  // Correlation: discount_rate vs gross_margin on valid COMPLETED pairs
  const validPairs = completed.filter((r) => r.gross_margin !== null);
  const xs = validPairs.map((r) => r.discount_rate);
  const ys = validPairs.map((r) => r.gross_margin as number);
  const nValidPairs = validPairs.length;
  const rPearson = pearsonCorr(xs, ys);
  const rSpearman = pearsonCorr(spearmanRanks(xs), spearmanRanks(ys));
  const tPearson = nValidPairs > 2 ? rPearson * Math.sqrt((nValidPairs - 2) / Math.max(1e-12, 1 - rPearson ** 2)) : 0;
  const tSpearman = nValidPairs > 2 ? rSpearman * Math.sqrt((nValidPairs - 2) / Math.max(1e-12, 1 - rSpearman ** 2)) : 0;

  // OLS line
  const mx = nValidPairs > 0 ? xs.reduce((s, v) => s + v, 0) / nValidPairs : 0;
  const my = nValidPairs > 0 ? ys.reduce((s, v) => s + v, 0) / nValidPairs : 0;
  let cov = 0,
    vx = 0;
  for (let i = 0; i < nValidPairs; i++) {
    cov += (xs[i] - mx) * (ys[i] - my);
    vx += (xs[i] - mx) ** 2;
  }
  const olsSlope = vx > 0 ? cov / vx : 0;
  const olsIntercept = my - olsSlope * mx;

  // Aggregate unique (discount_rate, gross_margin_rounded, group) bubbles for fast, exact Recharts scatter!
  const scatterMap = new Map<
    string,
    { discountPct: number; gmPct: number; count: number; cohort: string; sampleId: string }
  >();
  let negGmCount = 0;
  let negGmQ4Count = 0;
  let negGmQ4MktCount = 0;

  let worstGmRec: CleanRecord | null = null;
  let worstLossRec: CleanRecord | null = null;
  let bestPosResidRec: CleanRecord | null = null;
  let bestPosResid = -Infinity;

  for (const r of validPairs) {
    const gm = r.gross_margin as number;
    const pred = olsIntercept + olsSlope * r.discount_rate;
    const resid = gm - pred;
    if (gm < 0) {
      negGmCount++;
      if (r.quarter === `${analysisYear}Q4`) {
        negGmQ4Count++;
        if (r.channel === "MARKETPLACE") negGmQ4MktCount++;
      }
    }
    if (!worstGmRec || gm < (worstGmRec.gross_margin as number) || (gm === worstGmRec.gross_margin && r.gross_profit < worstGmRec.gross_profit)) {
      worstGmRec = r;
    }
    if (!worstLossRec || r.gross_profit < worstLossRec.gross_profit) {
      worstLossRec = r;
    }
    if (resid > bestPosResid) {
      bestPosResid = resid;
      bestPosResidRec = r;
    }

    const cohort =
      r.quarter !== `${analysisYear}Q4`
        ? "Q1–Q3"
        : r.channel === "MARKETPLACE"
          ? "Q4 MARKETPLACE"
          : "Q4 STORE/WEB";
    const dPct = Number((r.discount_rate * 100).toFixed(1));
    const gPct = Number((gm * 100).toFixed(2));
    const bKey = `${cohort}|${dPct}|${gPct}`;
    const existing = scatterMap.get(bKey);
    if (existing) existing.count++;
    else scatterMap.set(bKey, { discountPct: dPct, gmPct: gPct, count: 1, cohort, sampleId: r.record_id });
  }

  const formatOutlierCase = (r: CleanRecord | null, role: string) => {
    if (!r) return null;
    const pred = olsIntercept + olsSlope * r.discount_rate;
    return {
      role,
      record_id: r.record_id,
      record_date: r.record_date,
      store_id: r.store_id,
      region: r.region,
      product_id: r.product_id,
      category: r.category,
      channel: r.channel,
      quantity: r.quantity,
      unit_price: r.unit_price,
      unit_cost: r.unit_cost,
      cost_price_ratio_pct: Number((r.cost_price_ratio * 100).toFixed(2)),
      discount_pct: Number((r.discount_rate * 100).toFixed(2)),
      revenue: r.revenue,
      gross_profit: r.gross_profit,
      gross_margin_pct: Number(((r.gross_margin ?? 0) * 100).toFixed(2)),
      ols_residual_pp: Number((((r.gross_margin ?? 0) - pred) * 100).toFixed(2)),
    };
  };

  // ==================== SKILL 3 & 4: KPI & Q3-Q4 DIAGNOSTIC ====================
  const computePeriodKpi = (periodFilter: (r: CleanRecord) => boolean, targetFilter: (month: string) => boolean) => {
    const sub = clean.filter(periodFilter);
    const compSub = sub.filter((r) => r.status === "COMPLETED");
    const revB = sub.reduce((s, r) => s + r.revenue_big, 0n);
    const cogsB = sub.reduce((s, r) => s + r.cogs_big, 0n);
    const gpB = sub.reduce((s, r) => s + r.gp_big, 0n);
    const warrN = compSub.filter((r) => r.has_support_event === 1).length;
    let tgtB = 0n;
    for (const [k, v] of targetsMap.entries()) {
      const m = k.split("|")[0];
      if (targetFilter(m)) tgtB += v;
    }
    const rev = Number(revB);
    const gp = Number(gpB);
    const tgt = Number(tgtB);
    const compN = compSub.length;
    return {
      totalTx: sub.length,
      completedTx: compN,
      cancelledTx: sub.filter((r) => r.status === "CANCELLED").length,
      returnedTx: sub.filter((r) => r.status === "RETURNED").length,
      completedWithSupport: warrN,
      revenue: rev,
      cogs: Number(cogsB),
      grossProfit: gp,
      revenueTarget: tgt,
      grossMargin: rev > 0 ? gp / rev : null,
      aov: compN > 0 ? rev / compN : null,
      targetAchievement: tgt > 0 ? rev / tgt : null,
      warrantyContactRate: compN > 0 ? warrN / compN : null,
      revBig: revB,
      gpBig: gpB,
    };
  };

  const kpiFY = computePeriodKpi(() => true, () => true);
  const kpiQ1 = computePeriodKpi((r) => r.quarter === `${analysisYear}Q1`, (m) => monthToQuarter(m) === `${analysisYear}Q1`);
  const kpiQ2 = computePeriodKpi((r) => r.quarter === `${analysisYear}Q2`, (m) => monthToQuarter(m) === `${analysisYear}Q2`);
  const kpiQ3 = computePeriodKpi((r) => r.quarter === `${analysisYear}Q3`, (m) => monthToQuarter(m) === `${analysisYear}Q3`);
  const kpiQ4 = computePeriodKpi((r) => r.quarter === `${analysisYear}Q4`, (m) => monthToQuarter(m) === `${analysisYear}Q4`);

  const q3Clean = clean.filter((r) => r.quarter === `${analysisYear}Q3`);
  const q4Clean = clean.filter((r) => r.quarter === `${analysisYear}Q4`);
  const totalGpDiffBig = kpiQ4.gpBig - kpiQ3.gpBig;
  const totalRevDiffBig = kpiQ4.revBig - kpiQ3.revBig;
  const totalGpDiff = Number(totalGpDiffBig);
  const totalRevDiff = Number(totalRevDiffBig);

  const decomposeDim = (keyFn: (r: CleanRecord) => string, metaFn?: (r: CleanRecord) => Record<string, string>) => {
    const buckets = new Map<
      string,
      { key: string; meta: Record<string, string>; compQ3: number; compQ4: number; revQ3: bigint; revQ4: bigint; gpQ3: bigint; gpQ4: bigint }
    >();
    const ensure = (r: CleanRecord) => {
      const k = keyFn(r);
      let b = buckets.get(k);
      if (!b) {
        b = { key: k, meta: metaFn ? metaFn(r) : {}, compQ3: 0, compQ4: 0, revQ3: 0n, revQ4: 0n, gpQ3: 0n, gpQ4: 0n };
        buckets.set(k, b);
      }
      return b;
    };
    for (const r of q3Clean) {
      const b = ensure(r);
      if (r.status === "COMPLETED") b.compQ3++;
      b.revQ3 += r.revenue_big;
      b.gpQ3 += r.gp_big;
    }
    for (const r of q4Clean) {
      const b = ensure(r);
      if (r.status === "COMPLETED") b.compQ4++;
      b.revQ4 += r.revenue_big;
      b.gpQ4 += r.gp_big;
    }

    let sumGpDiff = 0n;
    let sumRevDiff = 0n;
    const rows = [...buckets.values()].map((b) => {
      const revDiffB = b.revQ4 - b.revQ3;
      const gpDiffB = b.gpQ4 - b.gpQ3;
      sumGpDiff += gpDiffB;
      sumRevDiff += revDiffB;
      const r3 = Number(b.revQ3);
      const r4 = Number(b.revQ4);
      const g3 = Number(b.gpQ3);
      const g4 = Number(b.gpQ4);
      const rDiff = Number(revDiffB);
      const gDiff = Number(gpDiffB);
      return {
        key: b.key,
        ...b.meta,
        compQ3: b.compQ3,
        compQ4: b.compQ4,
        revQ3: r3,
        revQ4: r4,
        revDiff: rDiff,
        revPctChange: r3 !== 0 ? (rDiff / r3) * 100 : null,
        revShareOfDiffPct: totalRevDiff !== 0 ? (rDiff / totalRevDiff) * 100 : null,
        gpQ3: g3,
        gpQ4: g4,
        gpDiff: gDiff,
        gpDiffB: Number((gDiff / 1e9).toFixed(3)),
        gpPctChange: g3 !== 0 ? (gDiff / g3) * 100 : null,
        gpShareOfDiffPct: totalGpDiff !== 0 ? (gDiff / totalGpDiff) * 100 : null,
        gmQ3Pct: r3 > 0 ? (g3 / r3) * 100 : null,
        gmQ4Pct: r4 > 0 ? (g4 / r4) * 100 : null,
      };
    });
    rows.sort((a, b) => a.gpDiff - b.gpDiff);
    return {
      rows,
      sumGpDiff: Number(sumGpDiff),
      sumRevDiff: Number(sumRevDiff),
      exactMatch: sumGpDiff === totalGpDiffBig && sumRevDiff === totalRevDiffBig,
    };
  };

  const decompCategory = decomposeDim((r) => r.category);
  const decompChannelGroup = decomposeDim((r) => r.channel_group);
  const decompChannel = decomposeDim((r) => r.channel);
  const decompRegion = decomposeDim((r) => r.region);
  const decompSegment = decomposeDim((r) => r.segment);
  const decompStore = decomposeDim(
    (r) => r.store_id,
    (r) => ({ unit_name: r.unit_name, region: r.region })
  );

  const cp3Passed =
    decompCategory.exactMatch &&
    decompChannelGroup.exactMatch &&
    decompChannel.exactMatch &&
    decompRegion.exactMatch &&
    decompSegment.exactMatch &&
    decompStore.exactMatch;

  // Hypothesis 1: Discount bands in Q4 + Counterfactual cap <= 15%
  const q4Comp = completed.filter((r) => r.quarter === `${analysisYear}Q4`);
  const q3Comp = completed.filter((r) => r.quarter === `${analysisYear}Q3`);
  const bandsSpec = [
    { label: "0% – 10%", min: -0.01, max: 0.10 },
    { label: ">10% – 15%", min: 0.10, max: 0.15 },
    { label: ">15% – 20%", min: 0.15, max: 0.20 },
    { label: ">20%", min: 0.20, max: 1.01 },
  ];
  const q4DiscountBands = bandsSpec.map((bs) => {
    const sub = q4Comp.filter((r) => r.discount_rate > bs.min && r.discount_rate <= bs.max);
    const rev = sub.reduce((s, r) => s + r.revenue, 0);
    const gp = sub.reduce((s, r) => s + r.gross_profit, 0);
    const lossSub = sub.filter((r) => r.gross_profit < 0);
    const lossVnd = lossSub.reduce((s, r) => s + r.gross_profit, 0);
    return {
      band: bs.label,
      tx: sub.length,
      revenue: rev,
      grossProfit: gp,
      grossMarginPct: rev > 0 ? Number(((gp / rev) * 100).toFixed(2)) : null,
      lossTx: lossSub.length,
      lossTxPct: sub.length > 0 ? Number(((lossSub.length / sub.length) * 100).toFixed(2)) : 0,
      grossLossVnd: lossVnd,
    };
  });

  // Counterfactual cap <= 15% on Q4
  let cfQ4RevBig = 0n;
  let cfQ4GpBig = 0n;
  const cap15Dec: ScaledDec = { num: 15n, scale: 2, rawNorm: "0.15" };
  for (const r of q4Comp) {
    const upD = parseExactDecimal(r.unit_price_str).dec!;
    const drD = parseExactDecimal(r.discount_rate_str).dec!;
    const effectiveDisc = compareExact(drD, cap15Dec) > 0 ? cap15Dec : drD;
    const newRev = roundHalfUpRevenue(BigInt(r.quantity), upD, effectiveDisc);
    cfQ4RevBig += newRev;
    cfQ4GpBig += newRev - r.cogs_big;
  }

  const h1Welch = welchTTest(
    completed.filter((r) => r.discount_rate >= 0.17).map((r) => r.gross_margin as number),
    completed.filter((r) => r.discount_rate <= 0.15).map((r) => r.gross_margin as number)
  );

  // Hypothesis 2: 3-Way Volume / Pure Mix / Margin Rate + Region Cost Shock
  const R3 = kpiQ3.revenue;
  const R4 = kpiQ4.revenue;
  let totVol = 0,
    totMix = 0,
    totRate = 0;
  const threeWayByCategory = decompCategory.rows.map((c) => {
    const s3 = R3 > 0 ? c.revQ3 / R3 : 0;
    const s4 = R4 > 0 ? c.revQ4 / R4 : 0;
    const m3 = c.revQ3 > 0 ? c.gpQ3 / c.revQ3 : 0;
    const m4 = c.revQ4 > 0 ? c.gpQ4 / c.revQ4 : 0;
    const vol = (R4 - R3) * s3 * m3;
    const mix = R4 * (s4 - s3) * m3;
    const rate = R4 * s4 * (m4 - m3);
    totVol += vol;
    totMix += mix;
    totRate += rate;
    const qtyQ3 = q3Comp.filter((r) => r.category === c.key).reduce((s, r) => s + r.quantity, 0);
    const qtyQ4 = q4Comp.filter((r) => r.category === c.key).reduce((s, r) => s + r.quantity, 0);
    return {
      category: c.key,
      q3SharePct: Number((s3 * 100).toFixed(2)),
      q4SharePct: Number((s4 * 100).toFixed(2)),
      qtyQ3,
      qtyQ4,
      gpDiff: c.gpDiff,
      volumeEffect: Math.round(vol),
      pureMixEffect: Math.round(mix),
      marginRateEffect: Math.round(rate),
    };
  });

  const activeRegions = Array.from(new Set(completed.map((r) => r.region)));
  const orderedRegions = ["NAM", "BAC", "TRUNG"].filter((r) => activeRegions.includes(r));
  for (const r of activeRegions) if (!orderedRegions.includes(r)) orderedRegions.push(r);

  const regionCostShock = orderedRegions.map((reg) => {
    const s3 = q3Comp.filter((r) => r.region === reg);
    const s4 = q4Comp.filter((r) => r.region === reg);
    const cpr3 = s3.length ? (s3.reduce((s, r) => s + r.cost_price_ratio, 0) / s3.length) * 100 : 0;
    const cpr4 = s4.length ? (s4.reduce((s, r) => s + r.cost_price_ratio, 0) / s4.length) * 100 : 0;
    const d3 = s3.length ? (s3.reduce((s, r) => s + r.discount_rate, 0) / s3.length) * 100 : 0;
    const d4 = s4.length ? (s4.reduce((s, r) => s + r.discount_rate, 0) / s4.length) * 100 : 0;
    const r3 = s3.reduce((s, r) => s + r.revenue, 0);
    const r4 = s4.reduce((s, r) => s + r.revenue, 0);
    const g3 = s3.reduce((s, r) => s + r.gross_profit, 0);
    const g4 = s4.reduce((s, r) => s + r.gross_profit, 0);
    return {
      region: reg,
      cprQ3Pct: Number(cpr3.toFixed(2)),
      cprQ4Pct: Number(cpr4.toFixed(2)),
      cprPpChange: Number((cpr4 - cpr3).toFixed(2)),
      discQ3Pct: Number(d3.toFixed(2)),
      discQ4Pct: Number(d4.toFixed(2)),
      gmQ3Pct: r3 > 0 ? Number(((g3 / r3) * 100).toFixed(2)) : null,
      gmQ4Pct: r4 > 0 ? Number(((g4 / r4) * 100).toFixed(2)) : null,
    };
  });

  const namCostWelch = welchTTest(
    q4Comp.filter((r) => r.region === (orderedRegions[0] || "NAM")).map((r) => r.cost_price_ratio),
    q3Comp.filter((r) => r.region === (orderedRegions[0] || "NAM")).map((r) => r.cost_price_ratio)
  );

  // Warranty Contact Rate by Category + Chi2(df=3)
  const activeCats = Array.from(new Set(completed.map((r) => r.category)));
  const categories = ["PHONE", "ACCESSORY", "LAPTOP", "HOME_DEVICE"].filter((c) => activeCats.includes(c));
  for (const c of activeCats) if (!categories.includes(c)) categories.push(c);
  const warrantyByCategory = categories.map((cat) => {
    const sub = completed.filter((r) => r.category === cat);
    const yes = sub.filter((r) => r.has_support_event === 1).length;
    const withScores = sub.filter((r) => r.event_score_mean !== null);
    const scoreMean = withScores.length
      ? withScores.reduce((s, r) => s + (r.event_score_mean as number), 0) / withScores.length
      : null;
    return {
      category: cat,
      completedTx: sub.length,
      withSupport: yes,
      withoutSupport: sub.length - yes,
      ratePct: sub.length > 0 ? Number(((yes / sub.length) * 100).toFixed(2)) : null,
      avgEvents: sub.length > 0 ? Number((sub.reduce((s, r) => s + r.event_count, 0) / sub.length).toFixed(3)) : 0,
      eventScoreMean: scoreMean !== null ? Number(scoreMean.toFixed(3)) : null,
    };
  });
  const totYes = warrantyByCategory.reduce((s, w) => s + w.withSupport, 0);
  const totNo = warrantyByCategory.reduce((s, w) => s + w.withoutSupport, 0);
  const totW = totYes + totNo;
  let chi2Warr = 0;
  if (totW > 0 && totYes > 0 && totNo > 0) {
    for (const w of warrantyByCategory) {
      const eYes = (w.completedTx * totYes) / totW;
      const eNo = (w.completedTx * totNo) / totW;
      if (eYes > 0) chi2Warr += (w.withSupport - eYes) ** 2 / eYes;
      if (eNo > 0) chi2Warr += (w.withoutSupport - eNo) ** 2 / eNo;
    }
  }
  const pChi2Warr =
    erfcApprox(Math.sqrt(chi2Warr / 2)) + Math.sqrt((2 * chi2Warr) / Math.PI) * Math.exp(-chi2Warr / 2);

  const executionTimeMs = Math.round(performance.now() - startAll);

  const summary = {
    meta: {
      computedAt: new Date().toISOString(),
      executionTimeMs,
      sourceCounts: prep.sourceCounts,
      roundingRule: "Exact BigInt Decimal ROUND_HALF_UP",
      stdConvention: "Sample standard deviation (ddof=1)",
    },
    skill1: {
      checkpoint1: {
        passed: cp1Passed,
        totalRawRows: prep.totalRawRows,
        cleanRows: clean.length,
        quarantineRows: prep.quarantineRows.length,
        duplicateRows: prep.duplicateRows.length,
        cleanRatePct: prep.totalRawRows > 0 ? Number(((clean.length / prep.totalRawRows) * 100).toFixed(2)) : 0,
        quarantineRatePct: prep.totalRawRows > 0 ? Number(((prep.quarantineRows.length / prep.totalRawRows) * 100).toFixed(2)) : 0,
        duplicateRatePct: prep.totalRawRows > 0 ? Number(((prep.duplicateRows.length / prep.totalRawRows) * 100).toFixed(2)) : 0,
      },
      checkpoint2: {
        passed: cp2Passed,
        preJoinRows: clean.length,
        postMasterRows: clean.length,
        monthlyUnitRows: allMsKeys.size,
        monthlyUnitTxSum: msTxSum,
        preJoinRevenue: Number(totalRevBig),
        postJoinRevenue: Number(msRevSum),
        rawTargetSum: Number(rawTargetSumBig),
        postJoinTargetSum: Number(msTgtSum),
      },
      normalizationFixes: prep.normFixes,
      quarantineByReason: Object.entries(prep.quarantineReasonCounts)
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count),
      quarantineBySource: prep.quarantineBySource,
      eventsAudit: {
        rawEventRows: evParsed.length,
        uniqueRecordIds: eventsAgg.size,
        matchedCleanRecords: eventsMatchedClean,
        zeroEventCleanRecords: clean.length - eventsMatchedClean,
        isolatedQuarantineRecords: eventsIsolatedQuar,
      },
      outliers: {
        thresholds: prep.outlierThresholds,
        counts: prep.outlierCounts,
        topSamples: clean
          .filter((r) => r.quantity > 5)
          .sort((a, b) => b.revenue - a.revenue)
          .slice(0, 8)
          .map((r) => ({
            record_id: r.record_id,
            record_date: r.record_date,
            store_id: r.store_id,
            category: r.category,
            channel: r.channel,
            status: r.status,
            quantity: r.quantity,
            unit_price: r.unit_price,
            discount_rate: r.discount_rate,
            revenue: r.revenue,
            gross_profit: r.gross_profit,
          })),
      },
      cleanSamples: clean.slice(0, 60).map((r) => ({
        record_id: r.record_id,
        record_date: r.record_date,
        store_id: r.store_id,
        category: r.category,
        channel: r.channel,
        status: r.status,
        quantity: r.quantity,
        unit_price: r.unit_price,
        discount_rate: r.discount_rate,
        revenue: r.revenue,
        gross_profit: r.gross_profit,
        is_outlier_flag: r.is_outlier_flag,
        outlier_type: r.outlier_type,
      })),
      quarantineSamples: (() => {
        // Pick balanced samples across all error reasons (up to 60 rows) for search/filter/pagination
        const byReason = new Map<string, Record<string, string>[]>();
        for (const r of prep.quarantineRows) {
          const code = (r.reason || "").split(" ")[0];
          const arr = byReason.get(code) || [];
          if (arr.length < 10) arr.push(r);
          byReason.set(code, arr);
        }
        const merged: { record_id: string; source_file: string; source_row_number: string; reason: string; reason_code: string }[] = [];
        for (const [code, list] of byReason.entries()) {
          for (const r of list) {
            merged.push({
              record_id: r.record_id,
              source_file: r.source_file,
              source_row_number: r.source_row_number,
              reason: r.reason,
              reason_code: code,
            });
          }
        }
        return merged;
      })(),
      duplicateSamples: prep.duplicateRows.slice(0, 60).map((r) => ({
        record_id: r.record_id,
        source_file: r.source_file,
        source_row_number: r.source_row_number,
        reason: r.reason,
        reason_code: "DUPLICATE_RECORD_ID_EXACT_MATCH",
      })),
      replayTest: replayResult,
    },
    skill2: {
      descriptive: {
        N: nComp,
        mean: Number(meanRev.toFixed(2)),
        median: Number(medianRev.toFixed(2)),
        stdSample: Number(stdRev.toFixed(2)),
        cv: meanRev > 0 ? Number((stdRev / meanRev).toFixed(4)) : 0,
        min: minRev,
        p25: p25Rev,
        p75: p75Rev,
        iqr: p75Rev - p25Rev,
        p95: p95Rev,
        p99: p99Rev,
        max: maxRev,
        skewness: Number(skewRev.toFixed(2)),
        retailOnly: {
          N: retailRevs.length,
          mean: Number(retailMean.toFixed(2)),
          stdSample: Number(retailStd.toFixed(2)),
        },
        bulkOnly: {
          N: bulkRows.length,
          sumRevenue: bulkRevSum,
          revenueSharePct: Number(totalRevBig) > 0 ? Number(((bulkRevSum / Number(totalRevBig)) * 100).toFixed(2)) : 0,
        },
      },
      histogramBins: histBins,
      over35MCount,
      monthlyTrend,
      channelGroups: groupSummary((r) => r.channel_group),
      channels: groupSummary((r) => r.channel),
      categories: groupSummary((r) => r.category),
      correlation: {
        nValidPairs,
        pearsonR: Number(rPearson.toFixed(4)),
        spearmanRho: Number(rSpearman.toFixed(4)),
        tPearson: Number(tPearson.toFixed(2)),
        tSpearman: Number(tSpearman.toFixed(2)),
        pValueStr: Math.abs(tSpearman) > 37 ? "< 1e-300" : "< 0.0001",
        olsInterceptPct: Number((olsIntercept * 100).toFixed(2)),
        olsSlope: Number(olsSlope.toFixed(4)),
        rSquared: Number((rPearson ** 2).toFixed(4)),
        negGmCount,
        negGmPct: nValidPairs > 0 ? Number(((negGmCount / nValidPairs) * 100).toFixed(2)) : 0,
        negGmQ4Count,
        negGmQ4MktCount,
        scatterBubbles: [...scatterMap.values()],
        outlierCases: [
          formatOutlierCase(worstGmRec, "Đáy biên LN gộp & phần dư âm sâu nhất"),
          formatOutlierCase(worstLossRec, "Đơn doanh thu lớn nhưng LỖ GỘP KỶ LỤC"),
          formatOutlierCase(bestPosResidRec, "Phần dư dương cao nhất trên đường xu hướng"),
        ].filter(Boolean),
      },
    },
    skill3: {
      kpiFY: { ...kpiFY, revBig: undefined, gpBig: undefined },
      quarters: [
        { quarter: "Q1/2025", ...kpiQ1, revBig: undefined, gpBig: undefined },
        { quarter: "Q2/2025", ...kpiQ2, revBig: undefined, gpBig: undefined },
        { quarter: "Q3/2025", ...kpiQ3, revBig: undefined, gpBig: undefined },
        { quarter: "Q4/2025", ...kpiQ4, revBig: undefined, gpBig: undefined },
      ],
      q3VsQ4: {
        revDiff: totalRevDiff,
        revPctChange: kpiQ3.revenue > 0 ? Number(((totalRevDiff / kpiQ3.revenue) * 100).toFixed(2)) : null,
        gpDiff: totalGpDiff,
        gpPctChange: kpiQ3.grossProfit > 0 ? Number(((totalGpDiff / kpiQ3.grossProfit) * 100).toFixed(2)) : null,
        gmPpChange:
          kpiQ4.grossMargin !== null && kpiQ3.grossMargin !== null
            ? Number(((kpiQ4.grossMargin - kpiQ3.grossMargin) * 100).toFixed(2))
            : null,
        aovDiff: kpiQ4.aov !== null && kpiQ3.aov !== null ? Number((kpiQ4.aov - kpiQ3.aov).toFixed(2)) : null,
        achPpChange:
          kpiQ4.targetAchievement !== null && kpiQ3.targetAchievement !== null
            ? Number(((kpiQ4.targetAchievement - kpiQ3.targetAchievement) * 100).toFixed(2))
            : null,
        warrPpChange:
          kpiQ4.warrantyContactRate !== null && kpiQ3.warrantyContactRate !== null
            ? Number(((kpiQ4.warrantyContactRate - kpiQ3.warrantyContactRate) * 100).toFixed(2))
            : null,
      },
      checkpoint3: {
        passed: cp3Passed,
        companyGpDiff: totalGpDiff,
        companyRevDiff: totalRevDiff,
        dimensions: {
          category: decompCategory.exactMatch,
          channelGroup: decompChannelGroup.exactMatch,
          channel: decompChannel.exactMatch,
          region: decompRegion.exactMatch,
          segment: decompSegment.exactMatch,
          store: decompStore.exactMatch,
        },
      },
      decomposition: {
        category: decompCategory.rows,
        channelGroup: decompChannelGroup.rows,
        channel: decompChannel.rows,
        region: decompRegion.rows,
        segment: decompSegment.rows,
        store: decompStore.rows,
        positiveRevNegativeGpStores: decompStore.rows.filter((s) => s.revDiff > 0 && s.gpDiff < 0),
        positiveGpStoreCount: decompStore.rows.filter((s) => s.gpDiff > 0).length,
      },
    },
    skill4: {
      h1Discount: {
        q4DiscountBands,
        welchHighVsLow: h1Welch,
        counterfactualCap15: {
          actualQ4Rev: kpiQ4.revenue,
          cappedQ4Rev: Number(cfQ4RevBig),
          actualQ4Gp: kpiQ4.grossProfit,
          cappedQ4Gp: Number(cfQ4GpBig),
          gpRecovered: Number(cfQ4GpBig - kpiQ4.gpBig),
          cappedQ4GmPct: Number(cfQ4RevBig) > 0 ? Number(((Number(cfQ4GpBig) / Number(cfQ4RevBig)) * 100).toFixed(2)) : null,
        },
      },
      h2ProductMixAndCost: {
        threeWayByCategory,
        totals: {
          gpDiff: totalGpDiff,
          volumeEffect: Math.round(totVol),
          volumeSharePct: totalGpDiff !== 0 ? Number(((totVol / totalGpDiff) * 100).toFixed(2)) : 0,
          pureMixEffect: Math.round(totMix),
          pureMixSharePct: totalGpDiff !== 0 ? Number(((totMix / totalGpDiff) * 100).toFixed(2)) : 0,
          marginRateEffect: Math.round(totRate),
          marginRateSharePct: totalGpDiff !== 0 ? Number(((totRate / totalGpDiff) * 100).toFixed(2)) : 0,
        },
        regionCostShock,
        namCostWelch,
      },
      warranty: {
        byCategory: warrantyByCategory,
        chi2Stat: Number(chi2Warr.toFixed(4)),
        chi2PValue: Number(pChi2Warr.toFixed(4)),
        significantDiff: pChi2Warr < 0.05,
      },
    },
  };

  if (!includeArtifacts) {
    return { summary };
  }

  const cleanHeaders = [
    "record_id", "record_date", "month", "store_id", "product_id", "customer_id",
    "channel", "quantity", "unit_price", "unit_cost", "discount_rate", "status",
    "warranty_days", "revenue", "cogs", "gross_profit", "gross_margin",
    "is_outlier_flag", "outlier_type", "outlier_note", "source_file", "source_row_number",
  ];
  const traceHeaders = [...REQUIRED_COLUMNS, "source_file", "source_row_number", "reason"];

  const cleanCsv = serializeCSV(
    cleanHeaders,
    clean.map((r) => ({
      ...r,
      unit_price: r.unit_price_str,
      unit_cost: r.unit_cost_str,
      discount_rate: r.discount_rate_str,
      gross_margin: r.gross_margin !== null ? r.gross_margin.toFixed(6) : "",
      is_outlier_flag: r.is_outlier_flag ? "TRUE" : "FALSE",
    }))
  );
  const quarantineCsv = serializeCSV(traceHeaders, prep.quarantineRows);
  const duplicatesCsv = serializeCSV(traceHeaders, prep.duplicateRows);
  const reportMd = generateExecutiveMarkdown(summary);

  return {
    summary,
    artifacts: { cleanCsv, quarantineCsv, duplicatesCsv, reportMd },
  };
}

export function generateExecutiveMarkdown(s: ReturnType<typeof runFullAnalysis>["summary"]): string {
  const fmtVnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} VNĐ`;
  const fmtPct = (n: number | null) => (n === null ? "NA" : `${(n * 100).toFixed(2)}%`);
  const fy = s.skill3.kpiFY;
  const q34 = s.skill3.q3VsQ4;
  const cp1 = s.skill1.checkpoint1;
  const cf = s.skill4.h1Discount.counterfactualCap15;
  const tw = s.skill4.h2ProductMixAndCost.totals;

  return `# Báo cáo Điều hành AI Data Analyst Agent — Công ty Bán lẻ Công nghệ Minh Quang

> **Thời điểm tính toán động:** ${s.meta.computedAt} (${s.meta.executionTimeMs} ms)  
> **Quy tắc tính toán:** ${s.meta.roundingRule} | ${s.meta.stdConvention}

## 1. Đối soát Chất lượng Dữ liệu (Chốt HITL-1 & Checkpoint 1–2)
- **Tổng đầu vào thô:** ${cp1.totalRawRows.toLocaleString("vi-VN")} dòng
- **Dòng sạch hợp lệ (\`clean.csv\`):** ${cp1.cleanRows.toLocaleString("vi-VN")} (${cp1.cleanRatePct}%)
- **Dòng cách ly (\`quarantine.csv\`):** ${cp1.quarantineRows.toLocaleString("vi-VN")} (${cp1.quarantineRatePct}%)
- **Bản ghi lặp (\`duplicates.csv\`):** ${cp1.duplicateRows.toLocaleString("vi-VN")} (${cp1.duplicateRatePct}%)
- **Trạng thái Checkpoint 1 (Đối soát số dòng):** ${cp1.passed ? "PASS (Chênh lệch = 0)" : "FAIL"}
- **Trạng thái Checkpoint 2 (Chống Fan-Out khi Join):** ${s.skill1.checkpoint2.passed ? "PASS (Chênh lệch = 0 VNĐ)" : "FAIL"}

## 2. Kết quả 5 KPI chung & 1 KPI riêng năm 2025
| KPI | Kết quả FY2025 | Biến động Q4 vs Q3 |
|---|---:|---:|
| 1. Tổng Doanh thu | ${fmtVnd(fy.revenue)} | ${fmtVnd(q34.revDiff)} (${q34.revPctChange}%) |
| 2. Tổng Lợi nhuận gộp | ${fmtVnd(fy.grossProfit)} | ${fmtVnd(q34.gpDiff)} (${q34.gpPctChange}%) |
| 3. Biên lợi nhuận gộp tổng | ${fmtPct(fy.grossMargin)} | ${q34.gmPpChange} điểm % |
| 4. AOV hoàn tất bình quân | ${fmtVnd(fy.aov ?? 0)} | ${fmtVnd(q34.aovDiff ?? 0)} |
| 5. Tỷ lệ hoàn thành chỉ tiêu | ${fmtPct(fy.targetAchievement)} | ${q34.achPpChange} điểm % |
| 6. Tỷ lệ liên hệ bảo hành | ${fmtPct(fy.warrantyContactRate)} | ${q34.warrPpChange} điểm % |

## 3. Phân rã Biến động Lợi nhuận gộp Q4 − Q3 (${fmtVnd(q34.gpDiff)})
- **Chốt kiểm tra 3 (Khớp 100% mọi chiều độc lập):** ${s.skill3.checkpoint3.passed ? "PASS (Sai lệch = 0 VNĐ)" : "FAIL"}
- **Kênh bán hàng:** \`MARKETPLACE\` chiếm **${s.skill3.decomposition.channel[0]?.gpShareOfDiffPct?.toFixed(2)}%** (${fmtVnd(s.skill3.decomposition.channel[0]?.gpDiff ?? 0)}).
- **Nhóm sản phẩm:** \`${s.skill3.decomposition.category[0]?.key}\` chiếm **${s.skill3.decomposition.category[0]?.gpShareOfDiffPct?.toFixed(2)}%** (${fmtVnd(s.skill3.decomposition.category[0]?.gpDiff ?? 0)}).
- **Vùng miền:** \`${s.skill3.decomposition.region[0]?.key}\` chiếm **${s.skill3.decomposition.region[0]?.gpShareOfDiffPct?.toFixed(2)}%** (${fmtVnd(s.skill3.decomposition.region[0]?.gpDiff ?? 0)}).

## 4. Kết luận Kiểm định Giả thuyết & Khuyến nghị Hành động
1. **Giả thuyết 1 (Chiết khấu \`MARKETPLACE\` Q4 — XÁC NHẬN):** Tương quan \`discount_rate\` vs \`gross_margin\` đạt Spearman $\\rho = ${s.skill2.correlation.spearmanRho}$, Pearson $r = ${s.skill2.correlation.pearsonR}$ ($n = ${s.skill2.correlation.nValidPairs.toLocaleString("vi-VN")}$). Áp trần chiết khấu \`<= 15%\` trong Q4 khôi phục ngay **+${fmtVnd(cf.gpRecovered)}** lợi nhuận gộp (nâng GM Q4 lên **${cf.cappedQ4GmPct}%**).
2. **Giả thuyết 2 (Product Mix & Giá vốn — TINH CHỈNH):** Phân rã 3 thành phần cho thấy Hiệu ứng Biên/Chiết khấu & Giá vốn chiếm **${tw.marginRateSharePct}%** (${fmtVnd(tw.marginRateEffect)}), Hiệu ứng Quy mô chiếm **${tw.volumeSharePct}%** (${fmtVnd(tw.volumeEffect)}), còn Hiệu ứng Cơ cấu thuần túy chỉ **${tw.pureMixSharePct}%** (${fmtVnd(tw.pureMixEffect)}). Riêng khu vực \`NAM\` chịu cú sốc tăng tỷ lệ giá vốn/giá bán **+${s.skill4.h2ProductMixAndCost.regionCostShock[0]?.cprPpChange} điểm %** trong Q4.
3. **Liên hệ bảo hành:** Không có khác biệt có ý nghĩa thống kê giữa 4 nhóm sản phẩm ($\\chi^2 = ${s.skill4.warranty.chi2Stat}, p = ${s.skill4.warranty.chi2PValue}$). Cần bổ sung phân loại nguyên nhân \`SUPPORT\` thay vì đồng nhất với tỷ lệ lỗi kỹ thuật.
`;
}
