import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { calls, recordings, settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { lamlResponse, webhookUrl, xmlEscape } from "@/lib/signalwire-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function xml(body: string) {
  return new NextResponse(body, {
    status: 200,
    headers: { "content-type": "text/xml", "cache-control": "no-store" },
  });
}

async function parseBody(req: NextRequest): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const form = await req.formData();
    for (const [k, v] of form.entries()) out[k] = String(v);
  } catch {
    /* SignalWire always posts form-encoded; ignore anything else */
  }
  return out;
}

// Recording is opt-out via Settings. A failure to read it must never take the
// call down, so it falls back to "on" (matching the Settings default).
async function recordingEnabled(): Promise<boolean> {
  try {
    const rows = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
    return rows.length === 0 ? true : rows[0].recordCalls;
  } catch (err) {
    console.error("webhook: settings lookup failed, defaulting to record=on", err);
    return true;
  }
}

function dialAttrs(opts: {
  callerId?: string;
  action?: string;
  record: boolean;
  recordCallback?: string;
}) {
  return [
    opts.callerId ? `callerId="${xmlEscape(opts.callerId)}"` : "",
    // On the inbound branch this gives the caller real ringback instead of
    // dead air while the browser is alerted. On the outbound bridge leg the
    // parent is already answered so it's a no-op, but harmless.
    `answerOnBridge="true"`,
    opts.action ? `action="${xmlEscape(opts.action)}" method="POST"` : "",
    opts.record && opts.recordCallback
      ? `record="record-from-answer-dual" recordingStatusCallback="${xmlEscape(
          opts.recordCallback,
        )}" recordingStatusCallbackMethod="POST"`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function POST(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const leg = q.get("leg");
  const rowId = q.get("row");
  const p = await parseBody(req);
  const callSid = p.CallSid;

  try {
    /* ── 1. Agent's browser answered our server-originated call ──────────────
       Bridge it out to the destination with the caller ID the agent picked.
       dest/cid ride in the query string (we put them there) so this branch
       still works even if the database is unreachable. */
    if (leg === "bridge") {
      const dest = q.get("dest") ?? "";
      const cid = q.get("cid") ?? process.env.NEXT_PUBLIC_SIGNALWIRE_CALLER_ID ?? "";
      if (!dest) {
        console.error("webhook: bridge leg with no destination", { rowId, callSid });
        return xml(lamlResponse("<Hangup/>"));
      }

      if (rowId && callSid) {
        try {
          await db
            .update(calls)
            .set({ signalwireCallSid: callSid, status: "ringing" })
            .where(eq(calls.id, rowId));
        } catch (err) {
          console.error("webhook: could not attach CallSid to row", rowId, err);
        }
      }

      const record = await recordingEnabled();
      const attrs = dialAttrs({
        callerId: cid,
        action: webhookUrl({ leg: "dialend", ...(rowId ? { row: rowId } : {}) }),
        record,
        recordCallback: webhookUrl({
          leg: "recording",
          ...(rowId ? { row: rowId } : {}),
        }),
      });
      return xml(
        lamlResponse(`<Dial ${attrs}><Number>${xmlEscape(dest)}</Number></Dial>`),
      );
    }

    /* ── 2. Recording is ready ───────────────────────────────────────────────
       Guarded on there being no DialCallStatus: cXML includes recording fields
       on the <Dial> action callback too, and that request belongs to branch 3. */
    if (leg === "recording" || (p.RecordingSid && !p.DialCallStatus && leg !== "dialend")) {
      if (p.RecordingSid) {
        const call = await findCall(rowId, callSid);
        if (call) {
          await db
            .insert(recordings)
            .values({
              callId: call.id,
              signalwireRecordingSid: p.RecordingSid,
              url: p.RecordingUrl ?? null,
              durationSec: p.RecordingDuration
                ? parseInt(p.RecordingDuration, 10)
                : null,
              format: "mp3",
            })
            .onConflictDoNothing();
        } else {
          console.warn("webhook: recording with no matching call row", {
            rowId,
            callSid,
          });
        }
      }
      return xml(lamlResponse());
    }

    /* ── 3. The <Dial> finished ────────────────────────────────────────────── */
    if (leg === "dialend" || p.DialCallStatus) {
      const call = await findCall(rowId, callSid);
      if (call) {
        const ended = new Date();
        const duration = p.DialCallDuration ? parseInt(p.DialCallDuration, 10) : 0;
        // "answered" must mean the DESTINATION picked up, not the agent's own
        // browser leg (which auto-answers instantly). Everything downstream —
        // connect rate, number health, talk time — keys off answeredAt.
        const answered = p.DialCallStatus === "completed" || p.DialCallStatus === "answered";
        await db
          .update(calls)
          .set({
            status: answered ? "ended" : (p.DialCallStatus ?? "ended"),
            endedAt: ended,
            durationSec: duration,
            answeredAt: answered
              ? (call.answeredAt ?? new Date(ended.getTime() - duration * 1000))
              : null,
          })
          .where(eq(calls.id, call.id));
      }
      // Nothing left to do on the agent's leg once the bridge ends.
      return xml(lamlResponse("<Hangup/>"));
    }

    /* ── 4. StatusCallback pings for the agent leg ─────────────────────────── */
    if (leg === "status") {
      const call = await findCall(rowId, callSid);
      // This is the AGENT's leg, not the destination. It is only a safety net
      // for calls that never reached <Dial> at all — it must never overwrite an
      // outcome the dialend branch already recorded, or every call would end up
      // looking like a connected "ended" call.
      const TERMINAL = ["ended", "failed", "busy", "no-answer", "canceled"];
      if (call && p.CallStatus && !TERMINAL.includes(call.status)) {
        const patch: Record<string, unknown> = {};
        if (p.CallStatus === "ringing") {
          patch.status = "ringing";
        } else if (
          ["completed", "failed", "busy", "no-answer", "canceled"].includes(p.CallStatus)
        ) {
          // The agent leg finished without the bridge ever reporting back:
          // nothing connected, so leave answeredAt null.
          patch.status = p.CallStatus === "completed" ? "ended" : p.CallStatus;
          if (!call.endedAt) patch.endedAt = new Date();
          if (call.durationSec == null) patch.durationSec = 0;
        }
        if (Object.keys(patch).length > 0) {
          await db.update(calls).set(patch).where(eq(calls.id, call.id));
        }
      }
      return NextResponse.json({ ok: true });
    }

    if (!callSid) return xml(lamlResponse());

    const to = p.To ?? "";
    const from = p.From ?? "";
    const sipUser = process.env.SIGNALWIRE_SIP_USERNAME ?? "";

    /* ── 5. A softphone registered to the same credential dialled out ───────
       (Zoiper and friends, or the SIP endpoint's call handler pointing here.)
       There's no per-call caller ID to recover, so use the default. */
    const fromIsOurEndpoint =
      from.includes(".sip.signalwire.com") ||
      (sipUser !== "" && from.toLowerCase().includes(sipUser.toLowerCase()));

    if (fromIsOurEndpoint) {
      const dest = to.replace(/^sip:/, "").split("@")[0];
      const cid = process.env.NEXT_PUBLIC_SIGNALWIRE_CALLER_ID ?? "";
      if (!dest) return xml(lamlResponse("<Hangup/>"));

      const existing = await safeFindBySid(callSid);
      if (!existing) {
        await db
          .insert(calls)
          .values({
            signalwireCallSid: callSid,
            direction: "outbound",
            fromNumber: cid || from,
            toNumber: dest,
            status: "initiated",
          })
          .onConflictDoNothing();
      }

      const record = await recordingEnabled();
      const attrs = dialAttrs({
        callerId: cid,
        action: webhookUrl({ leg: "dialend" }),
        record,
        recordCallback: webhookUrl({ leg: "recording" }),
      });
      return xml(
        lamlResponse(`<Dial ${attrs}><Number>${xmlEscape(dest)}</Number></Dial>`),
      );
    }

    /* ── 6. Inbound PSTN call to one of our numbers — ring the browser ─────── */
    const existing = await safeFindBySid(callSid);
    if (!existing) {
      await db
        .insert(calls)
        .values({
          signalwireCallSid: callSid,
          direction: "inbound",
          fromNumber: from,
          toNumber: to,
          status: "initiated",
        })
        .onConflictDoNothing();
    }

    const sipDomain = process.env.SIGNALWIRE_SIP_DOMAIN;
    if (sipUser && sipDomain) {
      const record = await recordingEnabled();
      const attrs = dialAttrs({
        action: webhookUrl({ leg: "dialend" }),
        record,
        recordCallback: webhookUrl({ leg: "recording" }),
      });
      return xml(
        lamlResponse(
          `<Dial ${attrs}><Sip>sip:${xmlEscape(sipUser)}@${xmlEscape(sipDomain)}</Sip></Dial>`,
        ),
      );
    }
    return xml(lamlResponse("<Reject/>"));
  } catch (err) {
    // Never swallow the reason. The old version returned a bare <Response/>
    // here, which told SignalWire "hang up" and left no trace of why.
    console.error("signalwire webhook error", {
      leg,
      rowId,
      callSid,
      params: Object.keys(p),
      err,
    });

    // If this was the bridge leg we still know enough to connect the call.
    if (leg === "bridge") {
      const dest = q.get("dest");
      const cid = q.get("cid") ?? process.env.NEXT_PUBLIC_SIGNALWIRE_CALLER_ID ?? "";
      if (dest) {
        let action: string | undefined;
        try {
          action = webhookUrl({ leg: "dialend", ...(rowId ? { row: rowId } : {}) });
        } catch {
          /* no public URL configured — dial without the completion callback */
        }
        const attrs = dialAttrs({ callerId: cid, action, record: false });
        return xml(
          lamlResponse(`<Dial ${attrs}><Number>${xmlEscape(dest)}</Number></Dial>`),
        );
      }
    }
    return xml(lamlResponse("<Hangup/>"));
  }
}

async function safeFindBySid(sid: string) {
  try {
    return (
      await db.select().from(calls).where(eq(calls.signalwireCallSid, sid)).limit(1)
    )[0];
  } catch (err) {
    console.error("webhook: lookup by CallSid failed", err);
    return undefined;
  }
}

async function findCall(rowId: string | null, callSid: string | undefined) {
  try {
    if (rowId) {
      const byId = (await db.select().from(calls).where(eq(calls.id, rowId)).limit(1))[0];
      if (byId) return byId;
    }
    if (callSid) return await safeFindBySid(callSid);
  } catch (err) {
    console.error("webhook: call lookup failed", { rowId, callSid, err });
  }
  return undefined;
}

export async function GET() {
  return NextResponse.json({ ok: true, info: "SignalWire webhook endpoint" });
}
