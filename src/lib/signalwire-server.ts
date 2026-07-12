// Minimal SignalWire server helpers. We deliberately avoid the
// @signalwire/compatibility-api SDK: it's a 47MB twilio fork whose dynamic
// requires break under Vercel's serverless file tracing (module crashes at
// cold start). Everything the app needs is a few lines of LaML XML and one
// Basic-auth REST GET.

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

// GET against the Compatibility (LaML) REST API, e.g. laml("/Recordings/RE123.json")
export async function lamlGet(path: string): Promise<Response> {
  const projectId = process.env.SIGNALWIRE_PROJECT_ID;
  const url = `https://${spaceHost()}/api/laml/2010-04-01/Accounts/${projectId}${path}`;
  return fetch(url, { headers: { Authorization: basicAuthHeader() } });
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
