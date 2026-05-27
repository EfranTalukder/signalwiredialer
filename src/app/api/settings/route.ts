import { NextResponse } from "next/server";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

// Ensure a settings row always exists (id = 1 is the singleton)
async function ensureSettings() {
  const rows = await db.select().from(settings).where(eq(settings.id, 1));
  if (rows.length === 0) {
    await db.insert(settings).values({ id: 1, recordCalls: true });
    return { id: 1, recordCalls: true };
  }
  return rows[0];
}

export async function GET() {
  try {
    const row = await ensureSettings();
    return NextResponse.json({ recordCalls: row.recordCalls });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const body = await req.json();
  const { recordCalls } = body as { recordCalls: boolean };

  if (typeof recordCalls !== "boolean") {
    return NextResponse.json({ error: "recordCalls must be a boolean" }, { status: 400 });
  }

  try {
    // Upsert — creates the row if it doesn't exist yet, otherwise updates it.
    await db
      .insert(settings)
      .values({ id: 1, recordCalls, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: settings.id,
        set: { recordCalls, updatedAt: new Date() },
      });

    return NextResponse.json({ recordCalls });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

