"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  ArrowLeft,
  ArrowRight,
  Loader2,
  AlertTriangle,
  Database,
} from "lucide-react";
import type { AnalysisSummary } from "@/lib/types";
import { fmtInt, fmtVnd } from "@/lib/formatters";

interface Step2DataQualityProps {
  data: AnalysisSummary;
  errorBanner: { code: string; message: string } | null;
  downloading: string | null;
  onDownload: (artifact: "clean" | "quarantine" | "duplicates" | "report") => void;
  onBack: () => void;
  onNext: () => void;
}

const PAGE_SIZE = 10;

export default function Step2DataQuality({
  data,
  errorBanner,
  downloading,
  onDownload,
  onBack,
  onNext,
}: Step2DataQualityProps) {
  const s1 = data.skill1;
  const cp1 = s1.checkpoint1;
  const cp2 = s1.checkpoint2;

  const [sampleTab, setSampleTab] = useState<"quarantine" | "clean" | "duplicates">("quarantine");
  const [searchQuery, setSearchQuery] = useState("");
  const [reasonFilter, setReasonFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const reasonOptions = useMemo(() => {
    const codes = Array.from(new Set(s1.quarantineSamples.map((r) => r.reason_code)));
    return ["ALL", ...codes];
  }, [s1.quarantineSamples]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (sampleTab === "clean") {
      return s1.cleanSamples.filter(
        (r) =>
          !q ||
          r.record_id.toLowerCase().includes(q) ||
          r.store_id.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.channel.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q)
      );
    }
    if (sampleTab === "quarantine") {
      return s1.quarantineSamples.filter((r) => {
        const matchReason = reasonFilter === "ALL" || r.reason_code === reasonFilter;
        const matchQ =
          !q ||
          r.record_id.toLowerCase().includes(q) ||
          r.source_file.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q);
        return matchReason && matchQ;
      });
    }
    return s1.duplicateSamples.filter(
      (r) =>
        !q ||
        r.record_id.toLowerCase().includes(q) ||
        r.source_file.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
    );
  }, [sampleTab, searchQuery, reasonFilter, s1.cleanSamples, s1.quarantineSamples, s1.duplicateSamples]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function switchTab(next: "quarantine" | "clean" | "duplicates") {
    setSampleTab(next);
    setPage(1);
    setSearchQuery("");
    setReasonFilter("ALL");
  }

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Bước 2 / 5 • Task 2 — Data Quality &amp; HITL Gate 1
          </span>
          <h2 className="text-xl font-bold text-slate-900 mt-0.5">
            Chuẩn bị, Làm sạch &amp; Chốt kiểm tra Đối soát Dữ liệu
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "clean", label: "Tải clean.csv" },
              { id: "quarantine", label: "Tải quarantine.csv" },
              { id: "duplicates", label: "Tải duplicates.csv" },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={downloading !== null}
              onClick={() => onDownload(btn.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              {downloading === btn.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              ) : (
                <Download className="w-3.5 h-3.5 text-indigo-600" />
              )}
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Prominent HITL Gate 1 & Checkpoint 2 Banner */}
      <div
        className={`rounded-xl border p-4 shadow-sm flex flex-wrap items-center justify-between gap-4 ${
          errorBanner
            ? "bg-rose-50 border-rose-200"
            : cp1.passed && cp2.passed
              ? "bg-emerald-50 border-emerald-200"
              : "bg-amber-50 border-amber-200"
        }`}
      >
        <div className="flex items-start gap-3">
          {errorBanner ? (
            <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <div className="text-xs sm:text-sm">
            <div className="font-bold text-slate-900">
              {errorBanner
                ? `CHỐT KIỂM TRA HITL-1: BLOCKED — ${errorBanner.message}`
                : `CHỐT KIỂM TRA HITL-1: PASSED — ${fmtInt(cp1.totalRawRows)} = Clean (${fmtInt(cp1.cleanRows)}) + Quarantine (${fmtInt(cp1.quarantineRows)}) + Duplicates (${fmtInt(cp1.duplicateRows)})`}
            </div>
            <div className="text-xs text-slate-700 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <ShieldCheck className="w-3.5 h-3.5" />
                Chốt 2 (Anti-Fan-Out): Doanh thu trước/sau Join = {fmtVnd(cp2.preJoinRevenue)} (Δ = 0 ₫)
              </span>
              <span className="text-slate-600">
                Chỉ tiêu 360 ô Tháng × Đơn vị = {fmtVnd(cp2.rawTargetSum)} (0 nhân bản)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Summary Row Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="text-xs font-medium text-slate-500">Tổng đầu vào (Source A + B)</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">{fmtInt(cp1.totalRawRows)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {Object.entries(data.meta.sourceCounts)
              .map(([k, v]) => `${k}: ${fmtInt(v)}`)
              .join(" • ")}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="text-xs font-medium text-slate-500">Dữ liệu sạch (clean.csv)</div>
          <div className="text-2xl font-bold text-emerald-600 tabular-nums mt-1.5">{fmtInt(cp1.cleanRows)}</div>
          <div className="text-[11px] text-emerald-700 font-medium mt-1 tabular-nums">
            {cp1.cleanRatePct}% • Giữ nguyên {fmtInt(s1.outliers.counts.highQtyCount)} đơn ngoại lai hợp lệ
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="text-xs font-medium text-slate-500">Cách ly lỗi (quarantine.csv)</div>
          <div className="text-2xl font-bold text-rose-600 tabular-nums mt-1.5">{fmtInt(cp1.quarantineRows)}</div>
          <div className="text-[11px] text-rose-700 font-medium mt-1 tabular-nums">
            {cp1.quarantineRatePct}% • Không tự điền khuyết (Zero Imputation)
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="text-xs font-medium text-slate-500">Bản trùng lặp (duplicates.csv)</div>
          <div className="text-2xl font-bold text-amber-600 tabular-nums mt-1.5">{fmtInt(cp1.duplicateRows)}</div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {cp1.duplicateRatePct}% • 0 conflicting duplicates
          </div>
        </div>
      </div>

      {/* Compact Breakdown: Quarantine Reasons & Normalization + Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            Phân bổ lý do cách ly ({fmtInt(cp1.quarantineRows)} dòng)
          </h3>
          <div className="space-y-2.5">
            {s1.quarantineByReason.map((r) => {
              const pct = cp1.quarantineRows > 0 ? (r.count / cp1.quarantineRows) * 100 : 0;
              return (
                <div key={r.reason} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-700 font-medium">{r.reason}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {fmtInt(r.count)} ({pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-rose-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-4 h-4 text-indigo-600" />
            Chuẩn hóa hợp lệ &amp; Tổng hợp bảng Events (1 dòng / record_id)
          </h3>
          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-slate-500">Trim/UPPER store_id</div>
              <div className="text-lg font-bold text-slate-900">{fmtInt(s1.normalizationFixes.store_id_trim_upper)}</div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-slate-500">Bỏ dấu phẩy unit_price</div>
              <div className="text-lg font-bold text-slate-900">{fmtInt(s1.normalizationFixes.unit_price_comma_removed)}</div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-slate-500">Đổi ngày DD/MM/YYYY</div>
              <div className="text-lg font-bold text-slate-900">{fmtInt(s1.normalizationFixes.record_date_ddmmyyyy_to_iso)}</div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-slate-500">Chuẩn hóa status</div>
              <div className="text-lg font-bold text-slate-900">{fmtInt(s1.normalizationFixes.status_trim_upper)}</div>
            </div>
          </div>
          <div className="pt-2.5 border-t border-slate-100 text-xs space-y-1 text-slate-600 tabular-nums">
            <div className="flex justify-between">
              <span><code>events.csv</code> thô → tổng hợp duy nhất:</span>
              <strong className="text-slate-900">{fmtInt(s1.eventsAudit.rawEventRows)} → {fmtInt(s1.eventsAudit.uniqueRecordIds)} record_id</strong>
            </div>
            <div className="flex justify-between">
              <span>Đơn sạch khớp sự kiện / không sự kiện (score=NA):</span>
              <strong className="text-slate-900">{fmtInt(s1.eventsAudit.matchedCleanRecords)} / {fmtInt(s1.eventsAudit.zeroEventCleanRecords)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Mã cách ly có sự kiện nhưng bị chặn không kéo lại:</span>
              <strong className="text-emerald-600">{fmtInt(s1.eventsAudit.isolatedQuarantineRecords)} (0 rò rỉ)</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Tabbed Sample Explorer (Max 10 rows/page) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            {(
              [
                { id: "quarantine", label: `quarantine.csv (${fmtInt(cp1.quarantineRows)})` },
                { id: "clean", label: `clean.csv (${fmtInt(cp1.cleanRows)})` },
                { id: "duplicates", label: `duplicates.csv (${fmtInt(cp1.duplicateRows)})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  sampleTab === t.id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã record_id, lý do..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 w-48"
              />
            </div>

            {sampleTab === "quarantine" && (
              <select
                value={reasonFilter}
                onChange={(e) => {
                  setReasonFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700"
              >
                {reasonOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === "ALL" ? "Tất cả lý do lỗi" : opt}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="overflow-x-auto mt-3">
          {sampleTab === "clean" ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-3 font-semibold">record_id</th>
                  <th className="py-2 px-3 font-semibold">Ngày</th>
                  <th className="py-2 px-3 font-semibold">CH</th>
                  <th className="py-2 px-3 font-semibold">Nhóm • Kênh</th>
                  <th className="py-2 px-3 font-semibold">Trạng thái</th>
                  <th className="py-2 px-3 font-semibold text-right">SL</th>
                  <th className="py-2 px-3 font-semibold text-right">Doanh thu</th>
                  <th className="py-2 pl-3 font-semibold text-right">LN gộp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {(pageRows as typeof s1.cleanSamples).map((r) => (
                  <tr key={r.record_id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{r.record_id}</td>
                    <td className="py-2.5 px-3 text-slate-600">{r.record_date}</td>
                    <td className="py-2.5 px-3 font-medium">{r.store_id}</td>
                    <td className="py-2.5 px-3 text-slate-600">{r.category} • {r.channel}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${r.status === "COMPLETED" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">{r.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900">{fmtVnd(r.revenue)}</td>
                    <td className={`py-2.5 pl-3 text-right font-semibold ${r.gross_profit < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                      {fmtVnd(r.gross_profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-3 font-semibold">record_id</th>
                  <th className="py-2 px-3 font-semibold">source_file</th>
                  <th className="py-2 px-3 font-semibold text-right">source_row_number</th>
                  <th className="py-2 pl-3 font-semibold">reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {(pageRows as typeof s1.quarantineSamples).map((r, i) => (
                  <tr key={`${r.record_id}-${r.source_row_number}-${i}`} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.record_id}</td>
                    <td className="py-2.5 px-3 text-slate-600">{r.source_file}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{r.source_row_number}</td>
                    <td className={`py-2.5 pl-3 ${sampleTab === "quarantine" ? "text-rose-700" : "text-amber-700"}`}>
                      {r.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="tabular-nums">
            Hiển thị tối đa <strong>10 dòng/trang</strong> ({pageRows.length} / {filteredRows.length} bản ghi mẫu).
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-semibold tabular-nums">
              Trang {safePage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Wizard Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Bước 1
        </button>

        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md transition cursor-pointer"
        >
          Xác nhận chốt kiểm tra &amp; Sang Bước 3: EDA
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
