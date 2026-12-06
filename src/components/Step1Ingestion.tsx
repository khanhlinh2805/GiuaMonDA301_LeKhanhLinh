"use client";

import React, { useEffect, useState } from "react";
import {
  UploadCloud,
  CheckCircle2,
  Play,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ArrowLeft,
  FileSpreadsheet,
  Database,
  ChevronDown,
  ChevronUp,
  X,
  SlidersHorizontal,
} from "lucide-react";

const CLIENT_ALIASES: Record<string, string[]> = {
  record_id: ["record_id", "src_record_id", "order_id", "transaction_id", "txn_id", "tx_id", "invoice_id", "id", "ma_gd", "ma_don"],
  record_date: ["record_date", "src_record_date", "order_date", "transaction_date", "txn_date", "tx_date", "date", "sale_date", "ngay", "ngay_gd", "created_at"],
  store_id: ["store_id", "src_store_id", "unit_id", "unit_code", "branch_id", "shop_id", "store_code", "store", "unit", "unit_name", "store_name", "cua_hang"],
  product_id: ["product_id", "src_product_id", "item_id", "sku", "sku_id", "product_code", "item_code", "product", "item_name", "product_name"],
  customer_id: ["customer_id", "src_customer_id", "party_id", "client_id", "buyer_id", "user_id", "customer_code", "customer"],
  channel: ["channel", "src_channel", "sales_channel", "kenh", "kenh_ban"],
  quantity: ["quantity", "src_quantity", "qty", "so_luong", "units"],
  unit_price: ["unit_price", "src_unit_price", "price", "selling_price", "don_gia", "gia_ban"],
  unit_cost: ["unit_cost", "src_unit_cost", "cost", "cogs_unit", "cost_price", "gia_von"],
  discount_rate: ["discount_rate", "src_discount_rate", "discount", "disc_rate", "chiet_khau", "giam_gia"],
  status: ["status", "src_status", "order_status", "trang_thai"],
  warranty_days: ["warranty_days", "src_warranty_days", "warranty", "warranty_period", "bao_hanh"],
};

const CORE_REQUIRED = [
  "record_id",
  "record_date",
  "channel",
  "quantity",
  "unit_price",
  "unit_cost",
  "discount_rate",
  "status",
];

interface Step1IngestionProps {
  sourceMode: "sample" | "upload";
  setSourceMode: (m: "sample" | "upload") => void;
  runReplayTest: boolean;
  setRunReplayTest: (v: boolean) => void;
  fileA: File | null;
  setFileA: (f: File | null) => void;
  fileB: File | null;
  setFileB: (f: File | null) => void;
  fileReplay: File | null;
  setFileReplay: (f: File | null) => void;
  extraFiles: Record<string, File>;
  setExtraFiles: React.Dispatch<React.SetStateAction<Record<string, File>>>;
  customColumnMap: Record<string, string>;
  setCustomColumnMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  loading: boolean;
  errorBanner: { code: string; message: string } | null;
  onRunAgent: (opts?: { simulateSchemaDrift?: boolean }) => void;
  onBack: () => void;
}

