"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { UA, WebSocketInterface } from "jssip";
import type { RTCSession } from "jssip/lib/RTCSession";
import type { RTCSessionEvent } from "jssip/lib/UA";
import { pickRotatedNumber, useSignalWireStore } from "@/lib/signalwire-store";
import { toE164 } from "@/lib/utils";

type Ctx = {
  client: UA | null;
  startCall: (
    destination: string,
    opts?: { fromNumber?: string; leadId?: string | null },
  ) => Promise<void>;
  hangup: () => void;
  toggleMute: () => void;
  toggleHold: () => void;
  sendDTMF: (digit: string) => void;
  answer: () => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
};

const SignalWireContext = createContext<Ctx | null>(null);

export function useSignalWire() {
  const ctx = useContext(SignalWireContext);
  if (!ctx) throw new Error("SignalWireProvider missing");
  return ctx;
}

// The desired caller ID can't be set on a plain SIP INVITE, so we tunnel it
// through the dialed SIP user-part as "{destination}~{callerId}" — the LaML
// webhook splits on "~" and puts callerId on <Dial callerId=...>.
const DIAL_DELIM = "~";

export function SignalWireProvider({ children }: { children: React.ReactNode }) {
  const [client, setClient] = useState<UA | null>(null);
  const currentSession = useRef<RTCSession | null>(null);
  const currentLeadId = useRef<string | null>(null);
  const localCallRowId = useRef<string | null>(null);
  const domainRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const {
    setReady,
    setRegistering,
    setRegistrationError,
    setNumbers,
    setActiveCall,
    updateActiveCall,
    selectedFromNumber,
  } = useSignalWireStore();

  function attachRemoteAudio(session: RTCSession) {
    session.on("peerconnection", ({ peerconnection }) => {
      peerconnection.addEventListener("track", (ev) => {
        if (audioRef.current && ev.streams[0]) {
          audioRef.current.srcObject = ev.streams[0];
          audioRef.current.play().catch((e) => console.warn("audio play failed", e));
        }
      });
    });
  }

  function findLocalCallRow(fromNumber: string, toNumber: string) {
    let attempts = 0;
    const interval = setInterval(async () => {
      attempts++;
      try {
        const r = await fetch(
          `/api/calls?fromNumber=${encodeURIComponent(fromNumber)}&toNumber=${encodeURIComponent(toNumber)}&recent=1`,
        );
        if (r.ok) {
          const row = await r.json();
          if (row?.id) {
            localCallRowId.current = row.id;
            clearInterval(interval);
          }
        }
      } catch {}
      if (attempts >= 10) clearInterval(interval);
    }, 500);
  }

  function wireSessionEvents(session: RTCSession, direction: "outbound" | "inbound", remote: string, local: string | null) {
    currentSession.current = session;

    attachRemoteAudio(session);

    session.on("progress", () => {
      updateActiveCall({ state: "ringing" });
    });

    session.on("accepted", () => {
      updateActiveCall({ state: "active" });
    });

    session.on("confirmed", () => {
      updateActiveCall({ state: "active" });
    });

    session.on("hold", () => updateActiveCall({ state: "held" }));
    session.on("unhold", () => updateActiveCall({ state: "active" }));

    const onEnd = () => {
      updateActiveCall({ state: "ended" });
      if (audioRef.current) audioRef.current.srcObject = null;
      const rowId = localCallRowId.current;
      const leadForDisp = currentLeadId.current;
      setTimeout(() => setActiveCall(null), 800);
      if (rowId) {
        useSignalWireStore.getState().setPendingDisposition({
          callRowId: rowId,
          remote,
          leadId: leadForDisp,
          endedAt: Date.now(),
        });
      }
      useSignalWireStore.getState().setSpeakerOn(false);
      currentSession.current = null;
      currentLeadId.current = null;
      localCallRowId.current = null;
    };
    session.on("ended", onEnd);
    session.on("failed", onEnd);

    setActiveCall({
      id: session.id,
      direction,
      remote,
      localNumber: local,
      startedAt: Date.now(),
      state: direction === "outbound" ? "connecting" : "ringing",
      muted: false,
    });
  }

  useEffect(() => {
    let canceled = false;
    let ua: UA | null = null;

    async function bootstrap() {
      setRegistering(true);
      setRegistrationError(null);
      try {
        const [credsRes, numsRes] = await Promise.all([
          fetch("/api/signalwire/credentials"),
          fetch("/api/numbers"),
        ]);
        if (!credsRes.ok) throw new Error("creds_fetch_failed");
        const creds = await credsRes.json();
        const nums = numsRes.ok ? await numsRes.json() : [];
        if (canceled) return;
        setNumbers(nums.map((n: { id: number; e164: string; label: string | null }) => n));

        domainRef.current = creds.domain;
        const socket = new WebSocketInterface(creds.wsServer);
        ua = new UA({
          sockets: [socket],
          uri: `sip:${creds.username}@${creds.domain}`,
          password: creds.password,
          registrar_server: creds.domain,
          register: true,
          session_timers: false,
        });

        ua.on("registered", () => {
          if (canceled) return;
          setReady(true);
          setRegistering(false);
        });

        ua.on("registrationFailed", (e) => {
          console.error("signalwire.registrationFailed", e);
          if (canceled) return;
          setRegistrationError(e.cause ?? "registration_failed");
          setRegistering(false);
        });

        ua.on("disconnected", () => {
          if (canceled) return;
          setReady(false);
        });

        ua.on("newRTCSession", (event: RTCSessionEvent) => {
          const { session, originator } = event;
          if (originator !== "remote") return;
          if (currentSession.current) {
            // Already on a call — reject the new one.
            session.terminate();
            return;
          }
          currentLeadId.current = null;
          localCallRowId.current = null;
          const remote = session.remote_identity?.uri?.user ?? "unknown";
          wireSessionEvents(session, "inbound", remote, selectedFromNumber);
        });

        ua.start();
        setClient(ua);
      } catch (e) {
        if (canceled) return;
        setRegistrationError(String((e as Error)?.message ?? e));
        setRegistering(false);
      }
    }

    bootstrap();
    return () => {
      canceled = true;
      try {
        ua?.stop();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCall: Ctx["startCall"] = async (destination, opts) => {
    if (!client) throw new Error("client_not_ready");
    const to = toE164(destination);
    const state = useSignalWireStore.getState();
    let from = opts?.fromNumber ?? state.selectedFromNumber ?? undefined;
    if (state.autoRotation.enabled && !opts?.fromNumber && state.numbers.length > 0) {
      const rotated = pickRotatedNumber(state.numbers, state.autoRotation.mode);
      if (rotated) {
        from = rotated;
        state.setSelectedFromNumber(rotated);
      }
    }
    if (!from) throw new Error("no_from_number_selected");
    currentLeadId.current = opts?.leadId ?? null;
    localCallRowId.current = null;

    // The SignalWire webhook (LaML) is the source of truth for the call row —
    // it inserts one as soon as the dial reaches it. We poll for that row below.
    const target = `sip:${to}${DIAL_DELIM}${from}@${domainRef.current}`;
    const session = client.call(target, {
      mediaConstraints: { audio: true, video: false },
    });
    wireSessionEvents(session, "outbound", to, from);
    findLocalCallRow(from, to);
  };

  const ctx: Ctx = {
    client,
    startCall,
    hangup: () => currentSession.current?.terminate(),
    answer: () => currentSession.current?.answer({ mediaConstraints: { audio: true } }),
    toggleMute: () => {
      const s = currentSession.current;
      if (!s) return;
      const active = useSignalWireStore.getState().activeCall;
      if (active?.muted) {
        s.unmute({ audio: true });
        updateActiveCall({ muted: false });
      } else {
        s.mute({ audio: true });
        updateActiveCall({ muted: true });
      }
    },
    toggleHold: () => {
      const s = currentSession.current;
      if (!s) return;
      const active = useSignalWireStore.getState().activeCall;
      if (active?.state === "held") {
        s.unhold();
      } else {
        s.hold();
      }
    },
    sendDTMF: (digit) => currentSession.current?.sendDTMF(digit),
    audioRef,
  };

  return (
    <SignalWireContext.Provider value={ctx}>
      {/* Hidden audio element for remote call audio */}
      <audio ref={audioRef} autoPlay playsInline style={{ display: "none" }} />
      {children}
    </SignalWireContext.Provider>
  );
}
