"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Phone, Play, Plus, Upload, X } from "lucide-react";
import { useSignalWire } from "./SignalWireProvider";
import { useSignalWireStore } from "@/lib/signalwire-store";
import { cn, fmtPhone } from "@/lib/utils";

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
};

type CustomColumn = {
  id: number;
  key: string;
  label: string;
  type: string;
  options: string[] | null;
};

const baseCols = [
  { key: "name", label: "Name" },
  { key: "phone", label: "Phone" },
  { key: "company", label: "Company" },
  { key: "email", label: "Email" },
  { key: "status", label: "Status" },
  { key: "notes", label: "Notes" },
];

export default function LeadsGrid() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [cols, setCols] = useState<CustomColumn[]>([]);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [addingCol, setAddingCol] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const ready = useSignalWireStore((s) => s.ready);
  const activeCall = useSignalWireStore((s) => s.activeCall);
  const startPower = useSignalWireStore((s) => s.startPowerDialer);
  const pickFromPerCall = useSignalWireStore((s) => s.pickFromPerCall);
  const setPendingNextCall = useSignalWireStore((s) => s.setPendingNextCall);
  const { startCall } = useSignalWire();

  function toggleSelected(id: string) {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllVisible() {
    setSelected((cur) =>
      cur.size === leads.length ? new Set() : new Set(leads.map((l) => l.id)),
    );
  }

  function startPowerDialer() {
    const queue = leads
      .filter((l) => selected.has(l.id) && l.phone)
      .map((l) => ({ id: l.id, phone: l.phone, name: l.name }));
    if (queue.length === 0) return;
    startPower(queue);
    setSelected(new Set());
    const first = queue[0];
    if (pickFromPerCall) {
      setPendingNextCall(first);
      return;
    }
    startCall(first.phone, { leadId: first.id }).catch((e: Error) => console.error("call failed", e));
  }

  const load = useCallback(async () => {
    const [l, c] = await Promise.all([
      fetch(`/api/leads${q ? `?q=${encodeURIComponent(q)}` : ""}`).then((r) => r.json()),
      fetch("/api/columns").then((r) => r.json()),
    ]);
    setLeads(l);
    setCols(c);
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(id: string, body: Partial<Lead> & { customFields?: Record<string, unknown> }) {
    setLeads((cur) => cur.map((l) => (l.id === id ? { ...l, ...body } as Lead : l)));
    await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function remove(id: string) {
    if (!confirm("Delete this lead?")) return;
    setLeads((cur) => cur.filter((l) => l.id !== id));
    await fetch(`/api/leads/${id}`, { method: "DELETE" });
  }

  async function importCSV(file: File) {
    const text = await file.text();
    const r = await fetch("/api/leads/import", { method: "POST", body: text });
    const j = await r.json();
    alert(`Imported ${j.inserted ?? 0} leads`);
    load();
  }

  const allColumns = useMemo(
    () => [...baseCols, ...cols.map((c) => ({ key: `cf:${c.key}`, label: c.label, custom: c }))],
    [cols],
  );

  return (
    <div className="p-4 sm:p-6 pb-24 md:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Leads</h1>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:flex-wrap">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search leads…"
            className="input w-full sm:w-64"
          />
          <div className="flex items-center gap-2 flex-wrap">
            {selected.size > 0 && (
              <button
                onClick={startPowerDialer}
                disabled={!ready || !!activeCall}
                className="btn btn-primary disabled:opacity-40 flex-1 sm:flex-none animate-fade-in"
                title={!ready ? "Wait for registration" : ""}
              >
                <Play size={16} fill="currentColor" /> Power dial ({selected.size})
              </button>
            )}
            <button
              onClick={() => setAdding(true)}
              className="btn btn-outline flex-1 sm:flex-none"
              aria-label="Add lead"
            >
              <Plus size={16} /> <span>Add lead</span>
            </button>
            <button
              onClick={() => setAddingCol(true)}
              className="btn btn-outline flex-1 sm:flex-none"
              aria-label="Add column"
            >
              <Plus size={16} /> <span className="hidden sm:inline">Column</span>
              <span className="sm:hidden">Column</span>
            </button>
            <label className="btn btn-outline cursor-pointer flex-1 sm:flex-none hover:border-accent hover:text-accent transition-colors">
              <Upload size={16} /> <span>CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importCSV(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Mobile card list */}
      <div className="mt-6 md:hidden space-y-3">
        {leads.length === 0 ? (
          <div className="card p-8 text-center text-sm text-muted">
            No leads yet. Add one or import a CSV.
          </div>
        ) : (
          leads.map((l) => (
            <div key={l.id} className="card p-4 transition-all duration-200 active:scale-[0.98]">
              <div className="flex items-start gap-4">
                <input
                  type="checkbox"
                  checked={selected.has(l.id)}
                  onChange={() => toggleSelected(l.id)}
                  className="w-4 h-4 rounded border-border text-accent focus:ring-accent mt-0.5"
                />
                <Link href={`/leads/${l.id}`} className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {l.name || l.phone || "(no name)"}
                  </div>
                  <div className="text-xs text-muted truncate mt-0.5">
                    {l.phone}
                    {l.company && <span className="ml-2">&middot; {l.company}</span>}
                  </div>
                  {l.status && l.status !== "new" && (
                    <span className="inline-block mt-2 px-2 py-0.5 bg-elevated rounded-md text-[10px] uppercase tracking-wider font-medium text-text">
                      {l.status.replace(/_/g, " ")}
                    </span>
                  )}
                </Link>
                <button
                  disabled={!ready || !!activeCall}
                  onClick={(e) => {
                    e.stopPropagation();
                    startCall(l.phone, { leadId: l.id }).catch((err: Error) =>
                      console.error("call failed", err),
                    );
                  }}
                  className="w-10 h-10 grid place-items-center rounded-xl bg-accent/10 active:bg-accent/20 text-accent transition-colors disabled:opacity-40 shrink-0"
                  aria-label="Call"
                >
                  <Phone size={16} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="mt-6 hidden md:block card overflow-auto border-border/60">
        <table className="w-full text-sm">
          <thead className="bg-elevated/50 text-muted text-[10px] uppercase tracking-[0.1em] font-medium border-b border-border/60">
            <tr>
              <th className="px-4 py-3 w-10 text-center">
                <input
                  type="checkbox"
                  checked={leads.length > 0 && selected.size === leads.length}
                  onChange={selectAllVisible}
                  className="w-4 h-4 rounded border-border text-accent focus:ring-accent"
                />
              </th>
              <th className="text-left px-3 py-3 w-12"></th>
              {allColumns.map((c) => (
                <th key={c.key} className="text-left px-4 py-3 font-medium whitespace-nowrap">
                  {c.label}
                </th>
              ))}
              <th className="w-16"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-elevated/40 group transition-colors duration-200">
                <td className="px-4 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={selected.has(l.id)}
                    onChange={() => toggleSelected(l.id)}
                    className="w-4 h-4 rounded border-border text-accent focus:ring-accent"
                  />
                </td>
                <td className="px-2 py-2.5">
                  <button
                    disabled={!ready || !!activeCall}
                    onClick={() =>
                      startCall(l.phone, { leadId: l.id }).catch((e: Error) => console.error("call failed", e))
                    }
                    className="w-8 h-8 grid place-items-center rounded-lg bg-accent/10 hover:bg-accent/20 active:scale-95 text-accent transition-all duration-200 disabled:opacity-40"
                    title="Call"
                  >
                    <Phone size={14} />
                  </button>
                </td>
                {allColumns.map((c) => {
                  const k = c.key;
                  if (k.startsWith("cf:")) {
                    const fk = k.slice(3);
                    const val = (l.customFields?.[fk] as string) ?? "";
                    return (
                      <Cell
                        key={k}
                        value={val}
                        onChange={(v) =>
                          patch(l.id, {
                            customFields: { ...(l.customFields ?? {}), [fk]: v },
                          })
                        }
                      />
                    );
                  }
                  const val = (l as unknown as Record<string, string>)[k] ?? "";
                  return (
                    <Cell
                      key={k}
                      value={val}
                      onChange={(v) => patch(l.id, { [k]: v } as Partial<Lead>)}
                      phone={k === "phone"}
                      isStatus={k === "status"}
                    />
                  );
                })}
                <td className="px-4 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Link
                      href={`/leads/${l.id}`}
                      className="text-muted hover:text-text p-1.5 rounded-md hover:bg-elevated transition-colors"
                      title="Open details"
                    >
                      <ExternalLink size={15} />
                    </Link>
                    <button onClick={() => remove(l.id)} className="text-muted hover:text-danger p-1.5 rounded-md hover:bg-danger/10 transition-colors" title="Delete">
                      <X size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {leads.length === 0 && (
              <tr>
                <td
                  colSpan={allColumns.length + 3}
                  className="px-4 py-16 text-center text-muted text-sm"
                >
                  <div className="max-w-xs mx-auto">
                    <UsersIcon className="w-12 h-12 mx-auto text-muted/30 mb-4" />
                    <p>No leads yet. Add one manually or import a CSV to get started.</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {adding && <AddLeadModal onClose={() => setAdding(false)} onDone={load} />}
      {addingCol && <AddColumnModal onClose={() => setAddingCol(false)} onDone={load} />}
    </div>
  );
}

// Icon for empty state
function UsersIcon(props: React.ComponentProps<"svg">) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function Cell({
  value,
  onChange,
  phone,
  isStatus,
}: {
  value: string;
  onChange: (v: string) => void;
  phone?: boolean;
  isStatus?: boolean;
}) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  return (
    <td className="px-1 py-1.5">
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v !== value) onChange(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className={cn(
          "w-full bg-transparent rounded-lg px-3 py-2 text-sm transition-all duration-200",
          "hover:bg-elevated/50 focus:bg-elevated focus:outline-none focus:ring-1 focus:ring-accent/40",
          isStatus && "text-[11px] uppercase tracking-wider font-medium text-muted",
          phone && "font-mono"
        )}
        placeholder={phone ? "+1…" : "—"}
      />
    </td>
  );
}

function AddLeadModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  return (
    <Modal onClose={onClose} title="New lead">
      <div className="space-y-3 mt-1">
        <div>
          <label className="text-[10px] uppercase tracking-wider text-muted font-medium mb-1 block">Phone</label>
          <input className="input" placeholder="+1234567890" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
        </div>
        <div>
          <label className="text-[10px] uppercase tracking-wider text-muted font-medium mb-1 block">Name</label>
          <input className="input" placeholder="John Doe" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="text-[10px] uppercase tracking-wider text-muted font-medium mb-1 block">Company</label>
          <input className="input" placeholder="Acme Corp" value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          className="btn btn-primary"
          onClick={async () => {
            if (!phone) return;
            await fetch("/api/leads", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ phone, name, company }),
            });
            onDone();
            onClose();
          }}
        >
          Add lead
        </button>
      </div>
    </Modal>
  );
}

function AddColumnModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState("text");
  return (
    <Modal onClose={onClose} title="New custom column">
      <div className="space-y-3 mt-1">
        <div>
          <label className="text-[10px] uppercase tracking-wider text-muted font-medium mb-1 block">Column name</label>
          <input className="input" placeholder="e.g. Industry" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus />
        </div>
        <div>
          <label className="text-[10px] uppercase tracking-wider text-muted font-medium mb-1 block">Type</label>
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="text">Text</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
          </select>
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          className="btn btn-primary"
          onClick={async () => {
            if (!label) return;
            const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
            await fetch("/api/columns", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ key, label, type }),
            });
            onDone();
            onClose();
          }}
        >
          Add column
        </button>
      </div>
    </Modal>
  );
}

function Modal({
  onClose,
  title,
  children,
}: {
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-sm bg-surface border border-border rounded-2xl p-6 shadow-card animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
          <button onClick={onClose} className="text-muted hover:text-text transition-colors p-1 rounded-md hover:bg-elevated">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
