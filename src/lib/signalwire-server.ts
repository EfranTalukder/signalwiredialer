import { RestClient } from "@signalwire/compatibility-api";

type SignalWireClient = ReturnType<typeof RestClient>;

let _client: SignalWireClient | null = null;

export function signalwire(): SignalWireClient {
  if (_client) return _client;
  const projectId = process.env.SIGNALWIRE_PROJECT_ID;
  const apiToken = process.env.SIGNALWIRE_API_TOKEN;
  const spaceUrl = process.env.SIGNALWIRE_SPACE_URL;
  if (!projectId || !apiToken || !spaceUrl) {
    throw new Error(
      "SIGNALWIRE_PROJECT_ID, SIGNALWIRE_API_TOKEN, or SIGNALWIRE_SPACE_URL not set",
    );
  }
  _client = RestClient(projectId, apiToken, { signalwireSpaceUrl: spaceUrl });
  return _client;
}

// Twilio-compatible LaML webhook body — SignalWire posts application/x-www-form-urlencoded.
export type SignalWireVoiceWebhookBody = {
  CallSid?: string;
  ParentCallSid?: string;
  From?: string;
  To?: string;
  Direction?: "inbound" | "outbound-api" | "outbound-dial";
  CallStatus?: string;
  Digits?: string;
  RecordingSid?: string;
  RecordingUrl?: string;
  RecordingDuration?: string;
  RecordingStatus?: string;
  DialCallStatus?: string;
  DialCallDuration?: string;
  [key: string]: string | undefined;
};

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
