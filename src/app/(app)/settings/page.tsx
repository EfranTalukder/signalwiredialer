"use client";

import { useEffect, useState } from "react";
import { Moon, Sun, Trash2, Mic } from "lucide-react";
import { fmtPhone } from "@/lib/utils";
import { useSignalWireStore, type RotationMode } from "@/lib/signalwire-store";
import { useTheme } from "@/components/ThemeProvider";

type Num = { id: number; e164: string; label: string | null };

function Toggle({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className={`toggle-track ${enabled ? "bg-accent" : "bg-border"}`}
    >
      <span
        className={`toggle-thumb ${enabled ? "translate-x-[23px]" : "translate-x-[3px]"}`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const [nums, setNums] = useState<Num[]>([]);
  const [e164, setE164] = useState("");
  const [label, setLabel] = useState("");
  const autoRotation = useSignalWireStore((s) => s.autoRotation);
  const setAutoRotation = useSignalWireStore((s) => s.setAutoRotation);
  const pickFromPerCall = useSignalWireStore((s) => s.pickFromPerCall);
  const setPickFromPerCall = useSignalWireStore((s) => s.setPickFromPerCall);
  const { theme, toggle: toggleTheme } = useTheme();
  const [recordCalls, setRecordCalls] = useState<boolean>(true);

  async function load() {
    try {
      const ts = Date.now();
      const r = await fetch(`/api/numbers?t=${ts}`, { cache: "no-store" });
      setNums(await r.json());
      const s = await fetch(`/api/settings?t=${ts}`, { cache: "no-store" });
      const sData = await s.json();
      setRecordCalls(sData.recordCalls ?? true);
    } catch (e) {
      console.error("Failed to load settings", e);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function add() {
    if (!e164.startsWith("+")) {
      alert("Number must be in E.164 format (e.g. +14155551234)");
      return;
    }
    await fetch("/api/numbers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ e164, label }),
    });
    setE164("");
    setLabel("");
    load();
  }

  async function remove(id: number) {
    if (!confirm("Remove this number?")) return;
    await fetch(`/api/numbers?id=${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="p-4 sm:p-6 max-w-2xl pb-24 md:pb-8">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Settings</h1>

      {/* ── Appearance ─── */}
      <section className="mt-6">
        <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Appearance</h2>
        <p className="text-xs text-muted mt-1">
          Toggle between dark and light mode.
        </p>

        <div className="mt-4 card p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-elevated grid place-items-center">
              {theme === "dark" ? (
                <Moon size={16} className="text-accent" />
              ) : (
                <Sun size={16} className="text-accent" />
              )}
            </div>
            <div>
              <div className="text-sm font-medium">
                {theme === "dark" ? "Dark mode" : "Light mode"}
              </div>
              <div className="text-xs text-muted mt-0.5">
                {theme === "dark"
                  ? "Easy on the eyes in low light"
                  : "Clean and bright interface"}
              </div>
            </div>
          </div>
          <Toggle enabled={theme === "light"} onToggle={toggleTheme} />
        </div>
      </section>

      {/* ── Call Recording ─── */}
      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Call Recording</h2>
        <p className="text-xs text-muted mt-1">
          When enabled, SignalWire records every call you make. Turn off to stop recording — takes effect on the next call.
        </p>

        <div className="mt-4 card p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-elevated grid place-items-center">
              <Mic size={16} className="text-accent" />
            </div>
            <div>
              <div className="text-sm font-medium">Record calls via SignalWire</div>
              <div className="text-xs text-muted mt-0.5">
                {recordCalls ? "On — all calls are being recorded" : "Off — calls will not be recorded"}
              </div>
            </div>
          </div>
          <Toggle
            enabled={recordCalls}
            onToggle={async () => {
              const next = !recordCalls;
              setRecordCalls(next);
              try {
                const res = await fetch("/api/settings", {
                  method: "PATCH",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ recordCalls: next }),
                });
                if (!res.ok) {
                  const data = await res.json();
                  alert(`Failed to save: ${data.error || res.statusText}`);
                  setRecordCalls(recordCalls); // revert
                }
              } catch (e: any) {
                alert(`Error saving setting: ${e.message}`);
                setRecordCalls(recordCalls); // revert
              }
            }}
          />
        </div>
      </section>

      {/* ── SignalWire Numbers ─── */}
      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Your SignalWire Numbers</h2>
        <p className="text-xs text-muted mt-1">
          Add every DID you own in SignalWire, in E.164 format. Each one needs to be added as a verified Caller ID (or purchased) in your SignalWire project to be usable as a &ldquo;From&rdquo; number. These show up in the dialer&apos;s &ldquo;From&rdquo; picker.
        </p>

        <div className="mt-4 card divide-y divide-border">
          {nums.map((n) => (
            <div key={n.id} className="flex items-center justify-between px-4 py-3.5">
              <div>
                <div className="text-sm font-medium">{fmtPhone(n.e164)}</div>
                <div className="text-xs text-muted mt-0.5">{n.label ?? "\u2014"}</div>
              </div>
              <button
                className="text-muted hover:text-danger transition-colors p-1.5 rounded-lg hover:bg-danger/10"
                onClick={() => remove(n.id)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {nums.length === 0 && (
            <div className="px-4 py-8 text-center text-muted text-sm">No numbers yet.</div>
          )}
        </div>

        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            className="input"
            placeholder="+14155551234"
            value={e164}
            onChange={(e) => setE164(e.target.value)}
          />
          <input
            className="input sm:w-48"
            placeholder="Label (optional)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <button className="btn btn-primary" onClick={add}>Add</button>
        </div>
      </section>

      {/* ── Auto-rotation ─── */}
      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Auto-rotation</h2>
        <p className="text-xs text-muted mt-1">
          When enabled, every outbound call uses a different &ldquo;From&rdquo; number automatically. When off, you pick manually from the dialer dropdown.
        </p>

        <div className="mt-4 card p-4 flex items-center justify-between">
          <div>
            <div className="text-sm font-medium">Rotate caller ID per call</div>
            <div className="text-xs text-muted mt-0.5">
              {autoRotation.enabled
                ? `Active \u2014 mode: ${autoRotation.mode}`
                : "Off \u2014 manual selection only"}
            </div>
          </div>
          <Toggle
            enabled={autoRotation.enabled}
            onToggle={() =>
              setAutoRotation({ ...autoRotation, enabled: !autoRotation.enabled })
            }
          />
        </div>

        {autoRotation.enabled && (
          <div className="mt-3 card p-4">
            <label className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Mode</label>
            <select
              className="input mt-2"
              value={autoRotation.mode}
              onChange={(e) =>
                setAutoRotation({
                  ...autoRotation,
                  mode: e.target.value as RotationMode,
                })
              }
            >
              <option value="round-robin">Round-robin (next in list)</option>
              <option value="random">Random</option>
            </select>
            <p className="text-xs text-muted mt-2">
              Add more numbers above to see rotation in action with more variety.
            </p>
          </div>
        )}
      </section>

      {/* ── Power dialer ─── */}
      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Power dialer</h2>
        <p className="text-xs text-muted mt-1">
          Controls behavior between calls when running a power dialer queue from Leads.
        </p>

        <div className="mt-4 card p-4 flex items-center justify-between">
          <div>
            <div className="text-sm font-medium">Pick &ldquo;From&rdquo; number before each call</div>
            <div className="text-xs text-muted mt-0.5">
              {pickFromPerCall
                ? "Active \u2014 a picker appears before every call in the queue"
                : "Off \u2014 uses your selected number (or auto-rotation) without prompting"}
            </div>
          </div>
          <Toggle
            enabled={pickFromPerCall}
            onToggle={() => setPickFromPerCall(!pickFromPerCall)}
          />
        </div>
      </section>

      {/* ── Webhook URL ─── */}
      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-[0.15em] text-muted font-medium">Webhook URL</h2>
        <p className="text-xs text-muted mt-1">
          Paste this into your SignalWire SIP Endpoint (and each Phone Number) &rarr; Calling &rarr; Handle Calls Using: LaML Webhooks.
        </p>
        <code className="mt-2 block bg-elevated border border-border rounded-xl px-3 py-2.5 text-sm font-mono select-all">
          {typeof window !== "undefined" ? `${window.location.origin}/api/signalwire/webhook` : "/api/signalwire/webhook"}
        </code>
      </section>
    </div>
  );
}
