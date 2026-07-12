"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Phone, Users, Clock, AudioLines } from "lucide-react";
import { useCallbackBadge } from "./Nav";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { cn } from "@/lib/utils";

const MOBILE_ITEMS = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/dialer", label: "Dial", icon: Phone },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/callbacks", label: "Callbacks", icon: Clock, badgeKey: "callbacks" as const },
  { href: "/recordings", label: "Rec", icon: AudioLines },
] as const;

export default function MobileNav() {
  const pathname = usePathname();
  const cb = useCallbackBadge();
  const activeCall = useSignalWireStore((s) => s.activeCall);

  return (
    <nav
      className={cn(
        "md:hidden fixed left-0 right-0 z-30 border-t border-border/50",
        "pb-[env(safe-area-inset-bottom)]",
        activeCall ? "bottom-[136px]" : "bottom-0",
      )}
      style={{
        backgroundColor: "var(--color-surface)",
        WebkitBackdropFilter: "blur(20px) saturate(180%)",
        backdropFilter: "blur(20px) saturate(180%)",
        background: "color-mix(in srgb, var(--color-surface) 90%, transparent)",
      }}
    >
      <div className="grid grid-cols-5">
        {MOBILE_ITEMS.map((it) => {
          const Icon = it.icon;
          const active = pathname.startsWith(it.href);
          const showBadge =
            "badgeKey" in it && it.badgeKey === "callbacks" && cb.total > 0;
          return (
            <Link
              key={it.href}
              href={it.href}
              className={cn(
                "flex flex-col items-center justify-center py-2.5 gap-0.5 relative transition-colors duration-200",
                active ? "text-accent" : "text-muted",
              )}
            >
              <Icon size={20} strokeWidth={active ? 2.2 : 1.8} />
              <span className="text-[10px] tracking-tight font-medium">{it.label}</span>
              {showBadge && (
                <span
                  className={cn(
                    "absolute top-1.5 right-[calc(50%-18px)] text-[9px] min-w-[16px] h-4 px-1 rounded-full font-medium tabular-nums grid place-items-center",
                    cb.overdue > 0
                      ? "bg-danger text-white"
                      : "bg-elevated text-text",
                  )}
                >
                  {cb.total}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
