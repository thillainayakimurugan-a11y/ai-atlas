import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".java",
  ".c",
  ".cpp",
  ".html",
  ".css",
  ".sql",
  ".yaml",
  ".yml",
  ".xml",
  ".log",
]);

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const rateKey = `upload:${user.id}`;

  const rate = checkRateLimit(rateKey, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Upload limit reached. Try again in ${rate.resetInSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds maximum 5MB size limit." },
        { status: 400 }
      );
    }

    const ext = getExtension(file.name);
    const mimeType = file.type || "application/octet-stream";
    const buffer = Buffer.from(await file.arrayBuffer());

    let extractedText = "";
    let pagesCount: number | undefined;

    if (ext === ".pdf" || mimeType === "application/pdf") {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      try {
        const textResult = await parser.getText();
        extractedText = (textResult.text || "").trim();
        pagesCount = textResult.total;
      } finally {
        await parser.destroy().catch(() => undefined);
      }
    } else if (TEXT_EXTENSIONS.has(ext) || mimeType.startsWith("text/")) {
      extractedText = buffer.toString("utf8").trim();
    } else {
      return NextResponse.json(
        {
          error:
            "Unsupported file format. Upload PDF, TXT, MD, CSV, JSON, or source code files.",
        },
        { status: 400 }
      );
    }

    const boundedText = extractedText.slice(0, 40000);

    return NextResponse.json({
      attachment: {
        name: file.name,
        mimeType,
        size: file.size,
        pagesCount,
        extractedText: boundedText,
        extractedTextPreview: boundedText.slice(0, 320),
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to process uploaded file.",
      },
      { status: 500 }
    );
  }
}
