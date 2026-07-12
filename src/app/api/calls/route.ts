import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { calls, recordings } from "@/db/schema";
import { and, desc, eq, gte, sql } from "drizzle-orm";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const callSid = req.nextUrl.searchParams.get("callSid");
    const fromNumber = req.nextUrl.searchParams.get("fromNumber");
    const toNumber = req.nextUrl.searchParams.get("toNumber");
    const recent = req.nextUrl.searchParams.get("recent");

  // Lookup by callSid — used once SignalWireProvider learns the webhook-assigned CallSid
  if (callSid) {
        const rows = await db
          .select()
          .from(calls)
          .where(eq(calls.signalwireCallSid, callSid))
          .limit(1);
        return NextResponse.json(rows);
  }

  // Lookup by from/to within the last 2 minutes — used by SignalWireProvider right
  // after dialing to find the row the webhook just created (it doesn't know the
  // CallSid yet, since that's assigned server-side once the call reaches SignalWire).
  if (recent && fromNumber && toNumber) {
        const since = new Date(Date.now() - 2 * 60 * 1000);
        const [row] = await db
          .select()
          .from(calls)
          .where(
                and(
                        eq(calls.fromNumber, fromNumber),
                        eq(calls.toNumber, toNumber),
                        gte(calls.startedAt, since),
                ),
          )
          .orderBy(desc(calls.startedAt))
          .limit(1);
        return NextResponse.json(row ?? null);
  }

  const rows = await db
      .select({
              call: calls,
              recordingUrl: recordings.url,
              recordingId: recordings.id,
      })
      .from(calls)
      .leftJoin(recordings, eq(recordings.callId, calls.id))
      .orderBy(desc(calls.startedAt))
      .limit(500);
    return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
    const body = await req.json();
    const [row] = await db
      .insert(calls)
      .values({
              signalwireCallSid: body.signalwireCallSid ?? null,
              signalwireLegSid: body.signalwireLegSid ?? null,
              direction: body.direction ?? "outbound",
              fromNumber: String(body.fromNumber ?? ""),
              toNumber: String(body.toNumber ?? ""),
              leadId: body.leadId ?? null,
              status: body.status ?? "initiated",
      })
      .returning();
    return NextResponse.json(row);
}

export async function PATCH(req: NextRequest) {
    const body = await req.json();
    if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const patch: Record<string, unknown> = {};
    for (const k of ["disposition", "notes", "leadId", "status"]) {
          if (k in body) patch[k] = body[k];
    }
    const [row] = await db.update(calls).set(patch).where(eq(calls.id, body.id)).returning();
    if (body.leadId) {
          await db.execute(sql`UPDATE leads SET last_called_at = NOW() WHERE id = ${body.leadId}`);
    }
    return NextResponse.json(row);
}
