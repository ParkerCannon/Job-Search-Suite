import { NextResponse } from "next/server";
import { exportBackupJson, importBackupJson } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    const json = await exportBackupJson();
    return new NextResponse(json, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="job-search-suite-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not export backup." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const json = await request.text();
    await importBackupJson(json);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not import backup." }, { status: 400 });
  }
}
