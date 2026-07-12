// @signalwire/compatibility-api@3.2.0 ships a real compatibility-api.d.ts, but its
// package.json "exports" map has no "types" condition, so TypeScript's "bundler"
// module resolution can't find it. This is a minimal hand-written stand-in covering
// only the surface this app actually uses (RestClient + LaML.VoiceResponse + recordings).
declare module "@signalwire/compatibility-api" {
  export interface CompatibilityAPIRestClientOptions {
    signalwireSpaceUrl?: string;
  }

  export interface RecordingInstance {
    uri: string;
  }

  export interface RecordingContext {
    fetch(): Promise<RecordingInstance>;
  }

  export type DialRecord =
    | "do-not-record"
    | "record-from-answer"
    | "record-from-ringing"
    | "record-from-answer-dual"
    | "record-from-ringing-dual";

  export interface DialAttributes {
    action?: string;
    callerId?: string;
    method?: string;
    record?: DialRecord;
    recordingStatusCallback?: string;
    recordingStatusCallbackMethod?: string;
  }

  export interface SipAttributes {
    method?: string;
    password?: string;
    username?: string;
  }

  export interface NumberAttributes {
    [key: string]: unknown;
  }

  export class Dial {
    number(phoneNumber: string): void;
    number(attributes: NumberAttributes, phoneNumber: string): void;
    sip(sipUrl: string): void;
    sip(attributes: SipAttributes, sipUrl: string): void;
  }

  export interface RejectAttributes {
    reason?: string;
  }

  export class VoiceResponse {
    constructor();
    dial(attributes?: DialAttributes): Dial;
    reject(attributes?: RejectAttributes): void;
    toString(): string;
  }

  export interface CompatibilityApi {
    recordings(sid: string): RecordingContext;
  }

  export function RestClient(
    projectId: string,
    apiToken: string,
    opts?: CompatibilityAPIRestClientOptions,
  ): CompatibilityApi;

  export namespace RestClient {
    const LaML: { VoiceResponse: typeof VoiceResponse };
  }
}
