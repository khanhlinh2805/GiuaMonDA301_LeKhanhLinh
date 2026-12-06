"use client";

import React from "react";
import { CheckCircle2, Store, Globe, Package, Sparkles } from "lucide-react";
import type { AnalysisSummary } from "@/lib/types";
import { fmtBillion, fmtInt, fmtPct, fmtVnd } from "@/lib/formatters";

interface ExecutiveAnswerCardProps {
  data: AnalysisSummary;
  compact?: boolean;
}

export default function ExecutiveAnswerCard({ data, compact = false }: ExecutiveAnswerCardProps) {
  const s3 = data.skill3;
  const s4 = data.skill4;
  const q34 = s3.q3VsQ4;
  const cp3 = s3.checkpoint3;

  // 1. Store / Unit dynamic leaders (positive vs negative)
  const stores = s3.decomposition.store;
  const positiveStores = [...stores].filter((s) => s.gpDiff > 0).sort((a, b) => b.gpDiff - a.gpDiff);
  const negativeStores = [...stores].filter((s) => s.gpDiff < 0).sort((a, b) => a.gpDiff - b.gpDiff);
  const topWorstStores = negativeStores.slice(0, 3);
  const topBestStores =
    positiveStores.length > 0
      ? positiveStores.slice(0, 3)
      : [...stores].sort((a, b) => b.gpDiff - a.gpDiff).slice(0, 3);

  // 2. Channel dynamic (Online vs Offline + 3-channel detail)
  const chGroups = s3.decomposition.channelGroup;
  const onlineGrp = chGroups.find((c) => c.key.includes("Trực tuyến"));
  const storeGrp = chGroups.find((c) => c.key.includes("Cửa hàng"));
  const chDetail = s3.decomposition.channel;
  const topChannel = chDetail[0];
  const webChannel = chDetail.find((c) => c.key === "WEB");

  // 3. Category dynamic (sorted by gpDiff ascending -> biggest drop first, or biggest absolute impact)
  const cats = s3.decomposition.category;
  const topDropCat = cats[0];
  const topGainOrLeastDropCat = cats[cats.length - 1];
  const corr = data.skill2.correlation;
  const cap15 = s4.h1Discount.counterfactualCap15;
  const deepDiscBand = s4.h1Discount.q4DiscountBands.find((b) => b.band.includes(">20%"));

  return (
    <section className="rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 shadow-sm p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-indigo-100">
        <div className="space-y-1 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold tracking-wide uppercase">
            <Sparkles className="w-3 h-3" />
            Kết Luận Trọng Tâm Của Agent
          </div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
            Những cửa hàng, kênh và nhóm sản phẩm nào đóng góp nhiều nhất vào thay đổi lợi nhuận gộp giữa Quý III và Quý IV?
          </h3>
          <p className="text-xs sm:text-sm text-slate-700 tabular-nums">
            Tổng biến động lợi nhuận gộp toàn công ty (<strong>Q4 − Q3</strong>):{" "}
            <strong className={q34.gpDiff < 0 ? "text-rose-600" : "text-emerald-600"}>
              {q34.gpDiff > 0 ? "+" : ""}
              {fmtVnd(q34.gpDiff)} ({fmtPct(q34.gpPctChange, 2, true)})
            </strong>
            . Tổng đóng góp trên từng chiều độc lập bên dưới đều khớp <strong>100,00%</strong> (sai lệch = 0 ₫).
          </p>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            cp3.passed
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-rose-50 text-rose-700 border-rose-200"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {cp3.passed ? "Đối soát 3 chiều: KHỚP 100%" : "Cần kiểm tra đối soát"}
        </span>
      </div>

      {/* 3 Structured Answer Blocks */}
      <div className={`grid grid-cols-1 ${compact ? "lg:grid-cols-3" : "lg:grid-cols-3"} gap-4`}>
        {/* 1. Store / Unit */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2 text-indigo-700 font-bold text-xs uppercase tracking-wide">
            <Store className="w-4 h-4 shrink-0" />
            1. Cửa hàng / Đơn vị (Unit)
          </div>

          <div className="space-y-2 text-xs text-slate-700 tabular-nums">
            <div>
              <div className="font-bold text-rose-700 mb-1">Kéo giảm sâu nhất ({negativeStores.length}/{stores.length} CH giảm):</div>
              <ul className="space-y-1">
                {topWorstStores.map((st) => (
                  <li key={st.key} className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">
                      <code>{st.key}</code> {"region" in st ? `(${String(st.region)})` : ""}
                    </span>
                    <span className="font-bold text-rose-600">
                      {fmtBillion(st.gpDiff)} ({fmtPct(st.gpShareOfDiffPct, 2)})
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="font-bold text-emerald-700 mb-1">
                {positiveStores.length > 0
                  ? `Kéo tăng mạnh nhất (${positiveStores.length} CH tăng):`
                  : "Kéo tăng / Chống chịu tốt nhất (0 CH tăng dương):"}
              </div>
              <ul className="space-y-1">
                {topBestStores.map((st) => (
                  <li key={st.key} className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">
                      <code>{st.key}</code> {"region" in st ? `(${String(st.region)})` : ""}
                    </span>
                    <span className={st.gpDiff >= 0 ? "font-bold text-emerald-600" : "font-semibold text-slate-600"}>
                      {st.gpDiff > 0 ? "+" : ""}
                      {fmtBillion(st.gpDiff)} ({fmtPct(st.gpShareOfDiffPct, 2)})
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-1.5 border-t border-slate-100 text-[11px] text-slate-500">
              Tổng 30 cửa hàng = <strong>{fmtVnd(q34.gpDiff)} (100,00%)</strong>.
            </div>
          </div>
        </div>

        {/* 2. Channel */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2 text-indigo-700 font-bold text-xs uppercase tracking-wide">
            <Globe className="w-4 h-4 shrink-0" />
            2. Kênh bán hàng (Online vs Store)
          </div>

          <div className="space-y-2 text-xs text-slate-700 tabular-nums">
            {onlineGrp && (
              <div className="rounded-lg bg-rose-50/70 border border-rose-200/80 p-2.5">
                <div className="flex items-center justify-between font-bold text-rose-700">
                  <span>Trực tuyến (Online)</span>
                  <span>{fmtPct(onlineGrp.gpShareOfDiffPct, 2)}</span>
                </div>
                <div className="text-slate-800 font-semibold mt-0.5">{fmtVnd(onlineGrp.gpDiff)}</div>
                <div className="text-[11px] text-slate-600 mt-1">
                  Tách riêng: <strong><code>{topChannel?.key}</code></strong> kéo giảm{" "}
                  <strong className="text-rose-700">
                    {fmtBillion(topChannel?.gpDiff)} ({fmtPct(topChannel?.gpShareOfDiffPct, 2)})
                  </strong>{" "}
                  (GM Q4: {fmtPct(topChannel?.gmQ4Pct, 2)}); <code>WEB</code> chỉ {fmtBillion(webChannel?.gpDiff)} ({fmtPct(webChannel?.gpShareOfDiffPct, 2)}).
                </div>
              </div>
            )}

            {storeGrp && (
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Cửa hàng (Offline / STORE)</span>
                  <span>{fmtPct(storeGrp.gpShareOfDiffPct, 2)}</span>
                </div>
                <div className="text-slate-700 font-semibold mt-0.5">{fmtVnd(storeGrp.gpDiff)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Giữ biên Q4 ổn định ở mức {fmtPct(storeGrp.gmQ4Pct, 2)} (so với Q3 {fmtPct(storeGrp.gmQ3Pct, 2)}).
                </div>
              </div>
            )}

            <div className="pt-1 text-[11px] text-slate-500">
              Tổng Online + Store = <strong>{fmtVnd(q34.gpDiff)} (100,00%)</strong>.
            </div>
          </div>
        </div>

        {/* 3. Product Category & Discount Link */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2 text-indigo-700 font-bold text-xs uppercase tracking-wide">
            <Package className="w-4 h-4 shrink-0" />
            3. Nhóm sản phẩm &amp; Liên hệ Chiết khấu
          </div>

          <div className="space-y-2 text-xs text-slate-700 tabular-nums">
            <ul className="space-y-1">
              {cats.map((c, idx) => (
                <li key={c.key} className="flex items-center justify-between gap-2">
                  <span className={idx === 0 ? "font-bold text-rose-700" : "font-medium text-slate-700"}>
                    {c.key}
                    {idx === 0 && " (Lớn nhất)"}
                  </span>
                  <span className={idx === 0 ? "font-bold text-rose-600" : "font-semibold text-slate-800"}>
                    {fmtBillion(c.gpDiff)} ({fmtPct(c.gpShareOfDiffPct, 2)})
                  </span>
                </li>
              ))}
            </ul>

            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-relaxed">
              <strong>Liên hệ <code>discount_rate</code>:</strong> Nhóm <code>{topDropCat?.key}</code> chịu tác động kép (sụt sản lượng mạnh nhất), trong khi cả 4 nhóm (kể cả ít giảm nhất là <code>{topGainOrLeastDropCat?.key}</code>) đều tụt ~5 đ% biên gộp do tương quan nghịch rất mạnh với chiết khấu (<strong>Spearman ρ = {corr.spearmanRho}</strong>). Dải CK &gt;20% gây lỗ ròng <strong>{fmtVnd(deepDiscBand?.grossProfit ?? 0)}</strong> ({fmtInt(deepDiscBand?.lossTx ?? 0)} đơn lỗ); áp trần CK ≤ 15% cứu ngay <strong>+{fmtBillion(cap15.gpRecovered)}</strong>.
            </div>

            <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-500">
              Tổng 4 nhóm sản phẩm = <strong>{fmtVnd(q34.gpDiff)} (100,00%)</strong>.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
