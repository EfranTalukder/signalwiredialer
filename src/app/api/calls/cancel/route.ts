import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { calls } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthed } from "@/lib/auth";
import { lamlPost } from "@/lib/signalwire-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cancel a call that was created but hasn't connected yet — the agent hit hang
 * up while it still said "connecting", or an inbound call took the line.
 * Without this the browser just stops listening and SignalWire keeps ringing it.
 */
export async function POST(req: NextRequest) {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { callSid?: string | null; rowId?: string | null; reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const callSid = body.callSid ?? null;
  const rowId = body.rowId ?? null;

  if (rowId) {
    try {
      await db
        .update(calls)
        .set({ status: "canceled", endedAt: new Date() })
        .where(eq(calls.id, rowId));
    } catch (err) {
      console.error("calls/cancel: could not update row", rowId, err);
    }
  }

  if (!callSid) return NextResponse.json({ ok: true, canceled: false });

  try {
    const res = await lamlPost(`/Calls/${encodeURIComponent(callSid)}.json`, {
      Status: "completed",
    });
    if (!res.ok) {
      const text = await res.text();
      // A call that already ended returns 4xx here; that's the desired state.
      console.warn("calls/cancel: SignalWire response", res.status, text.slice(0, 200));
      return NextResponse.json({ ok: true, canceled: false, status: res.status });
    }
  } catch (err) {
    console.error("calls/cancel: request failed", err);
    return NextResponse.json({ ok: true, canceled: false });
  }

  return NextResponse.json({ ok: true, canceled: true, reason: body.reason ?? null });
}
