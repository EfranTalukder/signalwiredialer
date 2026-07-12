"use client";

import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { cn } from "@/lib/utils";

export default function MobileHeader() {
  const ready = useSignalWireStore((s) => s.ready);
  const registering = useSignalWireStore((s) => s.registering);

  return (
    <header
      className="md:hidden sticky top-0 z-20 border-b border-border/50 px-4 py-3 flex items-center justify-between pt-[max(0.75rem,env(safe-area-inset-top))]"
      style={{
        backgroundColor: "var(--color-bg)",
        WebkitBackdropFilter: "blur(16px) saturate(180%)",
        backdropFilter: "blur(16px) saturate(180%)",
        background: "color-mix(in srgb, var(--color-bg) 85%, transparent)",
      }}
    >
      <div className="flex items-center gap-2.5">
        <h1 className="text-sm font-semibold tracking-tight">Dialer Pro</h1>
        <span
          className={cn(
            "w-1.5 h-1.5 rounded-full",
            ready
              ? "bg-success"
              : registering
                ? "bg-warning animate-pulse-glow"
                : "bg-danger",
          )}
          title={ready ? "Registered" : "Offline"}
        />
      </div>
      <div className="flex items-center gap-0.5">
        <Link
          href="/settings"
          className="text-muted hover:text-text p-2 -m-1 rounded-xl transition-colors"
          aria-label="Settings"
        >
          <Settings size={18} strokeWidth={1.8} />
        </Link>
        <button
          type="button"
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" });
            window.location.href = "/login";
          }}
          className="text-muted hover:text-text p-2 -m-1 rounded-xl transition-colors"
          aria-label="Log out"
        >
          <LogOut size={18} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  );
}
