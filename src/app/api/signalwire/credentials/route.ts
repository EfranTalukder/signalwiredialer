import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";

export const runtime = "nodejs";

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
  });
}
