"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Pause,
  Play,
  Grid3X3,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useSignalWire } from "./SignalWireProvider";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { cn, fmtDuration, fmtPhone } from "@/lib/utils";

/* ── DTMF tone generator using Web Audio API ─── */
const DTMF_FREQS: Record<string, [number, number]> = {
  "1": [697, 1209], "2": [697, 1336], "3": [697, 1477],
  "4": [770, 1209], "5": [770, 1336], "6": [770, 1477],
  "7": [852, 1209], "8": [852, 1336], "9": [852, 1477],
  "*": [941, 1209], "0": [941, 1336], "#": [941, 1477],
};

let audioCtx: AudioContext | null = null;

function playDTMFTone(digit: string) {
  const freqs = DTMF_FREQS[digit];
  if (!freqs) return;
  if (!audioCtx) audioCtx = new AudioContext();
  const [f1, f2] = freqs;
  const duration = 0.15;
  const now = audioCtx.currentTime;

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.15, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  gain.connect(audioCtx.destination);

  const osc1 = audioCtx.createOscillator();
  osc1.frequency.value = f1;
  osc1.type = "sine";
  osc1.connect(gain);
  osc1.start(now);
  osc1.stop(now + duration);

  const osc2 = audioCtx.createOscillator();
  osc2.frequency.value = f2;
  osc2.type = "sine";
  osc2.connect(gain);
  osc2.start(now);
  osc2.stop(now + duration);
}

const DTMF_KEYS = [
  ["1", ""], ["2", "ABC"], ["3", "DEF"],
  ["4", "GHI"], ["5", "JKL"], ["6", "MNO"],
  ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"],
  ["*", ""], ["0", "+"], ["#", ""],
];

