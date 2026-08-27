"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import { useSignalWire } from "@/components/SignalWireProvider";
import Dialpad from "@/components/Dialpad";
import NumberPicker from "@/components/NumberPicker";
import TodayStats from "@/components/TodayStats";
import CallHistorySuggestions from "@/components/CallHistorySuggestions";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { fmtPhone, toE164 } from "@/lib/utils";

export default function DialerPage() {
  const [dest, setDest] = useState("");
  const { startCall } = useSignalWire();
  const ready = useSignalWireStore((s) => s.ready);
  const active = useSignalWireStore((s) => s.activeCall);
  const err = useSignalWireStore((s) => s.registrationError);
  const setCallError = useSignalWireStore((s) => s.setCallError);

  async function call() {
    if (!dest) return;
    setCallError(null);
    try {
      await startCall(dest);
    } catch {
      // startCall already published the reason to the global toast.
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4 sm:pt-10 pb-8">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Dialer</h1>
      <p className="text-sm text-muted mt-1 hidden sm:block">
        Pick a number to call from, then dial.
      </p>

      {err && (
        <div className="mt-4 card p-3 text-sm text-danger border-danger/30">
          SignalWire registration failed: {err}
        </div>
      )}

      <TodayStats />

      <div className="mt-4 sm:mt-6 max-w-md mx-auto space-y-3">
        <NumberPicker />

        <div className="relative">
          <input
            type="tel"
            inputMode="tel"
            value={dest}
            onChange={(e) => setDest(e.target.value)}
            placeholder="Number to call"
            className="input text-center text-2xl sm:text-xl tracking-wide py-3 sm:py-2"
            autoComplete="off"
          />
          <CallHistorySuggestions
            input={dest}
            onSelect={(num) => setDest(num)}
          />
        </div>
        <div className="text-center text-xs text-muted h-4">
          {dest && toE164(dest) !== dest ? fmtPhone(toE164(dest)) : ""}
        </div>

        <Dialpad
          onPress={(d) => setDest((v) => v + d)}
          onBackspace={() => setDest((v) => v.slice(0, -1))}
        />

        <button
          type="button"
          onClick={call}
          disabled={!ready || !dest || !!active}
          className="w-full btn btn-primary py-4 sm:py-3 text-base disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Phone size={20} /> Call
        </button>
      </div>
    </div>
  );
}
