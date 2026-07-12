"use client";

import { X } from "lucide-react";
import { useSignalWireStore } from "@/lib/signalwire-store";

export default function PowerDialerBanner() {
  const pd = useSignalWireStore((s) => s.powerDialer);
  const cancel = useSignalWireStore((s) => s.cancelPowerDialer);

  if (!pd) return null;
  const current = pd.leads[pd.currentIndex];
  const remaining = pd.leads.length - pd.currentIndex - 1;

  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-40 bg-surface border border-border rounded-2xl px-4 py-2.5 shadow-card flex items-center gap-4 max-w-[calc(100vw-1.5rem)]
      top-[64px] md:top-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="w-2 h-2 rounded-full bg-accent animate-pulse-glow" />
        <span className="font-medium">Power dialer</span>
        <span className="text-muted">
          &middot; {pd.currentIndex + 1}/{pd.leads.length}
          {current?.name && <span className="ml-1">&middot; {current.name}</span>}
          {remaining > 0 && <span className="ml-1">&middot; {remaining} left</span>}
        </span>
      </div>
      <button
        onClick={() => {
          if (confirm(`Cancel power dialer? ${remaining} leads remaining.`)) cancel();
        }}
        className="text-muted hover:text-danger transition-colors p-1"
        title="Cancel"
      >
        <X size={16} />
      </button>
    </div>
  );
}
