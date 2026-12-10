import { NextResponse } from "next/server";
import { discoverCareerLinks } from "@/lib/titles/careerDiscovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send a JSON body with a company URL." }, { status: 400 });
  }

  const rawUrl = typeof (body as { url?: unknown } | null)?.url === "string" ? (body as { url: string }).url : "";
  if (!rawUrl.trim()) {
    return NextResponse.json({ error: "Send a JSON body with a company URL." }, { status: 400 });
  }

  try {
    const result = await discoverCareerLinks(rawUrl);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not scan that site." },
      { status: 400 },
    );
  }
}
