"use client";

import React from "react";
import { ArrowRight, Target, Layers, ShieldCheck, Sparkles } from "lucide-react";

interface Step0WelcomeProps {
  onStart: () => void;
}

export default function Step0Welcome({ onStart }: Step0WelcomeProps) {
  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-10">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 text-center space-y-8">
        {/* Centered Hero Header */}
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Công ty Bán lẻ Công nghệ Minh Quang • DA301 Đề 01
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug">
            Chào mừng bạn đến với Minh Quang Data Analytics Agent
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Trợ lý phân tích dữ liệu chuẩn doanh nghiệp dẫn dắt từng bước từ nạp dữ liệu thô, làm sạch đối soát,
            khám phá EDA, tính toán KPI đến chẩn đoán biến động lợi nhuận gộp Q3–Q4 và kiểm thử tự động.
          </p>
        </div>

        {/* 3 Summary Horizontal Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-left">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Target className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">1. Bài toán giải quyết</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Hợp nhất dữ liệu đa nguồn, kiểm soát chất lượng và phân rã biến động doanh thu – lợi nhuận gộp theo thời
              gian, kênh bán hàng và danh mục sản phẩm để hỗ trợ Ban Giám đốc ra quyết định kinh doanh.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">2. 4 Kỹ năng cốt lõi (Skills)</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Chuẩn bị &amp; Đối soát dữ liệu • EDA &amp; Tương quan • Tính KPI &amp; Phân rã đóng góp • Chẩn đoán
              nguyên nhân gốc &amp; Đề xuất hành động.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">3. Cơ chế an toàn (HITL)</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Xử lý định lượng <strong>100% bằng code xác định</strong> (<code>ROUND_HALF_UP</code>), tự động cách ly dữ
              liệu lỗi không tự điền khuyết và dừng kiểm tra tại các chốt quan trọng.
            </p>
          </div>
        </div>

        {/* Single Prominent Centered CTA */}
        <div className="pt-2">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm sm:text-base shadow-md hover:shadow-lg transition cursor-pointer"
          >
            Bắt đầu sử dụng Agent
            <ArrowRight className="w-5 h-5" />
          </button>
          <p className="text-xs text-slate-400 mt-3">
            Các bước phân tích (Bước 2 → Bước 5) sẽ tự động mở khóa sau khi dữ liệu được kiểm chứng ở Bước 1.
          </p>
        </div>
      </div>
    </div>
  );
}
