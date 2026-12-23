import { NextResponse } from "next/server";
import { resolveActiveGithubToken, testGithubToken } from "@/lib/git-github";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      githubToken?: string;
    };
    const token =
      typeof body.githubToken === "string" && body.githubToken.trim()
        ? body.githubToken.trim()
        : resolveActiveGithubToken();

    if (!token) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Token GitHub belum diisi. Tempel Personal Access Token terlebih dahulu.",
        },
        { status: 400 }
      );
    }

    const user = await testGithubToken(token);
    return NextResponse.json(user);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal terhubung ke GitHub.";
    const status = message.includes("401") ? 401 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
