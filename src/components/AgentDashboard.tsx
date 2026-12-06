"use client";

import React, { useState } from "react";
import type { AnalysisSummary } from "@/lib/types";
import WizardStepperBar, { type WizardStep } from "./WizardStepperBar";
import Step0Welcome from "./Step0Welcome";
import Step1Ingestion from "./Step1Ingestion";
import Step2DataQuality from "./Step2DataQuality";
import Step3Eda from "./Step3Eda";
import Step4KpiDiagnostic from "./Step4KpiDiagnostic";
import Step5QaAndExport from "./Step5QaAndExport";

export default function AgentDashboard() {
  const [currentStep, setCurrentStep] = useState<WizardStep>(0);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState<WizardStep>(1);
  const [completedSteps, setCompletedSteps] = useState<Set<WizardStep>>(new Set());

  const [sourceMode, setSourceMode] = useState<"sample" | "upload">("upload");
  const [runReplayTest, setRunReplayTest] = useState<boolean>(true);
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [fileReplay, setFileReplay] = useState<File | null>(null);
  const [extraFiles, setExtraFiles] = useState<Record<string, File>>({});
  const [customColumnMap, setCustomColumnMap] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState<boolean>(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisSummary | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ code: string; message: string } | null>(null);
  const [lastModeUsed, setLastModeUsed] = useState<"sample" | "upload">("upload");

  function goToStep(step: WizardStep, markCompleted?: WizardStep) {
    if (markCompleted !== undefined) {
      setCompletedSteps((prev) => new Set(prev).add(markCompleted));
    }
    setMaxUnlockedStep((prev) => (step > prev ? step : prev));
    setCurrentStep(step);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function runAgent(opts?: { simulateSchemaDrift?: boolean }) {
    const simulateSchemaDrift = opts?.simulateSchemaDrift ?? false;
    setLoading(true);
    setErrorBanner(null);
    try {
      const form = new FormData();
      form.append("mode", simulateSchemaDrift ? "sample" : sourceMode);
      form.append("runReplayTest", String(runReplayTest));
      form.append("simulateSchemaDrift", String(simulateSchemaDrift));

      if (!simulateSchemaDrift && sourceMode === "upload") {
        if (!fileA) {
          setErrorBanner({
            code: "NO_UPLOAD_FILE",
            message: "Vui lòng chọn hoặc kéo thả ít nhất 1 tệp CSV giao dịch trước khi chạy Agent.",
          });
          setLoading(false);
          return;
        }
        form.append("source_A", fileA);
        if (fileB) form.append("source_B", fileB);
        if (fileReplay) form.append("replay_batch", fileReplay);
        for (const [k, f] of Object.entries(extraFiles)) {
          form.append(k, f);
        }
        if (Object.keys(customColumnMap).length > 0) {
          form.append("customColumnMap", JSON.stringify(customColumnMap));
        }
      }

      const res = await fetch("/api/analyze", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setErrorBanner({
          code: json.errorCode || "VALIDATION_ERROR",
          message: json.message || "Không thể hoàn thành phân tích.",
        });
        return;
      }

      setResult(json.data as AnalysisSummary);
      setLastModeUsed(sourceMode);
      setCompletedSteps((prev) => {
        const next = new Set(prev);
        next.add(0);
        next.add(1);
        return next;
      });
      setMaxUnlockedStep((prev) => (prev < 2 ? 2 : prev));
      setCurrentStep(2);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (e: unknown) {
      setErrorBanner({
        code: "NETWORK_ERROR",
        message: e instanceof Error ? e.message : "Lỗi kết nối máy chủ API.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleDownload(artifact: "clean" | "quarantine" | "duplicates" | "report") {
    setDownloading(artifact);
    try {
      const form = new FormData();
      form.append("artifact", artifact);
      form.append("mode", lastModeUsed);
      if (lastModeUsed === "upload" && fileA) {
        form.append("source_A", fileA);
        if (fileB) form.append("source_B", fileB);
        for (const [k, f] of Object.entries(extraFiles)) {
          form.append(k, f);
        }
        if (Object.keys(customColumnMap).length > 0) {
          form.append("customColumnMap", JSON.stringify(customColumnMap));
        }
      }
      const res = await fetch("/api/download", { method: "POST", body: form });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErrorBanner({ code: "DOWNLOAD_ERROR", message: j.message || "Lỗi xuất tệp." });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = artifact === "report" ? "minhquang_executive_report.md" : `${artifact}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Fixed Top 6-Step Progress Stepper Bar */}
      <WizardStepperBar
        currentStep={currentStep}
        maxUnlockedStep={maxUnlockedStep}
        completedSteps={completedSteps}
        executionTimeMs={result ? result.meta.executionTimeMs : null}
        onSelectStep={(step) => setCurrentStep(step)}
      />

      {/* Focused Single-Step Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {currentStep === 0 && (
          <Step0Welcome onStart={() => goToStep(1, 0)} />
        )}

        {currentStep === 1 && (
          <Step1Ingestion
            sourceMode={sourceMode}
            setSourceMode={setSourceMode}
            runReplayTest={runReplayTest}
            setRunReplayTest={setRunReplayTest}
            fileA={fileA}
            setFileA={setFileA}
            fileB={fileB}
            setFileB={setFileB}
            fileReplay={fileReplay}
            setFileReplay={setFileReplay}
            extraFiles={extraFiles}
            setExtraFiles={setExtraFiles}
            customColumnMap={customColumnMap}
            setCustomColumnMap={setCustomColumnMap}
            loading={loading}
            errorBanner={errorBanner}
            onRunAgent={runAgent}
            onBack={() => goToStep(0)}
          />
        )}

        {currentStep === 2 && result && (
          <Step2DataQuality
            data={result}
            errorBanner={errorBanner}
            downloading={downloading}
            onDownload={handleDownload}
            onBack={() => goToStep(1)}
            onNext={() => goToStep(3, 2)}
          />
        )}

        {currentStep === 3 && result && (
          <Step3Eda
            data={result}
            onBack={() => goToStep(2)}
            onNext={() => goToStep(4, 3)}
          />
        )}

        {currentStep === 4 && result && (
          <Step4KpiDiagnostic
            data={result}
            onBack={() => goToStep(3)}
            onNext={() => goToStep(5, 4)}
          />
        )}

        {currentStep === 5 && result && (
          <Step5QaAndExport
            data={result}
            downloading={downloading}
            onDownload={handleDownload}
            onBack={() => goToStep(4)}
            onRestart={() => {
              setCompletedSteps((prev) => new Set(prev).add(5));
              goToStep(1);
            }}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-400">
        Minh Quang Data Analytics Agent (DA301 Đề 01) • Dữ liệu giả lập phục vụ học tập &amp; kiểm thử • Exact BigInt ROUND_HALF_UP
      </footer>
    </div>
  );
}
