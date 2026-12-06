"use client";

import React from "react";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import type { AnalysisSummary } from "@/lib/types";
import { fmtInt, fmtMillion, fmtVnd } from "@/lib/formatters";

interface Step3EdaProps {
  data: AnalysisSummary;
  onBack: () => void;
  onNext: () => void;
}

export default function Step3Eda({ data, onBack, onNext }: Step3EdaProps) {
  const s2 = data.skill2;
  const d = s2.descriptive;
  const corr = s2.correlation;

  const q13Bubbles = corr.scatterBubbles.filter((b) => b.cohort === "Q1–Q3");
  const q4NonMktBubbles = corr.scatterBubbles.filter((b) => b.cohort === "Q4 STORE/WEB");
  const q4MktBubbles = corr.scatterBubbles.filter((b) => b.cohort === "Q4 MARKETPLACE");

  const stats8 = [
    { label: "Số quan sát (N)", value: `${fmtInt(d.N)} đơn`, note: "100% tập COMPLETED" },
    { label: "Mean (Trung bình)", value: fmtVnd(d.mean), note: `Lõi bán lẻ ≤5: ${fmtMillion(d.retailOnly.mean)}` },
    { label: "Median (Trung vị)", value: fmtVnd(d.median), note: "Thấp hơn Mean 15,7%" },
    { label: "Std Dev (ddof=1)", value: fmtVnd(d.stdSample), note: `CV = ${d.cv} (phân tán cao)` },
    { label: "Min", value: fmtVnd(d.min), note: "Đơn 1 SP sau chiết khấu" },
    { label: "Max", value: fmtVnd(d.max), note: "Đơn sỉ qty = 150 (hợp lệ)" },
    { label: "P25", value: fmtVnd(d.p25), note: "25% đơn ≤ 5,80M ₫" },
    { label: "P75", value: fmtVnd(d.p75), note: `IQR = ${fmtMillion(d.iqr)}` },
  ];

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Bước 3 / 5 • Task 3 — Exploratory Data Analysis &amp; Hypotheses
        </span>
        <h2 className="text-xl font-bold text-slate-900 mt-0.5">
          Khám phá Dữ liệu (EDA), Phân tích Tương quan &amp; Đề xuất Giả thuyết
        </h2>
      </div>

      {/* 8 Descriptive Stats Table + Interpretation Box */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            1. Thống kê mô tả 8 chỉ số Doanh thu mỗi giao dịch trên tập COMPLETED (Đơn vị: VNĐ, quy ước mẫu ddof=1)
          </h3>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 tabular-nums">
            Skewness = +{d.skewness} (Lệch phải mạnh)
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          {stats8.map((st) => (
            <div key={st.label} className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
              <div className="text-slate-500 font-medium">{st.label}</div>
              <div className="text-sm font-bold text-slate-900 mt-1">{st.value}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{st.note}</div>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-indigo-50/60 border border-indigo-200/80 p-4 text-xs text-slate-700 flex items-start gap-2.5 leading-relaxed">
          <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <strong>Ý nghĩa thực tế:</strong> Giá trị <strong>Mean ({fmtMillion(d.mean)})</strong> lớn hơn{" "}
            <strong>Median ({fmtMillion(d.median)})</strong> tới +15,7% và <strong>Std Dev ({fmtMillion(d.stdSample)})</strong> vượt cả Mean là do cấu trúc 2 tầng của bán lẻ công nghệ: chỉ <strong>{d.bulkOnly.N} đơn mua sỉ B2B (0,19% số đơn, qty 20–150)</strong> nhưng đóng góp tới <strong>{d.bulkOnly.revenueSharePct}% doanh thu</strong>, kéo mạnh đuôi phải lên {fmtMillion(d.max)}. Nếu tách riêng lõi bán lẻ (<code>qty ≤ 5</code>), Std giảm gần 3 lần còn {fmtMillion(d.retailOnly.stdSample)}.
          </div>
        </div>
      </div>

      {/* 2x2 Grid for 4 Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h4 className="text-sm font-bold text-slate-900">Biểu đồ 1: Phân phối doanh thu giao dịch COMPLETED</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Lõi bán lẻ ≤ 35 triệu ₫ (99,81% đơn); ngoài khung còn {fmtInt(s2.over35MCount)} đơn ngoại lai sỉ đến {fmtMillion(d.max)}.
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s2.histogramBins} margin={{ top: 8, right: 8, left: -12, bottom: 26 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748B" }} angle={-35} textAnchor="end" interval={1} />
                <YAxis tick={{ fontSize: 10, fill: "#64748B" }} />
                <Tooltip formatter={(val: number) => [`${fmtInt(val)} đơn`, "Số giao dịch"]} />
                <Bar dataKey="count" name="Số đơn COMPLETED" fill="#4F46E5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h4 className="text-sm font-bold text-slate-900">Biểu đồ 2: Xu hướng Doanh thu &amp; LN gộp theo Tháng (2025)</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Điểm gãy T10/2025: chiết khấu vọt 6,8% → 11,1%, biên LN gộp rơi từ 16,1% (Q3) xuống 11,1% (Q4).
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={s2.monthlyTrend} margin={{ top: 8, right: 4, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: "#64748B" }} />
                <YAxis yAxisId="left" tick={{ fontSize: 10, fill: "#64748B" }} unit="t" />
                <YAxis yAxisId="right" orientation="right" domain={[0, 22]} tick={{ fontSize: 10, fill: "#64748B" }} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="left" dataKey="revenueB" name="Doanh thu (tỷ)" fill="#6366F1" radius={[3, 3, 0, 0]} />
                <Bar yAxisId="left" dataKey="grossProfitB" name="LN gộp (tỷ)" fill="#10B981" radius={[3, 3, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="grossMarginPct" name="Biên LN (%)" stroke="#059669" strokeWidth={2.2} dot={{ r: 2.5 }} />
                <Line yAxisId="right" type="monotone" dataKey="avgDiscountPct" name="Chiết khấu (%)" stroke="#E11D48" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 2.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h4 className="text-sm font-bold text-slate-900">Biểu đồ 3: So sánh Kênh bán hàng &amp; Nhóm sản phẩm</h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            <code>WEB</code> (16,07%) &amp; <code>STORE</code> (15,98%) giữ biên cao; <code>MARKETPLACE</code> kéo biên trực tuyến xuống 13,18%.
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[...s2.channels, ...s2.categories]} margin={{ top: 8, right: 8, left: -10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748B" }} angle={-20} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 10, fill: "#64748B" }} unit="t" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenueB" name="Doanh thu (tỷ ₫)" fill="#4F46E5" radius={[3, 3, 0, 0]} />
                <Bar dataKey="grossProfitB" name="LN gộp (tỷ ₫)" fill="#10B981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h4 className="text-sm font-bold text-slate-900">Biểu đồ 4: Phân tán <code>discount_rate</code> vs <code>gross_margin</code></h4>
          <p className="text-xs text-slate-500 mt-0.5 mb-3 tabular-nums">
            n = {fmtInt(corr.nValidPairs)} • Spearman <strong>ρ = {corr.spearmanRho}</strong> | Pearson r = {corr.pearsonR} (p {corr.pValueStr}) • {fmtInt(corr.negGmCount)} đơn lỗ gộp.
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 12, bottom: 6, left: -12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" dataKey="discountPct" name="Chiết khấu" unit="%" domain={[0, 31]} tick={{ fontSize: 10, fill: "#64748B" }} />
                <YAxis type="number" dataKey="gmPct" name="Biên LN gộp" unit="%" domain={[-24, 28]} tick={{ fontSize: 10, fill: "#64748B" }} />
                <ZAxis type="number" dataKey="count" range={[24, 180]} name="Số giao dịch" />
                <Tooltip formatter={(val: number, name: string) => [name === "Số giao dịch" ? `${fmtInt(val)} đơn` : `${val}%`, name]} />
                <Legend wrapperStyle={{ fontSize: 10.5 }} />
                <ReferenceLine y={0} stroke="#E11D48" strokeDasharray="4 4" strokeWidth={1.4} />
                <Scatter name="Q1–Q3" data={q13Bubbles} fill="#6366F1" fillOpacity={0.75} />
                <Scatter name="Q4 STORE/WEB" data={q4NonMktBubbles} fill="#F59E0B" fillOpacity={0.8} />
                <Scatter name="Q4 MARKETPLACE" data={q4MktBubbles} fill="#E11D48" fillOpacity={0.85} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Correlation Explanation, Outliers & 2 Hypotheses */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            2. Phân tích Tương quan, Ngoại lai Tiêu biểu &amp; 2 Giả thuyết Kiểm chứng
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Chọn <strong>Spearman (ρ = {corr.spearmanRho}, p {corr.pValueStr})</strong> làm hệ số chính (báo cáo song hành Pearson r = {corr.pearsonR}, R² = {corr.rSquared}) vì <code>discount_rate</code> rời rạc 12 bậc, <code>gross_margin</code> lệch trái có đuôi âm sâu và quan hệ kế toán mang tính phi tuyến lõm. <strong>Giới hạn:</strong> Tương quan nghịch rất mạnh nhưng không đồng nhất với nhân quả đơn lẻ do còn biến nhiễu tỷ lệ giá vốn nền (<code>unit_cost/unit_price</code>) và chiến dịch tập trung ở <code>MARKETPLACE</code> Q4.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-left">
                <th className="py-2 pr-3 font-semibold">Ngoại lai tiêu biểu</th>
                <th className="py-2 px-3 font-semibold">record_id</th>
                <th className="py-2 px-3 font-semibold">Kênh • Nhóm</th>
                <th className="py-2 px-3 font-semibold text-right">SL</th>
                <th className="py-2 px-3 font-semibold text-right">CK</th>
                <th className="py-2 px-3 font-semibold text-right">Doanh thu</th>
                <th className="py-2 px-3 font-semibold text-right">LN gộp</th>
                <th className="py-2 pl-3 font-semibold text-right">Biên LN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {corr.outlierCases.map(
                (oc) =>
                  oc && (
                    <tr key={oc.record_id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-medium text-slate-800">{oc.role}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">{oc.record_id}</td>
                      <td className="py-2.5 px-3 text-slate-600">{oc.channel} • {oc.category}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">{oc.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">{oc.discount_pct}%</td>
                      <td className="py-2.5 px-3 text-right">{fmtVnd(oc.revenue)}</td>
                      <td className={`py-2.5 px-3 text-right font-bold ${oc.gross_profit < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                        {fmtVnd(oc.gross_profit)}
                      </td>
                      <td className={`py-2.5 pl-3 text-right font-bold ${oc.gross_margin_pct < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                        {oc.gross_margin_pct}%
                      </td>
                    </tr>
                  )
              )}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="text-xs font-bold text-indigo-700 mb-1">Giả thuyết 1 (H1 — Mức chiết khấu)</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Chiết khấu vượt biên gốc (<code>discount_rate ≥ 17%</code> trên <code>MARKETPLACE</code> Q4) trực tiếp phá hủy biên lợi nhuận gộp, làm lợi nhuận gộp Q4 giảm nhanh hơn gấp 2 lần tốc độ giảm doanh số.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="text-xs font-bold text-amber-800 mb-1">Giả thuyết 2 (H2 — Cơ cấu sản phẩm &amp; Giá vốn)</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Sự co hẹp tỷ trọng nhóm <code>PHONE</code> trong Q4 cùng áp lực tăng tỷ lệ giá vốn đầu vào làm suy yếu cấu trúc sinh lời trên mỗi đồng doanh thu (sẽ kiểm chứng định lượng ở Bước 4).
            </p>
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
          Quay lại Bước 2
        </button>

        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md transition cursor-pointer"
        >
          Tiếp tục sang Bước 4: KPI &amp; Chẩn đoán
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
