import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { calls, numbers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAuthed } from "@/lib/auth";
import {
  agentSipUri,
  isE164,
  lamlPost,
  webhookUrl,
} from "@/lib/signalwire-server";
import { toE164 } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Start an outbound call.
 *
 * The browser does NOT dial the PSTN number over SIP. Instead we ask
 * SignalWire (REST) to place a call TO the agent's SIP endpoint, and hand it a
 * LaML URL. When the agent's browser answers, that LaML bridges the call out to
 * the destination with whichever caller ID the agent picked.
 *
 * Why not dial straight from the browser? A raw SIP INVITE has nowhere to carry
 * "use this caller ID", so the previous version smuggled it through the dialled
 * SIP user-part ("sip:{dest}~{callerId}@domain"). SignalWire accepted the INVITE
 * but the resulting cXML call failed the moment it tried to <Dial> out, and the
 * browser was left hanging on "connecting" with no error. Originating from the
 * server removes the hack entirely: caller ID and destination are ordinary
 * parameters we control, and any failure comes back as a real error message.
 */
export async function POST(req: NextRequest) {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { to?: string; from?: string; leadId?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const to = toE164(String(body.to ?? ""));
  const from = String(body.from ?? "").trim();
  const leadId = body.leadId ?? null;

  if (!isE164(to)) {
    return NextResponse.json(
      { error: `"${body.to}" is not a valid phone number` },
      { status: 400 },
    );
  }
  if (!isE164(from)) {
    return NextResponse.json(
      { error: "No valid 'from' number selected" },
      { status: 400 },
    );
  }

  // The caller ID must be one of our own numbers. Without this check the
  // endpoint would happily spoof any caller ID a client asked for.
  const known = await db.select().from(numbers).where(eq(numbers.e164, from)).limit(1);
  if (known.length === 0) {
    return NextResponse.json(
      {
        error:
          `${from} is not in your numbers list. Add it under Settings, and make ` +
          `sure it's purchased or verified in SignalWire.`,
      },
      { status: 400 },
    );
  }

  // The row id is generated up front so it can ride in the callback URLs, but
  // the row itself is only written once SignalWire has accepted the call —
  // otherwise every refused origination would leave a phantom row skewing the
  // stats and showing as "Ongoing" forever on the recordings page.
  const rowId = randomUUID();

  let res: Response;
  try {
    res = await lamlPost("/Calls.json", {
      To: agentSipUri(),
      From: from,
      Url: webhookUrl({ leg: "bridge", row: rowId, dest: to, cid: from }),
      Method: "POST",
      StatusCallback: webhookUrl({ leg: "status", row: rowId }),
      StatusCallbackMethod: "POST",
      // Only the terminal event. This is a safety net for calls that never
      // reach <Dial>; the bridge's own action callback is the source of truth.
      StatusCallbackEvent: "completed",
      Timeout: "30",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("calls/start: config error", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const text = await res.text();
  if (!res.ok) {
    let message = `SignalWire rejected the call (HTTP ${res.status})`;
    try {
      const j = JSON.parse(text);
      if (j?.message) message = String(j.message);
      if (j?.detail) message += ` — ${j.detail}`;
      if (j?.more_info) message += ` (${j.more_info})`;
    } catch {
      if (text) message += `: ${text.slice(0, 300)}`;
    }
    console.error("calls/start: SignalWire error", res.status, text.slice(0, 800));
    return NextResponse.json({ error: message }, { status: 502 });
  }

  let sid: string | null = null;
  try {
    sid = JSON.parse(text)?.sid ?? null;
  } catch {
    /* non-JSON success body shouldn't happen, but don't fail the call over it */
  }

  try {
    await db.insert(calls).values({
      id: rowId,
      signalwireCallSid: sid,
      direction: "outbound",
      fromNumber: from,
      toNumber: to,
      leadId,
      status: "initiated",
    });
  } catch (err) {
    // The call is already ringing — losing the history row must not fail it.
    console.error("calls/start: could not write call row", rowId, err);
  }

  return NextResponse.json({ ok: true, rowId, callSid: sid, to, from });
}
