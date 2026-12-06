"use client";

import React from "react";
import {
  Sparkles,
  UploadCloud,
  ShieldCheck,
  LineChart,
  PieChart,
  CheckSquare,
  Check,
  Lock,
} from "lucide-react";

export type WizardStep = 0 | 1 | 2 | 3 | 4 | 5;

export const WIZARD_STEPS: {
  id: WizardStep;
  shortLabel: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 0, shortLabel: "Bước 0", title: "Giới thiệu", icon: Sparkles },
  { id: 1, shortLabel: "Bước 1", title: "Nạp dữ liệu", icon: UploadCloud },
  { id: 2, shortLabel: "Bước 2", title: "Làm sạch & Đối soát", icon: ShieldCheck },
  { id: 3, shortLabel: "Bước 3", title: "EDA & Giả thuyết", icon: LineChart },
  { id: 4, shortLabel: "Bước 4", title: "KPI & Chẩn đoán Q3-Q4", icon: PieChart },
  { id: 5, shortLabel: "Bước 5", title: "Kiểm thử QA & Báo cáo", icon: CheckSquare },
];

interface WizardStepperBarProps {
  currentStep: WizardStep;
  maxUnlockedStep: WizardStep;
  completedSteps: Set<WizardStep>;
  executionTimeMs: number | null;
  onSelectStep: (step: WizardStep) => void;
}

export default function WizardStepperBar({
  currentStep,
  maxUnlockedStep,
  completedSteps,
  executionTimeMs,
  onSelectStep,
}: WizardStepperBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3">
        {/* Top brand + execution time row */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <button
            onClick={() => onSelectStep(0)}
            className="flex items-center gap-2.5 text-left group cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition leading-tight">
                Minh Quang Data Analytics Agent
              </div>
              <div className="text-[11px] text-slate-500">
                DA301 Đề 01 • Guided 6-Step Analysis Wizard
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {executionTimeMs !== null ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Đã chạy động: {(executionTimeMs / 1000).toFixed(2)}s
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                Chưa nạp dữ liệu
              </span>
            )}
          </div>
        </div>

        {/* 6-Step Horizontal Progress Stepper */}
        <nav aria-label="Tiến trình phân tích 6 bước" className="overflow-x-auto pb-0.5">
          <ol className="flex items-center gap-1.5 min-w-[780px]">
            {WIZARD_STEPS.map((s, idx) => {
              const Icon = s.icon;
              const isActive = currentStep === s.id;
              const isCompleted = completedSteps.has(s.id);
              const isLocked = s.id > maxUnlockedStep;

              const statusText = isLocked
                ? "Chưa chạy"
                : isActive
                  ? "Đang xem"
                  : isCompleted
                    ? "Hoàn thành ✓"
                    : "Sẵn sàng";

              return (
                <React.Fragment key={s.id}>
                  <li className="flex-1 min-w-0">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => !isLocked && onSelectStep(s.id)}
                      className={`w-full rounded-xl border px-2.5 py-2 text-left transition flex items-center gap-2 ${
                        isActive
                          ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                          : isCompleted
                            ? "bg-emerald-50/70 border-emerald-200 text-slate-900 hover:bg-emerald-50 cursor-pointer"
                            : isLocked
                              ? "bg-slate-50 border-slate-200/70 text-slate-400 cursor-not-allowed opacity-75"
                              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      }`}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive
                            ? "bg-white/20 text-white"
                            : isCompleted
                              ? "bg-emerald-600 text-white"
                              : isLocked
                                ? "bg-slate-200/80 text-slate-400"
                                : "bg-indigo-50 text-indigo-600"
                        }`}
                      >
                        {isLocked ? (
                          <Lock className="w-3 h-3" />
                        ) : isCompleted && !isActive ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Icon className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[10px] font-semibold uppercase tracking-wide leading-none ${
                            isActive ? "text-indigo-100" : isCompleted ? "text-emerald-700" : "text-slate-400"
                          }`}
                        >
                          {s.shortLabel} • {statusText}
                        </div>
                        <div
                          className={`text-xs font-bold truncate mt-0.5 ${
                            isActive ? "text-white" : isLocked ? "text-slate-400" : "text-slate-800"
                          }`}
                        >
                          {s.title}
                        </div>
                      </div>
                    </button>
                  </li>
                  {idx < WIZARD_STEPS.length - 1 && (
                    <div
                      className={`w-3 h-0.5 shrink-0 rounded-full ${
                        completedSteps.has(s.id) ? "bg-emerald-400" : "bg-slate-200"
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </ol>
        </nav>
      </div>
    </header>
  );
}
