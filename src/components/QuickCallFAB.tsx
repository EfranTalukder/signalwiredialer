"use client";

import { useEffect, useRef, useState } from "react";
import { Phone, X } from "lucide-react";
import { useSignalWire } from "./SignalWireProvider";
import { useSignalWireStore } from "@/lib/signalwire-store";
import Dialpad from "./Dialpad";
import NumberPicker from "./NumberPicker";
import CallHistorySuggestions from "./CallHistorySuggestions";
import { fmtPhone, toE164 } from "@/lib/utils";

export default function QuickCallFAB() {
  const [open, setOpen] = useState(false);
  const [dest, setDest] = useState("");
  const ready = useSignalWireStore((s) => s.ready);
  const activeCall = useSignalWireStore((s) => s.activeCall);
  const pending = useSignalWireStore((s) => s.pendingDisposition);
  const { startCall } = useSignalWire();
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeCall || pending) setOpen(false);
  }, [activeCall, pending]);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (!popoverRef.current) return;
      if (!popoverRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  if (activeCall || pending) return null;

  async function call() {
    if (!dest) return;
    try {
      await startCall(dest);
      setOpen(false);
      setDest("");
    } catch (e) {
      // startCall publishes the reason to the global call-error toast.
      console.error("call failed", e);
    }
  }

  return (
    <>
      {open && (
        <div
          ref={popoverRef}
          className="fixed z-40 shadow-card
            bottom-[calc(env(safe-area-inset-bottom)+136px)] left-3 right-3 p-4
            md:bottom-24 md:right-6 md:left-auto md:w-80 md:p-5
            bg-surface border border-border rounded-2xl"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">Quick call</h3>
            <button
              onClick={() => setOpen(false)}
              className="text-muted hover:text-text transition-colors"
            >
              <X size={16} />
            </button>
          </div>
          <div className="space-y-2">
            <NumberPicker />
            <div className="relative">
              <input
                type="tel"
                inputMode="tel"
                value={dest}
                onChange={(e) => setDest(e.target.value)}
                placeholder="Number"
                className="input text-center text-lg tracking-wide"
                autoFocus
                autoComplete="off"
              />
              <CallHistorySuggestions
                input={dest}
                onSelect={(num) => setDest(num)}
              />
            </div>
            <div className="text-center text-[11px] text-muted h-3">
              {dest && toE164(dest) !== dest ? fmtPhone(toE164(dest)) : ""}
            </div>
            <Dialpad
              onPress={(d) => setDest((v) => v + d)}
              onBackspace={() => setDest((v) => v.slice(0, -1))}
            />
            <button
              type="button"
              onClick={call}
              disabled={!ready || !dest}
              className="w-full btn btn-primary py-2.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Phone size={16} /> Call
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed z-40 w-14 h-14 rounded-full bg-accent hover:bg-accentMuted active:scale-95 text-white grid place-items-center shadow-card transition-all
          bottom-[calc(env(safe-area-inset-bottom)+72px)] right-4
          md:bottom-6 md:right-6"
        title="Quick call"
      >
        <Phone size={20} />
      </button>
    </>
  );
}
