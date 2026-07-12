import { NextResponse, type NextRequest } from "next/server";
import { RestClient } from "@signalwire/compatibility-api";
import { db } from "@/db";
import { calls, recordings, settings } from "@/db/schema";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";

const { VoiceResponse } = RestClient.LaML;

// Must match the delimiter used in SignalWireProvider.tsx when it dials
// "sip:{destination}~{callerId}@domain" — this webhook splits on it to
// recover the caller ID the agent picked, since a raw SIP INVITE has no
// other place to carry it through to the LaML <Dial>.
const DIAL_DELIM = "~";

function xml(body: string) {
  return new NextResponse(body, {
    status: 200,
    headers: { "content-type": "text/xml" },
  });
}

async function parseBody(req: NextRequest): Promise<Record<string, string>> {
  const form = await req.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) out[k] = String(v);
  return out;
}

export async function POST(req: NextRequest) {
  const p = await parseBody(req);
  const callSid = p.CallSid;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const webhookUrl = appUrl ? `${appUrl}/api/signalwire/webhook` : undefined;

  try {
    // 1. Recording status callback (fires once the recording of a <Dial> is ready).
    if (p.RecordingSid) {
      const parentSid = callSid;
      const call = parentSid
        ? (
            await db
              .select()
              .from(calls)
              .where(eq(calls.signalwireCallSid, parentSid))
              .limit(1)
          )[0]
        : undefined;
      if (call) {
        const durationSec = p.RecordingDuration ? parseInt(p.RecordingDuration, 10) : null;
        await db.insert(recordings).values({
          callId: call.id,
          signalwireRecordingSid: p.RecordingSid,
          url: p.RecordingUrl ?? null,
          durationSec,
          format: "mp3",
        });
      }
      return xml(new VoiceResponse().toString());
    }

    // 2. The <Dial> "action" callback (fires once the dialed leg ends).
    if (p.DialCallStatus && callSid) {
      const ended = new Date();
      const row = (
        await db.select().from(calls).where(eq(calls.signalwireCallSid, callSid)).limit(1)
      )[0];
      const wasAnswered = p.DialCallStatus === "completed" || p.DialCallStatus === "answered";
      const duration = p.DialCallDuration ? parseInt(p.DialCallDuration, 10) : 0;
      await db
        .update(calls)
        .set({
          status: "ended",
          endedAt: ended,
          durationSec: duration,
          answeredAt:
            wasAnswered && !row?.answeredAt
              ? new Date(ended.getTime() - duration * 1000)
              : row?.answeredAt,
        })
        .where(eq(calls.signalwireCallSid, callSid));
      return xml(new VoiceResponse().toString());
    }

    if (!callSid) return xml(new VoiceResponse().toString());

    const to = p.To ?? "";
    const from = p.From ?? "";
    const sipUser = process.env.SIGNALWIRE_SIP_USERNAME ?? "";
    // A call is agent-outbound if the To carries our "~" tunnel, or if the From
    // is our own SIP endpoint (covers plain dials from Zoiper/other softphones
    // registered to the same credential, which don't know about the tunnel).
    const fromIsOurEndpoint =
      from.includes(".sip.signalwire.com") ||
      (sipUser !== "" && from.toLowerCase().includes(sipUser.toLowerCase()));
    const isAgentOutbound = to.includes(DIAL_DELIM) || fromIsOurEndpoint;

    const existing = (
      await db.select().from(calls).where(eq(calls.signalwireCallSid, callSid)).limit(1)
    )[0];

    // 3. Agent (browser SIP endpoint) dialing out — recover destination + caller ID
    //    from the tunneled "To", then bridge to PSTN with a dynamic caller ID.
    if (isAgentOutbound) {
      const [rawDestination, tunneledCallerId] = to.split(DIAL_DELIM);
      // Plain dials (no tunnel) fall back to the endpoint's default caller ID.
      const destination = rawDestination.replace(/^sip:/, "").split("@")[0];
      const callerId =
        tunneledCallerId?.split("@")[0] ??
        process.env.NEXT_PUBLIC_SIGNALWIRE_CALLER_ID ??
        "";

      if (!existing) {
        await db.insert(calls).values({
          signalwireCallSid: callSid,
          direction: "outbound",
          fromNumber: callerId || from,
          toNumber: destination,
          status: "initiated",
        });
      }

      const settingsRows = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
      const recordCalls = settingsRows.length === 0 ? true : settingsRows[0].recordCalls;

      const response = new VoiceResponse();
      const dial = response.dial({
        callerId: callerId || undefined,
        action: webhookUrl,
        method: "POST",
        ...(recordCalls && webhookUrl
          ? {
              record: "record-from-answer-dual" as const,
              recordingStatusCallback: webhookUrl,
              recordingStatusCallbackMethod: "POST",
            }
          : {}),
      });
      dial.number(destination);

      return xml(response.toString());
    }

    // 4. Inbound PSTN call to one of our numbers — ring the browser SIP endpoint.
    if (!existing) {
      await db.insert(calls).values({
        signalwireCallSid: callSid,
        direction: "inbound",
        fromNumber: from,
        toNumber: to,
        status: "initiated",
      });
    }

    const sipUsername = process.env.SIGNALWIRE_SIP_USERNAME;
    const sipDomain = process.env.SIGNALWIRE_SIP_DOMAIN;
    const response = new VoiceResponse();
    if (sipUsername && sipDomain) {
      const dial = response.dial({ action: webhookUrl, method: "POST" });
      dial.sip(`sip:${sipUsername}@${sipDomain}`);
    } else {
      response.reject();
    }
    return xml(response.toString());
  } catch (err) {
    console.error("signalwire webhook error", err);
    return xml(new VoiceResponse().toString());
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, info: "SignalWire webhook endpoint" });
}