export default function CallOverlay() {
  const call = useSignalWireStore((s) => s.activeCall);
  const speakerOn = useSignalWireStore((s) => s.speakerOn);
  const setSpeakerOn = useSignalWireStore((s) => s.setSpeakerOn);
  const { hangup, toggleMute, toggleHold, answer, sendDTMF, audioRef } = useSignalWire();
  const [now, setNow] = useState(Date.now());
  const [showKeypad, setShowKeypad] = useState(false);
  const [dtmfDigits, setDtmfDigits] = useState("");
  const [lastPressed, setLastPressed] = useState<string | null>(null);

  useEffect(() => {
    if (!call) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [call]);

  // Reset keypad state when call ends
  useEffect(() => {
    if (!call) {
      setShowKeypad(false);
      setDtmfDigits("");
    }
  }, [call]);

  const handleDTMF = useCallback((digit: string) => {
    sendDTMF(digit);
    playDTMFTone(digit);
    setDtmfDigits((prev) => prev + digit);
    setLastPressed(digit);
    setTimeout(() => setLastPressed(null), 200);
  }, [sendDTMF]);

  const toggleSpeaker = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = !speakerOn;
    setSpeakerOn(next);
    audio.volume = next ? 1.0 : 0.6;
  }, [speakerOn, setSpeakerOn, audioRef]);

  if (!call) return null;

  const elapsed =
    call.state === "active" ? Math.floor((now - call.startedAt) / 1000) : 0;
  const isActive = call.state === "active" || call.state === "held";

  return (
    <>
      <div
        className={cn(
          "fixed z-50 shadow-card border border-border/50",
          "bottom-[calc(env(safe-area-inset-bottom)+68px)] left-3 right-3 p-4",
          "md:bottom-6 md:right-6 md:left-auto md:p-5",
          showKeypad ? "md:w-96" : "md:w-80",
          "bg-surface/95 backdrop-blur-xl rounded-2xl",
        )}
        style={{ boxShadow: "0 8px 32px -8px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.05) inset" }}
      >
        {/* ── Call Info ─── */}
        <div className="flex items-start justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-muted font-medium">
              {call.direction === "outbound" ? "Calling" : "Incoming"}
              {call.localNumber && (
                <span className="ml-2 text-muted/60">via {fmtPhone(call.localNumber)}</span>
              )}
            </div>
            <div className="mt-1 text-lg font-semibold tracking-tight">{fmtPhone(call.remote)}</div>
            <div className="mt-0.5 text-xs text-muted tabular-nums">
              {call.state === "connecting" && "Connecting\u2026"}
              {call.state === "ringing" &&
                (call.direction === "outbound" ? "Ringing\u2026" : "Incoming call")}
              {call.state === "active" && fmtDuration(elapsed)}
              {call.state === "held" && "On hold"}
              {call.state === "ended" && "Ended"}
              {call.state === "error" && (
                <span className="text-danger">Call failed</span>
              )}
            </div>
          </div>
          {/* DTMF digits display */}
          {dtmfDigits && isActive && (
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-muted">DTMF</div>
              <div className="text-sm font-mono font-medium tracking-wider text-accent mt-0.5">
                {dtmfDigits}
              </div>
            </div>
          )}
        </div>

        {/* ── In-Call DTMF Keypad ─── */}
        {showKeypad && isActive && (
          <div className="mt-3 pt-3 border-t border-border/50">
            <div className="grid grid-cols-3 gap-1.5">
              {DTMF_KEYS.map(([d, sub]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDTMF(d)}
                  className={cn(
                    "h-12 rounded-xl flex flex-col items-center justify-center",
                    "bg-elevated/80 hover:bg-elevated active:bg-border/80",
                    "select-none touch-manipulation",
                    "transition-all duration-150",
                    lastPressed === d && "scale-90 bg-accent/20",
                  )}
                >
                  <span className="text-lg font-medium leading-none">{d}</span>
                  {sub && (
                    <span className="text-[8px] tracking-widest text-muted mt-0.5">{sub}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── Controls ─── */}
        <div className="mt-4 flex gap-2 justify-center flex-wrap">
          {/* Answer (inbound ringing) */}
          {call.direction === "inbound" && call.state === "ringing" && (
            <button
              onClick={answer}
              className="w-12 h-12 rounded-full bg-success hover:brightness-110 active:scale-95 grid place-items-center text-white transition-all"
              title="Answer"
            >
              <Phone size={18} />
            </button>
          )}

          {/* Mute / Hold / Keypad / Speaker — active call only */}
          {isActive && (
            <>
              <button
                onClick={toggleMute}
                className={cn(
                  "w-12 h-12 rounded-full grid place-items-center transition-all active:scale-95",
                  call.muted
                    ? "bg-warning/20 text-warning ring-1 ring-warning/30"
                    : "bg-elevated hover:bg-border text-text",
                )}
                title={call.muted ? "Unmute" : "Mute"}
              >
                {call.muted ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
              <button
                onClick={toggleHold}
                className={cn(
                  "w-12 h-12 rounded-full grid place-items-center transition-all active:scale-95",
                  call.state === "held"
                    ? "bg-warning/20 text-warning ring-1 ring-warning/30"
                    : "bg-elevated hover:bg-border text-text",
                )}
                title={call.state === "held" ? "Resume" : "Hold"}
              >
                {call.state === "held" ? <Play size={18} /> : <Pause size={18} />}
              </button>
              {/* DTMF Keypad toggle */}
              <button
                onClick={() => setShowKeypad((v) => !v)}
                className={cn(
                  "w-12 h-12 rounded-full grid place-items-center transition-all active:scale-95",
                  showKeypad
                    ? "bg-accent/20 text-accent ring-1 ring-accent/30"
                    : "bg-elevated hover:bg-border text-text",
                )}
                title={showKeypad ? "Hide keypad" : "Keypad (DTMF)"}
              >
                {showKeypad ? <X size={18} /> : <Grid3X3 size={18} />}
              </button>
              {/* Speaker toggle (shown always, most useful on mobile) */}
              <button
                onClick={toggleSpeaker}
                className={cn(
                  "w-12 h-12 rounded-full grid place-items-center transition-all active:scale-95",
                  speakerOn
                    ? "bg-accent/20 text-accent ring-1 ring-accent/30"
                    : "bg-elevated hover:bg-border text-text",
                )}
                title={speakerOn ? "Speaker off" : "Speaker on"}
              >
                {speakerOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
            </>
          )}

          {/* Hang up */}
          <button
            onClick={hangup}
            className="w-12 h-12 rounded-full bg-danger hover:brightness-110 active:scale-95 grid place-items-center text-white transition-all"
            title="Hang up"
          >
            <PhoneOff size={18} />
          </button>
        </div>
      </div>
    </>
  );
}
