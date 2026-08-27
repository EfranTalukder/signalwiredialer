// Minimal SignalWire server helpers. We deliberately avoid the
// @signalwire/compatibility-api SDK: it's a 47MB twilio fork whose dynamic
// requires break under Vercel's serverless file tracing (module crashes at
// cold start). Everything the app needs is a few lines of LaML XML and a
// couple of Basic-auth REST calls.

export function spaceHost(): string {
  const spaceUrl = process.env.SIGNALWIRE_SPACE_URL;
  if (!spaceUrl) throw new Error("SIGNALWIRE_SPACE_URL not set");
  return spaceUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

export function basicAuthHeader(): string {
  const projectId = process.env.SIGNALWIRE_PROJECT_ID;
  const apiToken = process.env.SIGNALWIRE_API_TOKEN;
  if (!projectId || !apiToken) {
    throw new Error("SIGNALWIRE_PROJECT_ID or SIGNALWIRE_API_TOKEN not set");
  }
  return "Basic " + Buffer.from(`${projectId}:${apiToken}`).toString("base64");
}

function lamlBase(): string {
  const projectId = process.env.SIGNALWIRE_PROJECT_ID;
  return `https://${spaceHost()}/api/laml/2010-04-01/Accounts/${projectId}`;
}

// GET against the Compatibility (LaML) REST API, e.g. lamlGet("/Recordings/RE123.json")
export async function lamlGet(path: string): Promise<Response> {
  return fetch(`${lamlBase()}${path}`, {
    headers: { Authorization: basicAuthHeader() },
    cache: "no-store",
  });
}

// POST a form-encoded body to the Compatibility REST API.
export async function lamlPost(
  path: string,
  form: Record<string, string>,
): Promise<Response> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(form)) {
    if (v !== undefined && v !== null && v !== "") body.set(k, v);
  }
  return fetch(`${lamlBase()}${path}`, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });
}

// The SIP address of the agent's browser softphone (the registered credential).
export function agentSipUri(): string {
  const user = process.env.SIGNALWIRE_SIP_USERNAME;
  const domain = process.env.SIGNALWIRE_SIP_DOMAIN;
  if (!user || !domain) {
    throw new Error("SIGNALWIRE_SIP_USERNAME or SIGNALWIRE_SIP_DOMAIN not set");
  }
  return `sip:${user}@${domain}`;
}

// Public base URL of this app, normalised without a trailing slash.
// SignalWire needs absolute URLs for every callback, so a missing/localhost
// value here is a hard error for anything server-originated.
export function appBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL;
  if (!raw) throw new Error("NEXT_PUBLIC_APP_URL not set");
  const url = raw.replace(/\/+$/, "");
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(url)) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL points at localhost — SignalWire cannot reach it. " +
        "Use your public URL (or an ngrok tunnel during local development).",
    );
  }
  return url;
}

export function webhookUrl(params: Record<string, string> = {}): string {
  const u = new URL(`${appBaseUrl()}/api/signalwire/webhook`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function lamlResponse(inner = ""): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;
}

// E.164 sanity check used before anything is handed to SignalWire.
export function isE164(n: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(n);
}
