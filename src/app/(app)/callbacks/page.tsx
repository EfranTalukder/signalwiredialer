"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Clock, Phone, CalendarClock } from "lucide-react";
import { useSignalWire } from "@/components/SignalWireProvider";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { cn, fmtPhone } from "@/lib/utils";

type Lead = {
  id: string;
  name: string | null;
  phone: string;
  company: string | null;
  callbackAt: string | null;
  callbackNotes: string | null;
};

function relTime(iso: string) {
  const t = new Date(iso).getTime();
  const diff = t - Date.now();
  const abs = Math.abs(diff);
  const m = Math.round(abs / 60000);
  const h = Math.round(abs / 3600000);
  const d = Math.round(abs / 86400000);
  const future = diff > 0;
  const part =
    m < 60 ? `${m}m` : h < 24 ? `${h}h` : `${d}d`;
  return future ? `in ${part}` : `${part} overdue`;
}

export default function CallbacksPage() {
  const [rows, setRows] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const ready = useSignalWireStore((s) => s.ready);
  const activeCall = useSignalWireStore((s) => s.activeCall);
  const { startCall } = useSignalWire();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/callbacks");
      setRows(await r.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function markDone(id: string) {
    setRows((cur) => cur.filter((r) => r.id !== id));
    await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ callbackDoneAt: new Date().toISOString() }),
    });
  }

  const now = Date.now();
  const overdue = rows.filter((r) => r.callbackAt && new Date(r.callbackAt).getTime() < now);
  const upcoming = rows.filter(
    (r) => r.callbackAt && new Date(r.callbackAt).getTime() >= now,
  );

  return (
    <div className="p-4 sm:p-6 pb-24 md:pb-8 max-w-3xl">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Callbacks</h1>
      <p className="text-sm text-muted mt-1">
        Scheduled follow-ups, sorted by due time. Mark done when complete.
      </p>

      {loading ? (
        <div className="mt-8 space-y-3">
          <div className="w-24 h-4 bg-elevated rounded animate-pulse mb-4" />
          {[...Array(3)].map((_, i) => (
            <div key={i} className="card p-4 h-24 animate-pulse bg-elevated/50" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-12 card p-12 text-center text-sm text-muted flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-2xl bg-elevated grid place-items-center mb-4">
            <CalendarClock size={28} className="text-muted/60" />
          </div>
          <p className="font-medium text-text text-base">No callbacks scheduled</p>
          <p className="mt-1 max-w-sm mx-auto">When you tag a call as &ldquo;Callback&rdquo; in the disposition modal, set a time and it&apos;ll appear here.</p>
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          {overdue.length > 0 && (
            <Section title="Overdue" tone="danger" rows={overdue} now={now}
              onCall={(l) => startCall(l.phone, { leadId: l.id }).catch((e: Error) => console.error("call failed", e))}
              onDone={markDone}
              canCall={ready && !activeCall}
            />
          )}
          {upcoming.length > 0 && (
            <Section title="Upcoming" tone="default" rows={upcoming} now={now}
              onCall={(l) => startCall(l.phone, { leadId: l.id }).catch((e: Error) => console.error("call failed", e))}
              onDone={markDone}
              canCall={ready && !activeCall}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  tone,
  rows,
  now,
  onCall,
  onDone,
  canCall,
}: {
  title: string;
  tone: "danger" | "default";
  rows: Lead[];
  now: number;
  onCall: (l: Lead) => void;
  onDone: (id: string) => void;
  canCall: boolean;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2
          className={cn(
            "text-[11px] uppercase tracking-[0.15em] font-medium",
            tone === "danger" ? "text-danger" : "text-muted",
          )}
        >
          {title}
        </h2>
        <span className="text-[10px] bg-elevated px-1.5 py-0.5 rounded-full font-medium text-muted tabular-nums">
          {rows.length}
        </span>
      </div>
      <div className="space-y-3">
        {rows.map((l) => {
          const isOverdue = l.callbackAt && new Date(l.callbackAt).getTime() < now;
          return (
            <div
              key={l.id}
              className="card p-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-all duration-200 hover:border-muted/50 group"
            >
              <div className="flex items-start gap-4 flex-1 min-w-0">
                <div
                  className={cn(
                    "w-12 h-12 grid place-items-center rounded-xl shrink-0 transition-colors",
                    isOverdue
                      ? "bg-danger/10 text-danger group-hover:bg-danger/15"
                      : "bg-elevated text-muted group-hover:bg-accent/10 group-hover:text-accent",
                  )}
                >
                  <Clock size={18} />
                </div>
                <div className="flex-1 min-w-0 py-0.5">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/leads/${l.id}`}
                      className="text-sm font-medium hover:text-accent transition-colors truncate"
                    >
                      {l.name || fmtPhone(l.phone)}
                    </Link>
                    {l.company && (
                      <span className="text-[11px] text-muted truncate border-l border-border pl-2 py-0.5">
                        {l.company}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted mt-1 flex items-center gap-1.5">
                    <span>{l.callbackAt && new Date(l.callbackAt).toLocaleString(undefined, {
                      month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric'
                    })}</span>
                    <span>&middot;</span>
                    <span className={cn("font-medium", isOverdue && "text-danger")}>
                      {l.callbackAt && relTime(l.callbackAt)}
                    </span>
                  </div>
                  {l.callbackNotes && (
                    <p className="text-xs text-muted mt-2 italic whitespace-pre-wrap bg-elevated/50 p-2 rounded-lg border border-border/50">
                      {l.callbackNotes}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 sm:shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50">
                <button
                  disabled={!canCall}
                  onClick={() => onCall(l)}
                  className="btn btn-primary text-xs py-2 disabled:opacity-40 flex-1 sm:flex-none"
                  title="Call now"
                >
                  <Phone size={14} /> Call
                </button>
                <button
                  onClick={() => onDone(l.id)}
                  className="btn btn-outline text-xs py-2 flex-1 sm:flex-none"
                  title="Mark done"
                >
                  <Check size={14} /> Done
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
