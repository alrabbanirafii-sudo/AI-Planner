import { connection, NextResponse } from "next/server";
import { listAllTemplates } from "@/lib/template-service";

export async function GET() {
  await connection();
  return NextResponse.json({
    templates: listAllTemplates(),
  });
}
