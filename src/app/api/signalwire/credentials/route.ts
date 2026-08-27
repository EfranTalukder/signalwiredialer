import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ICE servers for the browser's WebRTC leg.
 *
 * Without these the peer connection only ever gathers host candidates — the
 * machine's private LAN address — and SignalWire, which sits on a public IP,
 * answers the 200 OK with an immediate
 *   BYE ... Reason: Q.850;cause=88;text="INCOMPATIBLE_DESTINATION"
 * because nothing in the SDP is routable from its side. STUN is what produces
 * the srflx candidate that makes the browser reachable.
 *
 * TURN is only needed behind a symmetric NAT, where STUN's srflx candidate
 * isn't usable either. Set the three TURN_* vars if calls still drop at answer
 * time on a restrictive network.
 */
function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    {
      urls: [
        "stun:stun.signalwire.com:3478",
        "stun:stun.l.google.com:19302",
      ],
    },
  ];

  const turnUrl = process.env.SIGNALWIRE_TURN_URL;
  const turnUser = process.env.SIGNALWIRE_TURN_USERNAME;
  const turnPass = process.env.SIGNALWIRE_TURN_PASSWORD;
  if (turnUrl && turnUser && turnPass) {
    servers.push({ urls: turnUrl, username: turnUser, credential: turnPass });
  }

  return servers;
}

export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const username = process.env.SIGNALWIRE_SIP_USERNAME;
  const password = process.env.SIGNALWIRE_SIP_PASSWORD;
  const domain = process.env.SIGNALWIRE_SIP_DOMAIN;
  if (!username || !password || !domain) {
    return NextResponse.json({ error: "signalwire_creds_not_configured" }, { status: 500 });
  }
  return NextResponse.json({
    username,
    password,
    domain,
    wsServer: `wss://${domain}`,
    iceServers: iceServers(),
  });
}
