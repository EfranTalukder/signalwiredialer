"use client";

import { useEffect, useState } from "react";
import { Download, Phone, PhoneIncoming, SearchX } from "lucide-react";
import { fmtDuration, fmtPhone } from "@/lib/utils";

type Row = {
  call: {
    id: string;
    direction: string;
    fromNumber: string;
    toNumber: string;
    startedAt: string;
    durationSec: number | null;
    disposition: string | null;
    status: string;
  };
  recordingUrl: string | null;
  recordingId: string | null;
};

export default function RecordingsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/calls")
      .then((r) => r.json())
      .then((data) => {
        setRows(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="p-4 sm:p-6 pb-24 md:pb-8 max-w-4xl">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Calls & Recordings</h1>
      <p className="text-sm text-muted mt-1">
        Every call you make is logged here. Recordings appear within ~30 seconds after hangup.
      </p>

      {loading ? (
        <div className="mt-8 space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="card p-4 h-20 animate-pulse bg-elevated/50" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-8 card p-12 text-center text-sm text-muted flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-elevated grid place-items-center mb-4">
            <SearchX size={20} className="text-muted/60" />
          </div>
          <p className="font-medium text-text">No calls found</p>
          <p className="mt-1">Make your first outbound call to see recordings here.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {rows.map((r) => (
            <div
              key={r.call.id}
              className="card p-4 flex flex-col md:flex-row md:items-center gap-4 transition-all duration-200 hover:border-muted/50 group"
            >
              <div className="flex items-center gap-4 flex-1 min-w-0">
                <div className="w-10 h-10 grid place-items-center rounded-xl bg-elevated shrink-0 group-hover:bg-accent/10 transition-colors">
                  {r.call.direction === "outbound" ? (
                    <Phone size={16} className="group-hover:text-accent transition-colors" />
                  ) : (
                    <PhoneIncoming size={16} className="group-hover:text-accent transition-colors" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate font-mono">
                    {r.call.direction === "outbound"
                      ? fmtPhone(r.call.toNumber)
                      : fmtPhone(r.call.fromNumber)}
                  </div>
                  <div className="text-xs text-muted truncate mt-0.5 flex items-center gap-1.5">
                    <span>{new Date(r.call.startedAt).toLocaleString(undefined, {
                      month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric'
                    })}</span>
                    <span>&middot;</span>
                    <span className="font-mono">{fmtDuration(r.call.durationSec)}</span>
                    {r.call.disposition && (
                      <>
                        <span>&middot;</span>
                        <span className="px-1.5 py-0.5 bg-elevated rounded-md text-[9px] uppercase tracking-wider font-medium text-text">
                          {r.call.disposition.replace(/_/g, " ")}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-muted/60 mt-1 truncate">
                    via{" "}
                    {r.call.direction === "outbound"
                      ? r.call.fromNumber
                      : r.call.toNumber}
                  </div>
                </div>
              </div>

              {r.recordingId ? (
                <div className="flex items-center gap-2 w-full md:w-auto bg-elevated/30 p-1.5 rounded-xl border border-border/50">
                  <audio
                    src={`/api/recordings/${r.recordingId}/audio`}
                    controls
                    preload="none"
                    className="h-9 flex-1 md:w-64 max-w-full [&::-webkit-media-controls-panel]:bg-elevated"
                  />
                  <a
                    href={`/api/recordings/${r.recordingId}/audio`}
                    download
                    className="w-9 h-9 grid place-items-center rounded-lg bg-surface hover:bg-elevated text-text transition-colors shrink-0"
                    title="Download"
                  >
                    <Download size={16} />
                  </a>
                </div>
              ) : (
                <span className="text-xs text-muted md:ml-auto px-3 py-1.5 rounded-lg bg-elevated/50">
                  {r.call.status === "ended" ? "Processing\u2026" : "Ongoing"}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
