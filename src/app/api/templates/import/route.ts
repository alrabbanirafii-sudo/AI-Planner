import { NextResponse } from "next/server";
import { importCustomBlueprint } from "@/lib/template-service";

const MAX_BLUEPRINT_BYTES = 512_000;

export async function POST(request: Request) {
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BLUEPRINT_BYTES) {
      return NextResponse.json(
        { error: "Ukuran file blueprint melebihi batas 500 KB." },
        { status: 413 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Format JSON blueprint tidak valid." },
        { status: 400 }
      );
    }

    const template = importCustomBlueprint(parsed);
    return NextResponse.json({ template }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal mengimpor blueprint.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
