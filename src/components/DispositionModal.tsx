"use client";

import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { useSignalWire } from "./SignalWireProvider";
import { fmtPhone } from "@/lib/utils";

function toLocalInput(d: Date) {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

function defaultCallbackTime() {
  const d = new Date();
  d.setHours(d.getHours() + 24);
  d.setMinutes(0, 0, 0);
  return toLocalInput(d);
}

function CallbackPreset({
  label,
  set,
  hours,
  nextDay9am,
}: {
  label: string;
  set: (v: string) => void;
  hours?: number;
  nextDay9am?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        const d = new Date();
        if (nextDay9am) {
          d.setDate(d.getDate() + 1);
          d.setHours(9, 0, 0, 0);
        } else if (hours) {
          d.setHours(d.getHours() + hours);
          d.setMinutes(0, 0, 0);
        }
        set(toLocalInput(d));
      }}
      className="text-[11px] px-2.5 py-1 rounded-lg bg-bg border border-border hover:border-muted transition-all duration-200 ease-premium active:scale-[0.97]"
    >
      {label}
    </button>
  );
}

const PRESETS = [
  { value: "interested", label: "Interested", hotkey: "1" },
  { value: "not_interested", label: "Not interested", hotkey: "2" },
  { value: "voicemail", label: "Voicemail", hotkey: "3" },
  { value: "callback", label: "Callback", hotkey: "4" },
  { value: "wrong_number", label: "Wrong number", hotkey: "5" },
  { value: "no_answer", label: "No answer", hotkey: "6" },
];

export default function DispositionModal() {
  const pending = useSignalWireStore((s) => s.pendingDisposition);
  const setPending = useSignalWireStore((s) => s.setPendingDisposition);
  const powerDialer = useSignalWireStore((s) => s.powerDialer);
  const advancePower = useSignalWireStore((s) => s.advancePowerDialer);
  const pickFromPerCall = useSignalWireStore((s) => s.pickFromPerCall);
  const setPendingNextCall = useSignalWireStore((s) => s.setPendingNextCall);
  const { startCall } = useSignalWire();

  const [disp, setDisp] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [callbackAt, setCallbackAt] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDisp("");
    setNotes("");
    setCallbackAt(defaultCallbackTime());
  }, [pending?.callRowId]);

  useEffect(() => {
    if (!pending) return;
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      const match = PRESETS.find((p) => p.hotkey === e.key);
      if (match) {
        e.preventDefault();
        setDisp(match.value);
      } else if (e.key === "Escape") {
        skip();
      } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, disp, notes]);

  if (!pending) return null;

  async function save() {
    if (!pending) return;
    setSaving(true);
    try {
      await fetch("/api/calls", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: pending.callRowId,
          disposition: disp || null,
          notes: notes || null,
          leadId: pending.leadId,
        }),
      });
      if (disp === "callback" && pending.leadId && callbackAt) {
        await fetch(`/api/leads/${pending.leadId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            callbackAt: new Date(callbackAt).toISOString(),
            callbackNotes: notes || null,
          }),
        });
      }
    } catch {}
    setSaving(false);
    setPending(null);
    maybeAdvanceQueue();
  }

  function skip() {
    setPending(null);
    maybeAdvanceQueue();
  }

  function maybeAdvanceQueue() {
    if (!powerDialer) return;
    const next = advancePower();
    if (!next) return;
    if (pickFromPerCall) {
      setPendingNextCall(next);
      return;
    }
    setTimeout(() => {
      startCall(next.phone, { leadId: next.id }).catch((e: Error) => {
        console.error("power dialer call failed", e);
      });
    }, 600);
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm grid place-items-center p-4" onClick={skip}>
      <div
        className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-card animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-1">
          <div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-muted font-medium">Call ended</div>
            <h3 className="text-lg font-semibold mt-0.5 tracking-tight">{fmtPhone(pending.remote)}</h3>
          </div>
          <button onClick={skip} className="text-muted hover:text-text transition-colors p-1" title="Skip (Esc)">
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-muted mt-1">Quick disposition &mdash; or hit Esc to skip.</p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              onClick={() => setDisp(p.value)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-sm transition-all duration-200 ease-premium active:scale-[0.97] ${
                disp === p.value
                  ? "bg-accent/15 border-accent text-text"
                  : "bg-elevated border-border hover:border-muted"
              }`}
            >
              <span className="flex items-center gap-2">
                {disp === p.value && <Check size={14} className="text-accent" />}
                {p.label}
              </span>
              <span className="text-[10px] text-muted font-mono">{p.hotkey}</span>
            </button>
          ))}
        </div>

        {disp === "callback" && pending.leadId && (
          <div className="mt-3 bg-elevated border border-border rounded-xl p-3">
            <label className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">
              Schedule callback
            </label>
            <input
              type="datetime-local"
              value={callbackAt}
              onChange={(e) => setCallbackAt(e.target.value)}
              className="input mt-1.5 bg-bg"
            />
            <div className="mt-2 flex gap-1.5 flex-wrap">
              <CallbackPreset label="In 1 hour" set={setCallbackAt} hours={1} />
              <CallbackPreset label="Tomorrow 9am" set={setCallbackAt} nextDay9am />
              <CallbackPreset label="In 3 days" set={setCallbackAt} hours={72} />
              <CallbackPreset label="Next week" set={setCallbackAt} hours={168} />
            </div>
          </div>
        )}

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes (optional)\u2026"
          rows={3}
          className="input mt-3 resize-none"
        />

        <div className="mt-4 flex gap-2 justify-end">
          <button onClick={skip} className="btn btn-ghost text-sm">
            Skip
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="btn btn-primary text-sm disabled:opacity-60"
          >
            {saving ? "Saving\u2026" : "Save"}
          </button>
        </div>

        {powerDialer && (
          <div className="mt-3 text-xs text-muted text-center">
            Power dialer &middot; {powerDialer.currentIndex + 1} of {powerDialer.leads.length}
            {powerDialer.currentIndex + 1 < powerDialer.leads.length && (
              <span className="ml-1">&middot; next auto-dials after save</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
