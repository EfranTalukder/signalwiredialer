import { NextResponse } from "next/server";
import { db } from "@/db";
import { numbers, settings } from "@/db/schema";
import { isAuthed } from "@/lib/auth";
import { agentSipUri, lamlGet, webhookUrl } from "@/lib/signalwire-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Check = { name: string; ok: boolean; detail: string };

/**
 * Read-only preflight. Verifies every dependency an outbound call needs
 * WITHOUT placing one, so a misconfiguration shows up here instead of as a
 * silent dead call.
 */
export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const checks: Check[] = [];
  const required = [
    "DATABASE_URL",
    "SIGNALWIRE_PROJECT_ID",
    "SIGNALWIRE_API_TOKEN",
    "SIGNALWIRE_SPACE_URL",
    "SIGNALWIRE_SIP_USERNAME",
    "SIGNALWIRE_SIP_PASSWORD",
    "SIGNALWIRE_SIP_DOMAIN",
    "NEXT_PUBLIC_APP_URL",
  ];
  const missing = required.filter((k) => !process.env[k]);
  checks.push({
    name: "env",
    ok: missing.length === 0,
    detail: missing.length === 0 ? "all set" : `missing: ${missing.join(", ")}`,
  });

  // Callback URLs must be publicly reachable or SignalWire can't drive the call.
  try {
    checks.push({ name: "callback_url", ok: true, detail: webhookUrl({ leg: "bridge" }) });
  } catch (err) {
    checks.push({
      name: "callback_url",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    checks.push({ name: "agent_sip_uri", ok: true, detail: agentSipUri() });
  } catch (err) {
    checks.push({
      name: "agent_sip_uri",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // Confirms the REST credentials actually authenticate.
  try {
    const res = await lamlGet(".json");
    const text = await res.text();
    let friendly = "";
    try {
      const j = JSON.parse(text);
      friendly = j?.friendly_name ?? j?.status ?? "";
    } catch {
      /* ignore */
    }
    checks.push({
      name: "signalwire_rest",
      ok: res.ok,
      detail: res.ok
        ? `authenticated${friendly ? ` as "${friendly}"` : ""}`
        : `HTTP ${res.status}: ${text.slice(0, 200)}`,
    });
  } catch (err) {
    checks.push({
      name: "signalwire_rest",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // Without STUN the browser only offers private host candidates and
  // SignalWire drops the call at answer time (Q.850 cause=88).
  const turnConfigured = Boolean(
    process.env.SIGNALWIRE_TURN_URL &&
      process.env.SIGNALWIRE_TURN_USERNAME &&
      process.env.SIGNALWIRE_TURN_PASSWORD,
  );
  checks.push({
    name: "ice",
    ok: true,
    detail: `STUN always on; TURN ${turnConfigured ? "configured" : "not configured (only needed behind symmetric NAT)"}`,
  });

  try {
    const rows = await db.select().from(numbers);
    checks.push({
      name: "numbers",
      ok: rows.length > 0,
      detail:
        rows.length > 0
          ? rows.map((r) => r.e164).join(", ")
          : "no caller-ID numbers saved — add one under Settings",
    });
  } catch (err) {
    checks.push({
      name: "numbers",
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    const rows = await db.select().from(settings);
    checks.push({
      name: "settings_table",
      ok: true,
      detail: rows.length ? `recordCalls=${rows[0].recordCalls}` : "empty (defaults to on)",
    });
  } catch (err) {
    checks.push({
      name: "settings_table",
      ok: false,
      detail: `${err instanceof Error ? err.message : String(err)} — run /api/migrate`,
    });
  }

  const ok = checks.every((c) => c.ok);
  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 500 });
}
