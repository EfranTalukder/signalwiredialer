"use client";

import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useSignalWireStore } from "@/lib/signalwire-store";

/**
 * Global surface for outbound-call failures.
 *
 * Calls can be started from the dialer, the leads grid, a lead's detail page,
 * the callbacks list and the quick-call button — but the failure used to be
 * rendered only on /dialer, so anywhere else a refused call just looked like
 * nothing happened. This lives in the app layout so the reason always shows up.
 */
export default function CallErrorToast() {
  const callError = useSignalWireStore((s) => s.callError);
  const setCallError = useSignalWireStore((s) => s.setCallError);

  useEffect(() => {
    if (!callError) return;
    const t = setTimeout(() => setCallError(null), 12_000);
    return () => clearTimeout(t);
  }, [callError, setCallError]);

  if (!callError) return null;

  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-24 md:bottom-6 z-[70] flex justify-center px-4 pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-md bg-surface border border-danger/40 rounded-2xl p-4 shadow-card flex items-start gap-3 animate-slide-up">
        <AlertTriangle size={18} className="text-danger shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="text-[10px] uppercase tracking-[0.15em] text-danger font-medium">
            Call failed
          </div>
          <p className="text-sm mt-1 break-words">{callError}</p>
        </div>
        <button
          type="button"
          onClick={() => setCallError(null)}
          className="text-muted hover:text-text transition-colors p-1 shrink-0"
          title="Dismiss"
          aria-label="Dismiss"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
