import type { runFullAnalysis } from "./daEngine";

export type AnalysisSummary = ReturnType<typeof runFullAnalysis>["summary"];