export default function Step1Ingestion({
  sourceMode,
  setSourceMode,
  runReplayTest,
  setRunReplayTest,
  fileA,
  setFileA,
  fileB,
  setFileB,
  fileReplay,
  setFileReplay,
  extraFiles,
  setExtraFiles,
  customColumnMap,
  setCustomColumnMap,
  loading,
  errorBanner,
  onRunAgent,
  onBack,
}: Step1IngestionProps) {
  const [dragging, setDragging] = useState(false);
  const [showAdvancedTests, setShowAdvancedTests] = useState(false);
  const [detectedHeaders, setDetectedHeaders] = useState<string[]>([]);
  const [showMapper, setShowMapper] = useState(false);

  // Inspect CSV header line client-side when fileA changes
  useEffect(() => {
    if (!fileA) {
      setDetectedHeaders([]);
      setShowMapper(false);
      return;
    }
    let cancelled = false;
    fileA
      .slice(0, 4096)
      .text()
      .then((chunk) => {
        if (cancelled) return;
        const clean = chunk.charCodeAt(0) === 0xfeff ? chunk.slice(1) : chunk;
        const firstLine = clean.split(/\r?\n/)[0] || "";
        const cols = firstLine
          .split(",")
          .map((c) => c.trim().replace(/^"|"$/g, ""))
          .filter(Boolean);
        setDetectedHeaders(cols);

        // Auto-match aliases client-side
        const lowerMap = new Map(cols.map((c) => [c.toLowerCase(), c]));
        const autoMap: Record<string, string> = {};
        let missingCore = 0;
        for (const [canon, aliases] of Object.entries(CLIENT_ALIASES)) {
          let found = "";
          for (const a of aliases) {
            const hit = lowerMap.get(a.toLowerCase());
            if (hit) {
              found = hit;
              break;
            }
          }
          if (found) autoMap[canon] = found;
          else if (CORE_REQUIRED.includes(canon)) missingCore++;
        }
        setCustomColumnMap(autoMap);
        if (missingCore > 0) setShowMapper(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fileA, setCustomColumnMap]);

  function assignFiles(files: File[]) {
    const accepted = files.filter((f) => {
      const low = f.name.toLowerCase();
      return low.endsWith(".csv") || low.endsWith(".json");
    });
    const newExtras: Record<string, File> = { ...extraFiles };
    let pickedAny = false;

    for (const f of accepted) {
      const lower = f.name.toLowerCase();
      pickedAny = true;
      if (lower.includes("schema_mapping") && lower.endsWith(".json")) {
        newExtras.schema_mapping = f;
      } else if (lower === "units.csv" || lower.includes("units")) {
        newExtras.units = f;
      } else if (lower === "items.csv" || lower.includes("items")) {
        newExtras.items = f;
      } else if (lower === "parties.csv" || lower.includes("parties")) {
        newExtras.parties = f;
      } else if (lower === "targets.csv" || lower.includes("targets")) {
        newExtras.targets = f;
      } else if (lower === "context.csv" || lower.includes("context")) {
        newExtras.context = f;
      } else if (lower === "events.csv" || lower.includes("events")) {
        newExtras.events = f;
      } else if (lower.includes("replay")) {
        setFileReplay(f);
      } else if (lower.includes("source_b") || lower.endsWith("_b.csv")) {
        setFileB(f);
      } else if (lower.endsWith(".csv")) {
        setFileA(f);
      }
    }
    setExtraFiles(newExtras);
    if (pickedAny) setSourceMode("upload");
  }

  const canRun = sourceMode === "sample" || fileA !== null;
  const missingCoreInPreview =
    sourceMode === "upload" && detectedHeaders.length > 0
      ? CORE_REQUIRED.filter((c) => !customColumnMap[c])
      : [];

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-2">
      {/* Header */}
      <div className="text-center space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Bước 1 / 5 • Nạp &amp; Kiểm tra Dữ liệu Đầu vào
        </span>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
          Tải lên Tệp Dữ liệu Cần Phân tích
        </h2>
        <p className="text-sm text-slate-500">
          Kéo thả tệp CSV/JSON bất kỳ của bạn — Agent tự nhận diện các tên cột tương đương (<code>date</code>, <code>unit_id</code>, <code>item_id</code>...) và cho phép ánh xạ thủ công nếu cần.
        </p>
      </div>

      {/* Schema Drift / Validation Error Alert */}
      {errorBanner && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 shadow-sm">
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold text-[10px]">
                BLOCKED • HITL-1 HARD-STOP
              </span>
              <span className="font-mono font-bold text-rose-800">{errorBanner.code}</span>
            </div>
            <p className="text-rose-800 leading-relaxed">{errorBanner.message}</p>
          </div>
        </div>
      )}

      {/* Single Centered Dropzone Card (max-w-2xl mx-auto) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            assignFiles(Array.from(e.dataTransfer.files));
          }}
          className={`min-h-[240px] rounded-xl border-2 border-dashed p-6 flex flex-col items-center justify-center text-center cursor-pointer transition ${
            dragging
              ? "border-indigo-500 bg-indigo-50/70"
              : sourceMode === "sample"
                ? "border-emerald-300 bg-emerald-50/30 hover:border-indigo-400"
                : "border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30"
          }`}
        >
          <input
            type="file"
            accept=".csv,.json"
            multiple
            className="hidden"
            onChange={(e) => assignFiles(Array.from(e.target.files || []))}
          />

          {sourceMode === "sample" ? (
            <div className="space-y-3 max-w-md">
              <div className="w-12 h-12 mx-auto rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Database className="w-6 h-6" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  Đang sử dụng bộ dữ liệu mẫu chuẩn (De_01)
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Gồm <code>source_A.csv</code> + <code>source_B.csv</code> (48.480 dòng), 6 bảng danh mục &amp; sự kiện (72.202 dòng) và <code>schema_mapping.json</code>.
                </p>
              </div>
              <div className="text-[11px] text-slate-500">
                Bạn vẫn có thể kéo thả tệp CSV mới vào khung này bất kỳ lúc nào để thay thế.
              </div>
            </div>
          ) : (
            <div className="space-y-3 max-w-md w-full">
              <div className="w-12 h-12 mx-auto rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center text-indigo-600">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm sm:text-base font-bold text-slate-900">
                  Kéo thả tệp CSV / JSON vào đây hoặc bấm để chọn tệp
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Hỗ trợ tải 1 tệp giao dịch bất kỳ hoặc đồng thời nhiều tệp (<code>source_A</code>, <code>source_B</code>, <code>units</code>, <code>items</code>, <code>targets</code>, <code>events</code>...)
                </p>
              </div>

              {(fileA || fileB || fileReplay || Object.keys(extraFiles).length > 0) && (
                <div className="w-full text-left bg-white rounded-xl border border-slate-200 p-3 space-y-1 text-xs font-mono">
                  {fileA && (
                    <div className="flex items-center justify-between text-emerald-700">
                      <span className="truncate">✓ Giao dịch A: {fileA.name}</span>
                      <span className="text-slate-400 shrink-0 ml-2">{(fileA.size / 1024).toFixed(1)} KB</span>
                    </div>
                  )}
                  {fileB && (
                    <div className="flex items-center justify-between text-emerald-700">
                      <span className="truncate">✓ Giao dịch B: {fileB.name}</span>
                      <span className="text-slate-400 shrink-0 ml-2">{(fileB.size / 1024).toFixed(1)} KB</span>
                    </div>
                  )}
                  {fileReplay && (
                    <div className="flex items-center justify-between text-indigo-700">
                      <span className="truncate">✓ Replay: {fileReplay.name}</span>
                      <span className="text-slate-400 shrink-0 ml-2">{(fileReplay.size / 1024).toFixed(1)} KB</span>
                    </div>
                  )}
                  {Object.entries(extraFiles).map(([k, f]) => (
                    <div key={k} className="flex items-center justify-between text-slate-600">
                      <span className="truncate">✓ Danh mục ({k}): {f.name}</span>
                      <span className="text-slate-400 shrink-0 ml-2">{(f.size / 1024).toFixed(1)} KB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </label>

        {/* Detected Columns & Optional Manual Column Mapper for External CSVs */}
        {sourceMode === "upload" && fileA && detectedHeaders.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                Phát hiện {detectedHeaders.length} cột trong <code>{fileA.name}</code>
                {missingCoreInPreview.length === 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                    Đã khớp tự động
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Cần ánh xạ {missingCoreInPreview.length} cột
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowMapper(!showMapper)}
                className="text-indigo-600 hover:text-indigo-700 font-semibold text-[11px] cursor-pointer"
              >
                {showMapper ? "Thu gọn ánh xạ" : "Xem / Chỉnh ánh xạ cột"}
              </button>
            </div>

            {showMapper && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                {Object.keys(CLIENT_ALIASES).map((canon) => {
                  const isCore = CORE_REQUIRED.includes(canon);
                  return (
                    <div key={canon} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                      <span className="font-mono text-[11px] font-semibold text-slate-700">
                        {canon}
                        {isCore && <span className="text-rose-500">*</span>}
                      </span>
                      <select
                        value={customColumnMap[canon] || ""}
                        onChange={(e) =>
                          setCustomColumnMap((prev) => ({
                            ...prev,
                            [canon]: e.target.value,
                          }))
                        }
                        className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-slate-50 text-slate-800 max-w-[140px]"
                      >
                        <option value="">{isCore ? "-- Chọn cột --" : "(Mặc định)"}</option>
                        {detectedHeaders.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Subtle Optional Sample Link & Collapsible QA Test Options */}
        <div className="text-center space-y-2.5 pt-1">
          <div className="text-xs text-slate-500 flex flex-wrap items-center justify-center gap-1.5">
            {sourceMode === "upload" ? (
              <>
                <span>Chưa có sẵn tệp dữ liệu?</span>
                <button
                  type="button"
                  onClick={() => setSourceMode("sample")}
                  className="text-indigo-600 hover:text-indigo-700 font-semibold underline underline-offset-2 cursor-pointer"
                >
                  Dùng thử dữ liệu mẫu (De_01)
                </button>
              </>
            ) : (
              <>
                <span>Đã nạp sẵn bộ mẫu <code>De_01</code>.</span>
                <button
                  type="button"
                  onClick={() => setSourceMode("upload")}
                  className="inline-flex items-center gap-0.5 text-slate-600 hover:text-slate-900 font-semibold underline underline-offset-2 cursor-pointer"
                >
                  <X className="w-3 h-3" /> Quay lại tải tệp từ máy
                </button>
              </>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedTests(!showAdvancedTests)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-600 transition cursor-pointer"
            >
              Tùy chọn kiểm thử nâng cao (Replay Batch / Schema Drift)
              {showAdvancedTests ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showAdvancedTests && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setRunReplayTest(!runReplayTest)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  runReplayTest
                    ? "bg-indigo-50 border-indigo-300 text-indigo-700"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {runReplayTest ? "✓ Kèm kiểm thử replay_batch.csv (2 lần)" : "Bật kiểm thử replay_batch.csv"}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => onRunAgent({ simulateSchemaDrift: true })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Giả lập file thiếu cột để test lỗi
              </button>
            </div>
          )}
        </div>

        {/* Compact File Readiness Preview when Ready */}
        {canRun && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-700">
              <FileSpreadsheet className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                {sourceMode === "sample"
                  ? "Sẵn sàng: source_A.csv + source_B.csv (48.480 dòng) + 6 bảng danh mục"
                  : `Sẵn sàng: ${fileA?.name}${fileB ? ` + ${fileB.name}` : ""}`}
              </span>
            </div>
            <span className="font-semibold text-emerald-700">
              {sourceMode === "sample" && runReplayTest ? "Kèm Replay 2x" : "Sẵn sàng xử lý động"}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Wizard Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Bước 0
        </button>

        <button
          type="button"
          disabled={loading || !canRun}
          onClick={() => onRunAgent({ simulateSchemaDrift: false })}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-bold shadow-md transition cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
          {loading ? "Đang chạy Agent xử lý động..." : "▶ Chạy Agent & Chuyển sang Bước 2"}
        </button>
      </div>
    </div>
  );
}
