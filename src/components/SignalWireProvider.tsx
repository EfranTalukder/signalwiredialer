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

// How long to wait for SignalWire to ring us back after we ask the server to
// start a call. Without this the UI sits on "connecting" forever whenever the
// call dies server-side — which is exactly what used to happen.
const OUTBOUND_INVITE_TIMEOUT_MS = 25_000;
// A cancelled call can still ring us a moment later; silently drop it rather
// than presenting the agent's own outbound leg as an incoming call.
const ABANDONED_LEG_GRACE_MS = 60_000;

type PendingOutbound = {
  token: number;
  to: string;
  from: string;
  fromDigits: string;
  rowId: string | null;
  callSid: string | null;
  leadId: string | null;
};

const digitsOf = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function SignalWireProvider({ children }: { children: React.ReactNode }) {
  const [client, setClient] = useState<UA | null>(null);
  const currentSession = useRef<RTCSession | null>(null);
  const currentLeadId = useRef<string | null>(null);
  const localCallRowId = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Set between "we asked the server to originate" and "SignalWire's INVITE
  // arrived". Only a leg whose From matches the caller ID we asked for is
  // treated as ours — otherwise a real inbound call landing in this window
  // would get auto-answered and mislabelled as the outbound call.
  // ICE servers for the WebRTC leg. Without STUN the peer connection only
  // gathers private host candidates and SignalWire drops the call at answer
  // time with Q.850 cause=88 INCOMPATIBLE_DESTINATION.
  const iceServers = useRef<RTCIceServer[]>([]);
  const pendingOutbound = useRef<PendingOutbound | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptSeq = useRef(0);
  const abandonedLegs = useRef<{ digits: string; until: number }[]>([]);

  const {
    setReady,
    setRegistering,
    setRegistrationError,
    setNumbers,
    setActiveCall,
    updateActiveCall,
  } = useSignalWireStore();

  function clearPendingOutbound() {
    if (pendingTimer.current) {
      clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
    }
    pendingOutbound.current = null;
  }

  /** Give up on a call we asked for but no longer want (agent hung up during
   *  "connecting", or an inbound call took the line first). */
  function abandonPending(reason: string) {
    const pending = pendingOutbound.current;
    if (!pending) return;
    clearPendingOutbound();
    abandonedLegs.current.push({
      digits: pending.fromDigits,
      until: Date.now() + ABANDONED_LEG_GRACE_MS,
    });
    if (pending.callSid || pending.rowId) {
      // Best effort — if this fails the call just rings out on its own.
      fetch("/api/calls/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ callSid: pending.callSid, rowId: pending.rowId, reason }),
      }).catch((e) => console.warn("could not cancel pending call", e));
    }
  }

  /** A power-dialer queue normally advances when the disposition modal is
   *  dismissed. If a call never got far enough to produce a disposition (the
   *  origination was refused, the agent cancelled, the watchdog fired), nothing
   *  else would move the queue on — it would just stall. */
  function advanceQueueAfterFailure() {
    const st = useSignalWireStore.getState();
    if (!st.powerDialer) return;
    const next = st.advancePowerDialer();
    if (!next) return;
    if (st.pickFromPerCall) {
      st.setPendingNextCall(next);
      return;
    }
    setTimeout(() => {
      startCall(next.phone, { leadId: next.id }).catch((e: Error) =>
        console.error("power dialer call failed", e),
      );
    }, 800);
  }

  function answerOptions() {
    return {
      mediaConstraints: { audio: true, video: false },
      pcConfig: { iceServers: iceServers.current },
    };
  }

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

  function wireSessionEvents(
    session: RTCSession,
    direction: "outbound" | "inbound",
    remote: string,
    local: string | null,
  ) {
    currentSession.current = session;

    attachRemoteAudio(session);

    session.on("progress", () => updateActiveCall({ state: "ringing" }));
    session.on("accepted", () => updateActiveCall({ state: "active" }));
    session.on("confirmed", () => updateActiveCall({ state: "active" }));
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
      } else {
        // No row to dispose of, but a power-dialer queue still needs to move on.
        advanceQueueAfterFailure();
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

        if (Array.isArray(creds.iceServers) && creds.iceServers.length > 0) {
          iceServers.current = creds.iceServers;
        } else {
          console.warn("no ICE servers returned; calls will likely fail to connect");
        }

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
          // Every leg arrives as a remote INVITE now: inbound PSTN calls ring
          // the endpoint, and so does the outbound call the server placed for
          // us. They're told apart by the From on the INVITE.
          if (originator !== "remote") return;

          const remoteUser = session.remote_identity?.uri?.user ?? "";
          const remoteDigits = digitsOf(remoteUser);

          const now = Date.now();
          abandonedLegs.current = abandonedLegs.current.filter((a) => a.until > now);
          if (
            remoteDigits !== "" &&
            abandonedLegs.current.some((a) => a.digits === remoteDigits)
          ) {
            // A call the agent cancelled while it was still connecting.
            try {
              session.terminate();
            } catch {}
            return;
          }

          const pending = pendingOutbound.current;
          const isOurLeg =
            !!pending && remoteDigits !== "" && remoteDigits === pending.fromDigits;

          if (currentSession.current) {
            try {
              session.terminate();
            } catch {}
            return;
          }

          if (isOurLeg && pending) {
            clearPendingOutbound();
            currentLeadId.current = pending.leadId;
            localCallRowId.current = pending.rowId;
            wireSessionEvents(session, "outbound", pending.to, pending.from);
            // Our own leg — pick it up so SignalWire can fetch the bridge LaML
            // and dial the destination.
            try {
              session.answer(answerOptions());
            } catch (e) {
              console.error("failed to auto-answer outbound leg", e);
              try {
                session.terminate();
              } catch {}
            }
            return;
          }

          // A genuine inbound call. If an outbound call was still connecting,
          // it can't have the line — let it go rather than leaving it ringing
          // into a browser that's now busy.
          if (pending) abandonPending("inbound_call_took_the_line");

          currentLeadId.current = null;
          localCallRowId.current = null;
          wireSessionEvents(
            session,
            "inbound",
            remoteUser || "unknown",
            useSignalWireStore.getState().selectedFromNumber,
          );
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
      clearPendingOutbound();
      try {
        ua?.stop();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCall: Ctx["startCall"] = async (destination, opts) => {
    if (!client) throw new Error("Phone is not connected yet — wait for the green dot.");
    if (currentSession.current || pendingOutbound.current) {
      throw new Error("Already on a call.");
    }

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
    if (!from) throw new Error("Pick a number to call from first.");

    // Claim the slot and arm the watchdog BEFORE the round-trip: SignalWire can
    // ring back before our own fetch() resolves, and a stalled fetch must not
    // leave the dialer wedged with no timer to recover it.
    const token = ++attemptSeq.current;
    pendingOutbound.current = {
      token,
      to,
      from,
      fromDigits: digitsOf(from),
      rowId: null,
      callSid: null,
      leadId: opts?.leadId ?? null,
    };
    currentLeadId.current = opts?.leadId ?? null;
    localCallRowId.current = null;

    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingTimer.current = setTimeout(() => {
      const p = pendingOutbound.current;
      if (!p || p.token !== token) return; // a later attempt owns the slot now
      abandonPending("no_invite_from_signalwire");
      console.error("outbound call: SignalWire never rang this browser back");
      updateActiveCall({ state: "error" });
      setTimeout(() => setActiveCall(null), 1500);
      useSignalWireStore
        .getState()
        .setCallError(
          "SignalWire accepted the call but never rang this browser back. " +
            "Check the Vercel logs for /api/signalwire/webhook.",
        );
      advanceQueueAfterFailure();
    }, OUTBOUND_INVITE_TIMEOUT_MS);

    setActiveCall({
      id: `pending-${token}`,
      direction: "outbound",
      remote: to,
      localNumber: from,
      startedAt: Date.now(),
      state: "connecting",
      muted: false,
    });

    let data: { rowId?: string; callSid?: string; error?: string } = {};
    try {
      const res = await fetch("/api/calls/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to, from, leadId: opts?.leadId ?? null }),
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error ?? `Could not start the call (HTTP ${res.status})`);
      }
    } catch (err) {
      // Only tear down if this attempt still owns the slot.
      if (pendingOutbound.current?.token === token) {
        clearPendingOutbound();
        currentLeadId.current = null;
        setActiveCall(null);
      }
      // Publish centrally: calls start from six different places and they
      // shouldn't each have to remember to render the reason.
      useSignalWireStore
        .getState()
        .setCallError((err as Error)?.message ?? "Could not start the call");
      advanceQueueAfterFailure();
      throw err;
    }

    // The INVITE may already have arrived and consumed the slot; in that case
    // the live call is wired up and must not be clobbered.
    const p = pendingOutbound.current;
    if (p && p.token === token) {
      p.rowId = data?.rowId ?? null;
      p.callSid = data?.callSid ?? null;
    }
    if (data?.rowId && !localCallRowId.current) localCallRowId.current = data.rowId;
  };

  const ctx: Ctx = {
    client,
    startCall,
    hangup: () => {
      if (pendingOutbound.current && !currentSession.current) {
        // Cancelling while it's still connecting: there's no SIP session to
        // terminate, so tell the server to kill the call it created.
        abandonPending("agent_cancelled");
        setActiveCall(null);
        advanceQueueAfterFailure();
        return;
      }
      currentSession.current?.terminate();
    },
    answer: () => currentSession.current?.answer(answerOptions()),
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
