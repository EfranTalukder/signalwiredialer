"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  AudioLines,
  Download,
  Phone,
  PhoneIncoming,
  Trash2,
} from "lucide-react";
import { useSignalWire } from "@/components/SignalWireProvider";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { fmtDuration, fmtPhone } from "@/lib/utils";

type Lead = {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  company: string | null;
  status: string;
  notes: string | null;
  lastCalledAt: string | null;
  customFields: Record<string, unknown>;
  createdAt: string;
};

type CallRow = {
  call: {
    id: string;
    direction: string;
    fromNumber: string;
    toNumber: string;
    startedAt: string;
    durationSec: number | null;
    disposition: string | null;
    notes: string | null;
    status: string;
  };
  recordingUrl: string | null;
};

type CustomColumn = {
  id: number;
  key: string;
  label: string;
  type: string;
  options: string[] | null;
};

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [lead, setLead] = useState<Lead | null>(null);
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [cols, setCols] = useState<CustomColumn[]>([]);
  const [saving, setSaving] = useState(false);
  const ready = useSignalWireStore((s) => s.ready);
  const activeCall = useSignalWireStore((s) => s.activeCall);
  const { startCall } = useSignalWire();

  const load = useCallback(async () => {
    const r = await fetch(`/api/leads/${id}`);
    if (!r.ok) {
      router.replace("/leads");
      return;
    }
    const j = await r.json();
    setLead(j.lead);
    setCalls(j.calls);
    setCols(j.customColumns);
  }, [id, router]);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(body: Partial<Lead> & { customFields?: Record<string, unknown> }) {
    if (!lead) return;
    setLead({ ...lead, ...body } as Lead);
    setSaving(true);
    await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
  }

  async function remove() {
    if (!confirm("Delete this lead and all its call history? This can't be undone.")) return;
    await fetch(`/api/leads/${id}`, { method: "DELETE" });
    router.push("/leads");
  }

  if (!lead) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6 animate-pulse">
        <div className="h-6 w-32 bg-elevated rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-96 bg-elevated rounded-2xl" />
          <div className="h-48 bg-elevated rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 pb-24 md:pb-8 max-w-4xl">
      <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
        <Link
          href="/leads"
          className="text-sm font-medium text-muted hover:text-text inline-flex items-center gap-1.5 transition-colors group"
        >
          <ArrowLeft size={16} className="group-hover:-translate-x-0.5 transition-transform" /> All leads
        </Link>
        <div className="flex items-center gap-2">
          {saving && <span className="text-xs text-muted mr-2">Saving\u2026</span>}
          <button
            disabled={!ready || !!activeCall}
            onClick={() =>
              startCall(lead.phone, { leadId: lead.id }).catch((e: Error) => console.error("call failed", e))
            }
            className="btn btn-primary disabled:opacity-40 animate-fade-in"
          >
            <Phone size={16} fill="currentColor" />
            <span className="hidden sm:inline">Call <span className="font-mono ml-1">{fmtPhone(lead.phone)}</span></span>
            <span className="sm:hidden">Call</span>
          </button>
          <button onClick={remove} className="btn btn-outline text-danger hover:bg-danger/10 hover:border-danger/30 transition-colors" aria-label="Delete lead">
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <section className="card p-5 lg:p-6">
            <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium mb-4">Contact Details</h2>
            <div className="space-y-4">
              <Field label="Name" value={lead.name ?? ""} onSave={(v) => patch({ name: v })} />
              <Field label="Phone" value={lead.phone} onSave={(v) => patch({ phone: v })} mono />
              <Field label="Company" value={lead.company ?? ""} onSave={(v) => patch({ company: v })} />
              <Field label="Email" value={lead.email ?? ""} onSave={(v) => patch({ email: v })} />
              <Field label="Status" value={lead.status} onSave={(v) => patch({ status: v })} />
              <Field
                label="Notes"
                value={lead.notes ?? ""}
                multiline
                onSave={(v) => patch({ notes: v })}
              />
            </div>
          </section>

          {cols.length > 0 && (
            <section className="card p-5 lg:p-6 animate-fade-in">
              <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium mb-4">Custom Fields</h2>
              <div className="space-y-4">
                {cols.map((c) => (
                  <Field
                    key={c.key}
                    label={c.label}
                    value={String(lead.customFields?.[c.key] ?? "")}
                    onSave={(v) =>
                      patch({
                        customFields: { ...(lead.customFields ?? {}), [c.key]: v },
                      })
                    }
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium mb-4">Summary</h2>
            <div className="text-sm space-y-3">
              <div className="flex justify-between items-center py-1 border-b border-border/50">
                <span className="text-muted">Total calls</span>
                <span className="font-mono font-medium">{calls.length}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-border/50">
                <span className="text-muted">Last contact</span>
                <span className="text-right">
                  {lead.lastCalledAt
                    ? new Date(lead.lastCalledAt).toLocaleString(undefined, {
                        month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric'
                      })
                    : "Never"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-border/50">
                <span className="text-muted">Created</span>
                <span>{new Date(lead.createdAt).toLocaleDateString(undefined, {
                  month: 'short', day: 'numeric', year: 'numeric'
                })}</span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <section className="mt-8">
        <h2 className="text-sm font-semibold tracking-tight mb-4 px-1">Call History</h2>
        {calls.length === 0 ? (
          <div className="card p-12 text-center text-sm text-muted">
            <Phone className="w-12 h-12 mx-auto text-muted/30 mb-3" />
            No calls yet. Hit the call button above to start.
          </div>
        ) : (
          <div className="space-y-3">
            {calls.map((c) => (
              <div key={c.call.id} className="card p-4 transition-all duration-200 hover:border-muted/50">
                <div className="flex flex-col md:flex-row md:items-center gap-4">
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="w-10 h-10 grid place-items-center rounded-xl bg-elevated shrink-0">
                      {c.call.direction === "outbound" ? (
                        <Phone size={16} className="text-muted" />
                      ) : (
                        <PhoneIncoming size={16} className="text-muted" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium flex items-center gap-2">
                        <span>{new Date(c.call.startedAt).toLocaleString(undefined, {
                          month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric'
                        })}</span>
                        <span className="text-muted/40">&middot;</span>
                        <span className="font-mono">{fmtDuration(c.call.durationSec)}</span>
                        {c.call.disposition && (
                          <>
                            <span className="text-muted/40">&middot;</span>
                            <span className="px-1.5 py-0.5 bg-elevated rounded-md text-[9px] uppercase tracking-wider font-medium text-text">
                              {c.call.disposition.replace(/_/g, " ")}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-xs text-muted mt-1 truncate">
                        via <span className="font-mono">{c.call.direction === "outbound" ? c.call.fromNumber : c.call.toNumber}</span>
                      </div>
                    </div>
                  </div>
                  
                  {c.recordingUrl ? (
                    <div className="flex items-center gap-2 w-full md:w-auto bg-elevated/30 p-1.5 rounded-xl border border-border/50">
                      <audio src={c.recordingUrl} controls className="h-9 flex-1 md:w-56 [&::-webkit-media-controls-panel]:bg-elevated" />
                      <a
                        href={c.recordingUrl}
                        download
                        className="w-9 h-9 grid place-items-center rounded-lg bg-surface hover:bg-elevated text-text transition-colors shrink-0"
                        title="Download"
                      >
                        <Download size={16} />
                      </a>
                    </div>
                  ) : (
                    <div className="hidden md:flex items-center justify-center w-9 h-9 rounded-lg bg-elevated/50 text-muted shrink-0" title="No recording">
                      <AudioLines size={16} className="opacity-50" />
                    </div>
                  )}
                </div>
                {c.call.notes && (
                  <div className="mt-4 pt-4 border-t border-border/50">
                    <p className="text-sm text-muted whitespace-pre-wrap leading-relaxed">
                      {c.call.notes}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Field({
  label,
  value,
  onSave,
  multiline,
  mono,
}: {
  label: string;
  value: string;
  onSave: (v: string) => void | Promise<void>;
  multiline?: boolean;
  mono?: boolean;
}) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const commit = () => {
    if (v !== value) onSave(v);
  };
  return (
    <div>
      <label className="text-[10px] uppercase tracking-wider text-muted font-medium mb-1 block">
        {label}
      </label>
      {multiline ? (
        <textarea
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={commit}
          rows={3}
          className="input resize-none bg-transparent hover:bg-elevated/50 transition-colors"
        />
      ) : (
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          className={`input bg-transparent hover:bg-elevated/50 transition-colors ${mono ? "font-mono" : ""}`}
        />
      )}
    </div>
  );
}
