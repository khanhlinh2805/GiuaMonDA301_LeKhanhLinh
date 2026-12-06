import { NextRequest, NextResponse } from "next/server";
import {
  loadSampleDataFromDisk,
  PipelineValidationError,
  runFullAnalysis,
} from "@/lib/daEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const artifact = String(form.get("artifact") || "clean");
    const mode = String(form.get("mode") || "sample");

    const baseSample = loadSampleDataFromDisk();
    const inputs = {
      ...baseSample,
      runReplayTest: false,
      simulateSchemaDrift: false,
      isExternalUpload: false,
      hasCustomTargets: false,
      customColumnMap: undefined as Record<string, string> | undefined,
    };

    const customMapRaw = form.get("customColumnMap");
    if (typeof customMapRaw === "string" && customMapRaw.trim()) {
      try {
        inputs.customColumnMap = JSON.parse(customMapRaw);
      } catch {
        // ignore
      }
    }

    if (mode === "upload") {
      const fileA = form.get("source_A") as File | null;
      const fileB = form.get("source_B") as File | null;
      const fileUnits = form.get("units") as File | null;
      const fileItems = form.get("items") as File | null;
      const fileParties = form.get("parties") as File | null;
      const fileTargets = form.get("targets") as File | null;
      const fileContext = form.get("context") as File | null;
      const fileEvents = form.get("events") as File | null;

      if (fileA && fileA.size > 0) {
        inputs.isExternalUpload = true;
        inputs.sourceAText = await fileA.text();
        inputs.sourceAName = fileA.name || "source_A.csv";
      }
      if (fileB && fileB.size > 0) {
        inputs.sourceBText = await fileB.text();
        inputs.sourceBName = fileB.name || "source_B.csv";
      } else if (fileA && fileA.size > 0) {
        inputs.sourceBText = "";
      }
      if (fileUnits && fileUnits.size > 0) inputs.unitsText = await fileUnits.text();
      if (fileItems && fileItems.size > 0) inputs.itemsText = await fileItems.text();
      if (fileParties && fileParties.size > 0) inputs.partiesText = await fileParties.text();
      if (fileTargets && fileTargets.size > 0) {
        inputs.targetsText = await fileTargets.text();
        inputs.hasCustomTargets = true;
      }
      if (fileContext && fileContext.size > 0) inputs.contextText = await fileContext.text();
      if (fileEvents && fileEvents.size > 0) inputs.eventsText = await fileEvents.text();
    }

    const { artifacts } = runFullAnalysis(inputs, true);
    if (!artifacts) {
      return NextResponse.json({ ok: false, message: "Không tạo được tệp kết quả." }, { status: 500 });
    }

    const map: Record<string, { content: string; filename: string; mime: string }> = {
      clean: { content: artifacts.cleanCsv, filename: "clean.csv", mime: "text/csv; charset=utf-8" },
      quarantine: { content: artifacts.quarantineCsv, filename: "quarantine.csv", mime: "text/csv; charset=utf-8" },
      duplicates: { content: artifacts.duplicatesCsv, filename: "duplicates.csv", mime: "text/csv; charset=utf-8" },
      report: { content: artifacts.reportMd, filename: "minhquang_executive_report.md", mime: "text/markdown; charset=utf-8" },
    };

    const target = map[artifact] || map.clean;
    return new NextResponse(target.content, {
      status: 200,
      headers: {
        "Content-Type": target.mime,
        "Content-Disposition": `attachment; filename="${target.filename}"`,
      },
    });
  } catch (err: unknown) {
    if (err instanceof PipelineValidationError) {
      return NextResponse.json({ ok: false, errorCode: err.code, message: err.message }, { status: 422 });
    }
    const msg = err instanceof Error ? err.message : "Lỗi xuất tệp.";
    return NextResponse.json({ ok: false, message: msg }, { status: 500 });
  }
}
