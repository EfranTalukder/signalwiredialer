"use client";

import { useEffect, useState } from "react";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { fmtDuration } from "@/lib/utils";

type Stats = {
  total: number;
  connected: number;
  totalDurationSec: number;
  interested: number;
  notInterested: number;
  voicemail: number;
  callback: number;
  noAnswer: number;
  wrongNumber: number;
};

export default function TodayStats() {
  const [s, setS] = useState<Stats | null>(null);
  const pending = useSignalWireStore((s) => s.pendingDisposition);
  const active = useSignalWireStore((s) => s.activeCall);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const r = await fetch("/api/stats/today");
        if (!r.ok) return;
        const j = (await r.json()) as Stats | null;
        if (alive) setS(j);
      } catch {}
    }
    load();
    // refresh when a call ends or a disposition saves
  }, [active?.state, pending]);

  if (!s) return null;

  const connectRate = s.total > 0 ? Math.round((s.connected / s.total) * 100) : 0;

  return (
    <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-3">
      <Stat label="Calls today" value={s.total} />
      <Stat label="Connected" value={s.connected} sub={`${connectRate}%`} />
      <Stat label="Talk time" value={fmtDuration(s.totalDurationSec)} />
      <Stat
        label="Outcomes"
        value={
          <span className="text-sm">
            <span className="text-success font-medium">{s.interested}</span>
            <span className="text-muted/40 mx-1.5">&middot;</span>
            <span className="text-warning font-medium">{s.callback}</span>
            <span className="text-muted/40 mx-1.5">&middot;</span>
            <span className="text-muted font-medium">{s.voicemail + s.noAnswer}</span>
          </span>
        }
        sub="int &middot; cb &middot; vm/na"
      />
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="card p-4 flex flex-col justify-center">
      <div className="text-[10px] uppercase tracking-[0.15em] text-muted font-medium">{label}</div>
      <div className="mt-2 text-xl font-semibold font-mono tracking-tight">{value}</div>
      {sub && <div className="text-[11px] text-muted mt-1">{sub}</div>}
    </div>
  );
}
