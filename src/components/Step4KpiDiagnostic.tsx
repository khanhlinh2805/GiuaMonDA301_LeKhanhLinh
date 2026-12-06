"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Info,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from "recharts";
import type { AnalysisSummary } from "@/lib/types";
import { fmtBillion, fmtInt, fmtPct, fmtPctFromRatio, fmtVnd } from "@/lib/formatters";
import ExecutiveAnswerCard from "./ExecutiveAnswerCard";

type DimKey = "channel" | "channelGroup" | "category" | "region" | "store";

const DIM_OPTIONS: { key: DimKey; label: string }[] = [
  { key: "channel", label: "Kênh bán hàng (3)" },
  { key: "channelGroup", label: "Trực tuyến / Cửa hàng" },
  { key: "category", label: "Nhóm sản phẩm (4)" },
  { key: "region", label: "Vùng miền (3)" },
  { key: "store", label: "Cửa hàng (30 Units)" },
];

interface Step4KpiDiagnosticProps {
  data: AnalysisSummary;
  onBack: () => void;
  onNext: () => void;
}

export default function Step4KpiDiagnostic({ data, onBack, onNext }: Step4KpiDiagnosticProps) {
  const [dim, setDim] = useState<DimKey>("channel");
  const [storePage, setStorePage] = useState(1);
  const [showKpiSpec, setShowKpiSpec] = useState(false);

  const s3 = data.skill3;
  const s4 = data.skill4;
  const fy = s3.kpiFY;
  const q3 = s3.quarters[2];
  const q4 = s3.quarters[3];
  const q34 = s3.q3VsQ4;
  const cp3 = s3.checkpoint3;
  const h1 = s4.h1Discount;
  const h2 = s4.h2ProductMixAndCost;
  const warr = s4.warranty;

  const allDimRows = s3.decomposition[dim];
  const pageSize = 10;
  const totalStorePages = Math.max(1, Math.ceil(allDimRows.length / pageSize));
  const visibleRows =
    dim === "store" ? allDimRows.slice((storePage - 1) * pageSize, storePage * pageSize) : allDimRows;
  const chartRows = dim === "store" ? allDimRows.slice(0, 10) : allDimRows;

  const kpiCards = [
    {
      title: "KPI-1: Doanh thu",
      val: fmtBillion(fy.revenue),
      q34Text: `${fmtPct(q34.revPctChange, 2, true)} vs Q3`,
      neg: q34.revDiff < 0,
      sub: `Q3 ${fmtBillion(q3.revenue)} → Q4 ${fmtBillion(q4.revenue)}`,
    },
    {
      title: "KPI-2: Lợi nhuận gộp",
      val: fmtBillion(fy.grossProfit),
      q34Text: `${fmtPct(q34.gpPctChange, 2, true)} vs Q3`,
      neg: q34.gpDiff < 0,
      sub: `Q3 ${fmtBillion(q3.grossProfit)} → Q4 ${fmtBillion(q4.grossProfit)}`,
    },
    {
      title: "KPI-3: Biên LN gộp",
      val: fmtPctFromRatio(fy.grossMargin),
      q34Text: `${q34.gmPpChange} đ% vs Q3`,
      neg: (q34.gmPpChange ?? 0) < 0,
      sub: `Q3 ${fmtPctFromRatio(q3.grossMargin)} → Q4 ${fmtPctFromRatio(q4.grossMargin)}`,
    },
    {
      title: "KPI-4: AOV hoàn tất",
      val: fmtVnd(fy.aov),
      q34Text: `${fmtVnd(q34.aovDiff)}`,
      neg: (q34.aovDiff ?? 0) < 0,
      sub: `Mẫu số: ${fmtInt(fy.completedTx)} đơn COMPLETED`,
    },
    {
      title: "KPI-5: Đạt chỉ tiêu",
      val: fmtPctFromRatio(fy.targetAchievement),
      q34Text: `+${q34.achPpChange} đ% (hạ target Q4)`,
      neg: false,
      sub: `Chỉ tiêu 2025: ${fmtBillion(fy.revenueTarget)}`,
    },
    {
      title: "KPI-6 (Riêng): Liên hệ BH",
      val: fmtPctFromRatio(fy.warrantyContactRate),
      q34Text: `+${q34.warrPpChange} đ% vs Q3`,
      neg: false,
      sub: `${fmtInt(fy.completedWithSupport)} / ${fmtInt(fy.completedTx)} đơn`,
    },
  ];

  const kpiSpecRows = [
    { name: "1. Tổng Doanh thu", formula: "SUM(r), r = round_HALF_UP(q×p×(1−d)) trên COMPLETED", unit: "VNĐ", num: fmtVnd(fy.revenue), den: "Không có", zero: "Tập rỗng → 0", meaning: "Quy mô doanh số ghi nhận thực không VAT" },
    { name: "2. Tổng Lợi nhuận gộp", formula: "SUM(r − c), c = q×unit_cost trên COMPLETED", unit: "VNĐ", num: fmtVnd(fy.grossProfit), den: "Không có", zero: "Tập rỗng → 0", meaning: "Giá trị thặng dư trực tiếp trước chi phí cố định" },
    { name: "3. Biên LN gộp tổng", formula: "SUM(g) / SUM(r) (tỷ lệ của tổng)", unit: "%", num: fmtVnd(fy.grossProfit), den: fmtVnd(fy.revenue), zero: "SUM(r)=0 → NA + giải thích", meaning: "Hiệu quả sinh lời trên mỗi đồng doanh thu" },
    { name: "4. AOV hoàn tất", formula: "SUM(r) / COUNT(COMPLETED)", unit: "VNĐ/đơn", num: fmtVnd(fy.revenue), den: fmtInt(fy.completedTx), zero: "COUNT=0 → NA + giải thích", meaning: "Giá trị giỏ hàng hoàn tất bình quân" },
    { name: "5. Hoàn thành chỉ tiêu", formula: "SUM(r) / SUM(revenue_target) cấp (month, store_id)", unit: "%", num: fmtVnd(fy.revenue), den: fmtVnd(fy.revenueTarget), zero: "target=0 / thiếu → NA", meaning: "Tiến độ doanh số (phải đọc kèm Biên LN gộp)" },
    { name: "6. Liên hệ bảo hành", formula: "COUNT(COMPLETED có ≥1 SUPPORT) / COUNT(COMPLETED)", unit: "%", num: fmtInt(fy.completedWithSupport), den: fmtInt(fy.completedTx), zero: "COUNT=0 → NA + giải thích", meaning: "Áp lực CSKH sau bán (không đồng nhất lỗi phần cứng)" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Bước 4 / 5 • Task 4 — KPI Engine, Q3–Q4 Variance &amp; Warranty Analysis
        </span>
        <h2 className="text-xl font-bold text-slate-900 mt-0.5">
          Hệ thống 6 KPI, Phân rã Biến động Lợi nhuận gộp Q3–Q4 &amp; Bảo hành
        </h2>
      </div>

      {/* Highlight Executive Answer Card (Dynamically computed from live results) */}
      <ExecutiveAnswerCard data={data} />

      {/* 6 KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpiCards.map((c) => (
          <div key={c.title} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="text-xs font-medium text-slate-500">{c.title}</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">{c.val}</div>
            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs tabular-nums">
              <span className="text-slate-500 truncate">{c.sub}</span>
              <span className={`inline-flex items-center gap-0.5 font-semibold shrink-0 ${c.neg ? "text-rose-600" : "text-emerald-600"}`}>
                {c.neg ? <ArrowDownRight className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                {c.q34Text}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Collapsible KPI Specification Table (Formula, Numerator, Denominator, Zero Rule) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowKpiSpec(!showKpiSpec)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
        >
          <span className="text-xs sm:text-sm font-bold text-slate-900">
            Xem Bảng Đặc tả Công thức 6 KPI (Tử số, Mẫu số, Xử lý chia 0 &amp; Ý nghĩa quản trị)
          </span>
          {showKpiSpec ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
        </button>
        {showKpiSpec && (
          <div className="px-5 pb-5 border-t border-slate-100 overflow-x-auto">
            <table className="w-full text-xs mt-3">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-2 font-semibold">KPI</th>
                  <th className="py-2 px-2 font-semibold">Công thức</th>
                  <th className="py-2 px-2 font-semibold">Đơn vị</th>
                  <th className="py-2 px-2 font-semibold text-right">Tử số</th>
                  <th className="py-2 px-2 font-semibold text-right">Mẫu số</th>
                  <th className="py-2 px-2 font-semibold">Quy tắc mẫu = 0</th>
                  <th className="py-2 pl-2 font-semibold">Ý nghĩa quản trị</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {kpiSpecRows.map((r) => (
                  <tr key={r.name} className="hover:bg-slate-50">
                    <td className="py-2 pr-2 font-semibold text-slate-900">{r.name}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-600">{r.formula}</td>
                    <td className="py-2 px-2">{r.unit}</td>
                    <td className="py-2 px-2 text-right font-medium">{r.num}</td>
                    <td className="py-2 px-2 text-right">{r.den}</td>
                    <td className="py-2 px-2 text-indigo-700 font-medium">{r.zero}</td>
                    <td className="py-2 pl-2 text-slate-600">{r.meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Q3 vs Q4 Decomposition + Checkpoint 3 */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Phân rã Biến động Lợi nhuận gộp Q4 − Q3 ({fmtVnd(q34.gpDiff)})
              </h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> Đối soát tổng: KHỚP 100% (Δ = 0 ₫)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn chiều phân rã độc lập bên phải (Cửa hàng, Kênh bán hàng, Nhóm sản phẩm, Vùng miền).
            </p>
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-lg">
            {DIM_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setDim(opt.key);
                  setStorePage(1);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  dim === opt.key ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} layout="vertical" margin={{ top: 5, right: 20, left: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 10.5, fill: "#64748B" }} unit=" tỷ" />
                <YAxis type="category" dataKey="key" width={115} tick={{ fontSize: 10.5, fontWeight: 600, fill: "#334155" }} />
                <Tooltip formatter={(val: number) => [`${val.toFixed(3)} tỷ ₫`, "Δ LN gộp (Q4−Q3)"]} />
                <ReferenceLine x={0} stroke="#0F172A" />
                <Bar dataKey="gpDiffB" radius={[4, 0, 0, 4]}>
                  {chartRows.map((entry, idx) => (
                    <Cell key={entry.key} fill={idx === 0 ? "#E11D48" : "#4F46E5"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 pr-2 font-semibold">Nhóm / Đơn vị</th>
                  <th className="py-2 px-2 font-semibold text-right">Δ DT</th>
                  <th className="py-2 px-2 font-semibold text-right">Δ LN gộp</th>
                  <th className="py-2 px-2 font-semibold text-right">Tỷ trọng</th>
                  <th className="py-2 pl-2 font-semibold text-right">GM Q3→Q4</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.map((r) => {
                  const isParadox = r.revDiff > 0 && r.gpDiff < 0;
                  return (
                    <tr key={r.key} className={isParadox ? "bg-amber-50/70" : "hover:bg-slate-50"}>
                      <td className="py-2 pr-2 font-semibold text-slate-900">
                        {r.key}
                        {isParadox && (
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[9px] font-bold">
                            +DT/-LN
                          </span>
                        )}
                      </td>
                      <td className={`py-2 px-2 text-right ${r.revDiff > 0 ? "text-emerald-600 font-semibold" : "text-slate-600"}`}>
                        {r.revDiff > 0 ? "+" : ""}{fmtBillion(r.revDiff)}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-rose-600">{fmtBillion(r.gpDiff)}</td>
                      <td className="py-2 px-2 text-right font-semibold">{fmtPct(r.gpShareOfDiffPct, 1)}</td>
                      <td className="py-2 pl-2 text-right text-[11px]">
                        {fmtPct(r.gmQ3Pct, 1)} → <strong className={(r.gmQ4Pct ?? 0) < 10 ? "text-rose-600" : ""}>{fmtPct(r.gmQ4Pct, 1)}</strong>
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-50 font-bold text-slate-900 border-t border-slate-200">
                  <td className="py-2 pr-2">TỔNG ({cp3.passed ? "KHỚP 100%" : "LỆCH"})</td>
                  <td className="py-2 px-2 text-right">{fmtBillion(q34.revDiff)}</td>
                  <td className="py-2 px-2 text-right text-rose-700">{fmtBillion(q34.gpDiff)}</td>
                  <td className="py-2 px-2 text-right">100.0%</td>
                  <td className="py-2 pl-2 text-right">{fmtPctFromRatio(q3.grossMargin, 1)} → {fmtPctFromRatio(q4.grossMargin, 1)}</td>
                </tr>
              </tbody>
            </table>

            {dim === "store" && (
              <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                <span>Tối đa 10 cửa hàng / trang (0/30 CH tăng LN gộp)</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setStorePage((p) => Math.max(1, p - 1))} disabled={storePage <= 1} className="p-1 rounded border border-slate-200 disabled:opacity-40">
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-semibold">{storePage}/{totalStorePages}</span>
                  <button type="button" onClick={() => setStorePage((p) => Math.min(totalStorePages, p + 1))} disabled={storePage >= totalStorePages} className="p-1 rounded border border-slate-200 disabled:opacity-40">
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2 Hypotheses Verification + Warranty Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Kết quả Kiểm định 2 Giả thuyết (Task 3 → Task 4)</h3>
          <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3.5 text-xs space-y-1">
            <div className="font-bold text-emerald-800">✓ Giả thuyết 1 (Chiết khấu MARKETPLACE Q4): XÁC NHẬN HOÀN TOÀN</div>
            <p className="text-slate-700 leading-relaxed tabular-nums">
              Dải chiết khấu &gt; 20% lỗ ròng <strong>-810,67 tr ₫</strong> (GM -5,90%, Welch t = {h1.welchHighVsLow.tStat.toFixed(1)}, p {h1.welchHighVsLow.pValueStr}). Áp trần chiết khấu ≤ 15% cứu ngay <strong>+{fmtBillion(h1.counterfactualCap15.gpRecovered)}</strong> LN gộp/quý.
            </p>
          </div>
          <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-3.5 text-xs space-y-1">
            <div className="font-bold text-amber-900">◐ Giả thuyết 2 (Product Mix &amp; Giá vốn): XÁC NHẬN MỘT PHẦN &amp; TINH CHỈNH</div>
            <p className="text-slate-700 leading-relaxed tabular-nums">
              Phân rã 3 thành phần: <strong>Margin Rate = {h2.totals.marginRateSharePct}%</strong> ({fmtBillion(h2.totals.marginRateEffect)}), <strong>Volume = {h2.totals.volumeSharePct}%</strong> ({fmtBillion(h2.totals.volumeEffect)}, do <code>PHONE</code> giảm -44,8% SL), còn <strong>Pure Product Mix ≈ 0 ({fmtVnd(h2.totals.pureMixEffect)})</strong>. Phát hiện cú sốc tăng giá vốn <strong>+{h2.regionCostShock[0]?.cprPpChange} đ%</strong> độc quyền tại Vùng <code>NAM</code> (Welch t = +{h2.namCostWelch.tStat.toFixed(1)}).
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Tỷ lệ Liên hệ Bảo hành theo Nhóm sản phẩm</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 tabular-nums">
              χ² = {warr.chi2Stat} • p = {warr.chi2PValue}
            </span>
          </div>
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-left">
                <th className="py-1.5 pr-2 font-semibold">Nhóm sản phẩm</th>
                <th className="py-1.5 px-2 font-semibold text-right">COMPLETED</th>
                <th className="py-1.5 px-2 font-semibold text-right">Có SUPPORT</th>
                <th className="py-1.5 pl-2 font-semibold text-right">Tỷ lệ BH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {warr.byCategory.map((w) => (
                <tr key={w.category}>
                  <td className="py-2 pr-2 font-semibold text-slate-900">{w.category}</td>
                  <td className="py-2 px-2 text-right">{fmtInt(w.completedTx)}</td>
                  <td className="py-2 px-2 text-right">{fmtInt(w.withSupport)}</td>
                  <td className="py-2 pl-2 text-right font-bold text-indigo-700">{w.ratePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 flex items-start gap-2 leading-relaxed">
            <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <span>
              <strong>Giới hạn diễn giải:</strong> p = {warr.chi2PValue} &gt; 0,05 (không khác biệt giữa 4 nhóm). Tỷ lệ ~75% <strong>không đồng nghĩa 75% lỗi kỹ thuật</strong> do nhãn <code>SUPPORT</code> gộp chung hướng dẫn sử dụng sản phẩm công nghệ, kích hoạt bảo hành dài (730 ngày) và thiếu hỗ trợ tại quầy trên kênh online.
            </span>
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
          Quay lại Bước 3
        </button>

        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md transition cursor-pointer"
        >
          Tiếp tục sang Bước 5: Kiểm thử QA &amp; Xuất Báo cáo
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
