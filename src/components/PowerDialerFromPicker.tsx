"use client";

import { useEffect, useState } from "react";
import { Phone, X } from "lucide-react";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { useSignalWire } from "./SignalWireProvider";
import { cn, fmtPhone } from "@/lib/utils";

export default function PowerDialerFromPicker() {
  const pending = useSignalWireStore((s) => s.pendingNextCall);
  const setPending = useSignalWireStore((s) => s.setPendingNextCall);
  const cancelPower = useSignalWireStore((s) => s.cancelPowerDialer);
  const numbers = useSignalWireStore((s) => s.numbers);
  const selectedFromNumber = useSignalWireStore((s) => s.selectedFromNumber);
  const setSelectedFromNumber = useSignalWireStore((s) => s.setSelectedFromNumber);
  const powerDialer = useSignalWireStore((s) => s.powerDialer);
  const { startCall } = useSignalWire();

  const [choice, setChoice] = useState<string | null>(null);
  const [calling, setCalling] = useState(false);

  useEffect(() => {
    if (!pending) {
      setChoice(null);
      return;
    }
    setChoice(selectedFromNumber ?? numbers[0]?.e164 ?? null);
  }, [pending, selectedFromNumber, numbers]);

  if (!pending) return null;

  const remaining = powerDialer
    ? powerDialer.leads.length - powerDialer.currentIndex
    : 0;

  async function callNow() {
    if (!pending || !choice) return;
    setCalling(true);
    setSelectedFromNumber(choice);
    const target = pending;
    setPending(null);
    try {
      await startCall(target.phone, { leadId: target.id, fromNumber: choice });
    } catch (e) {
      // startCall publishes the reason to the global call-error toast.
      console.error("call failed", e);
    } finally {
      setCalling(false);
    }
  }

  function stopQueue() {
    setPending(null);
    cancelPower();
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm grid place-items-center p-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-card animate-slide-up">
        <div className="flex items-start justify-between mb-1">
          <div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-muted font-medium">Next call</div>
            <h3 className="text-lg font-semibold mt-0.5 tracking-tight">
              {pending.name ?? fmtPhone(pending.phone)}
            </h3>
            {pending.name && (
              <div className="text-xs text-muted mt-0.5">{fmtPhone(pending.phone)}</div>
            )}
          </div>
          <button
            onClick={stopQueue}
            className="text-muted hover:text-danger transition-colors p-1"
            title="End power dialer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-muted mt-3">Pick the &ldquo;From&rdquo; number to call with.</p>

        {numbers.length === 0 ? (
          <div className="mt-3 text-sm text-warning">
            No numbers configured. Add one in Settings.
          </div>
        ) : (
          <ul className="mt-3 space-y-1.5 max-h-64 overflow-auto">
            {numbers.map((n) => {
              const active = choice === n.e164;
              return (
                <li key={n.id}>
                  <button
                    onClick={() => setChoice(n.e164)}
                    className={cn(
                      "w-full px-3 py-2.5 rounded-xl border text-left text-sm transition-all duration-200 ease-premium flex items-center justify-between active:scale-[0.98]",
                      active
                        ? "bg-accent/15 border-accent text-text"
                        : "bg-elevated border-border hover:border-muted",
                    )}
                  >
                    <span className="flex flex-col">
                      <span>{fmtPhone(n.e164)}</span>
                      {n.label && (
                        <span className="text-xs text-muted mt-0.5">{n.label}</span>
                      )}
                    </span>
                    {active && (
                      <span className="w-2 h-2 rounded-full bg-accent" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-5 flex items-center justify-between gap-2">
          <button onClick={stopQueue} className="btn btn-ghost text-sm">
            End queue
          </button>
          <button
            onClick={callNow}
            disabled={!choice || calling}
            className="btn btn-primary text-sm disabled:opacity-60"
          >
            <Phone size={14} /> {calling ? "Calling\u2026" : "Call now"}
          </button>
        </div>

        {powerDialer && (
          <div className="mt-3 text-xs text-muted text-center">
            Power dialer &middot; {powerDialer.currentIndex + 1} of {powerDialer.leads.length}
            {remaining > 1 && (
              <span className="ml-1">&middot; {remaining - 1} more after this</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
