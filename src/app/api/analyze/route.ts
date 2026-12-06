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
    const contentType = req.headers.get("content-type") || "";
    const baseSample = loadSampleDataFromDisk();
    const inputs = {
      ...baseSample,
      runReplayTest: true,
      simulateSchemaDrift: false,
      isExternalUpload: false,
      hasCustomTargets: false,
      customColumnMap: undefined as Record<string, string> | undefined,
    };

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const mode = String(form.get("mode") || "sample");
      inputs.runReplayTest = String(form.get("runReplayTest") || "true") === "true";
      inputs.simulateSchemaDrift = String(form.get("simulateSchemaDrift") || "false") === "true";

      const customMapRaw = form.get("customColumnMap");
      if (typeof customMapRaw === "string" && customMapRaw.trim()) {
        try {
          inputs.customColumnMap = JSON.parse(customMapRaw);
        } catch {
          // ignore invalid JSON
        }
      }

      if (mode === "upload" && !inputs.simulateSchemaDrift) {
        const fileA = form.get("source_A") as File | null;
        const fileB = form.get("source_B") as File | null;
        const fileReplay = form.get("replay_batch") as File | null;
        const fileUnits = form.get("units") as File | null;
        const fileItems = form.get("items") as File | null;
        const fileParties = form.get("parties") as File | null;
        const fileTargets = form.get("targets") as File | null;
        const fileContext = form.get("context") as File | null;
        const fileEvents = form.get("events") as File | null;
        const fileSchema = form.get("schema_mapping") as File | null;

        if (!fileA) {
          return NextResponse.json(
            {
              ok: false,
              errorCode: "NO_UPLOAD_FILE",
              message: "Vui lòng tải lên ít nhất 1 tệp CSV giao dịch (hoặc bấm 'Dùng thử dữ liệu mẫu De_01').",
            },
            { status: 400 }
          );
        }

        inputs.isExternalUpload = true;
        inputs.sourceAText = await fileA.text();
        inputs.sourceAName = fileA.name || "source_A.csv";

        if (fileB && fileB.size > 0) {
          inputs.sourceBText = await fileB.text();
          inputs.sourceBName = fileB.name || "source_B.csv";
        } else {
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
        if (fileSchema && fileSchema.size > 0) {
          try {
            inputs.schemaMapping = JSON.parse(await fileSchema.text());
          } catch {
            // fallback to default mapping
          }
        }

        // For external upload, only run replay test if user actually uploaded a replay_batch file
        if (fileReplay && fileReplay.size > 0) {
          inputs.replayText = await fileReplay.text();
          inputs.runReplayTest = true;
        } else {
          inputs.runReplayTest = false;
        }
      }
    } else if (contentType.includes("application/json")) {
      const body = await req.json();
      inputs.runReplayTest = body.runReplayTest !== false;
      inputs.simulateSchemaDrift = body.simulateSchemaDrift === true;
    }

    const { summary } = runFullAnalysis(inputs, false);
    return NextResponse.json({ ok: true, data: summary });
  } catch (err: unknown) {
    if (err instanceof PipelineValidationError) {
      return NextResponse.json(
        {
          ok: false,
          errorCode: err.code,
          message: err.message,
          details: err.details,
        },
        { status: 422 }
      );
    }
    const msg = err instanceof Error ? err.message : "Lỗi không xác định khi thực thi Agent.";
    return NextResponse.json({ ok: false, errorCode: "INTERNAL_ERROR", message: msg }, { status: 500 });
  }
}
