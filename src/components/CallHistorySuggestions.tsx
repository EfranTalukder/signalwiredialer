"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Phone } from "lucide-react";
import { fmtPhone, toE164 } from "@/lib/utils";

type HistoryEntry = {
  number: string;
  lastCalled: string;
  callCount: number;
  leadName: string | null;
};

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

export default function CallHistorySuggestions({
  input,
  onSelect,
}: {
  input: string;
  onSelect: (number: string) => void;
}) {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Load call history once
  const loadHistory = useCallback(async () => {
    try {
      const r = await fetch("/api/calls");
      if (!r.ok) return;
      const rows: {
        call: {
          direction: string;
          toNumber: string;
          fromNumber: string;
          startedAt: string;
        };
      }[] = await r.json();

      // Deduplicate and aggregate
      const map = new Map<string, HistoryEntry>();
      for (const row of rows) {
        const num =
          row.call.direction === "outbound"
            ? row.call.toNumber
            : row.call.fromNumber;
        if (!num) continue;
        const existing = map.get(num);
        if (existing) {
          existing.callCount++;
          if (new Date(row.call.startedAt) > new Date(existing.lastCalled)) {
            existing.lastCalled = row.call.startedAt;
          }
        } else {
          map.set(num, {
            number: num,
            lastCalled: row.call.startedAt,
            callCount: 1,
            leadName: null,
          });
        }
      }

      // Sort by most recent
      const sorted = Array.from(map.values()).sort(
        (a, b) =>
          new Date(b.lastCalled).getTime() - new Date(a.lastCalled).getTime(),
      );

      setHistory(sorted);
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setFocused(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  if (!loaded || history.length === 0) return null;

  // Filter suggestions based on input
  const digits = input.replace(/\D/g, "");
  const filtered =
    digits.length > 0
      ? history.filter((h) => {
          const hDigits = h.number.replace(/\D/g, "");
          return hDigits.includes(digits) || h.number.includes(input);
        })
      : history;

  // Show suggestions when: input has some digits and there are matches,
  // OR when the input is empty and user focused (show recent calls)
  const showRecent = digits.length === 0 && focused;
  const showFiltered = digits.length > 0 && filtered.length > 0;

  if (!showRecent && !showFiltered) return null;

  const suggestions = (showRecent ? history : filtered).slice(0, 6);

  return (
    <div ref={ref} className="relative" onFocus={() => setFocused(true)}>
      <div className="absolute z-20 left-0 right-0 mt-1 bg-surface border border-border rounded-xl overflow-hidden shadow-card">
        <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted font-medium border-b border-border/50">
          {showRecent ? "Recent calls" : "Suggestions"}
        </div>
        <ul className="max-h-52 overflow-auto">
          {suggestions.map((h) => (
            <li key={h.number}>
              <button
                type="button"
                onClick={() => {
                  onSelect(h.number);
                  setFocused(false);
                }}
                className="w-full px-3 py-2.5 text-left hover:bg-elevated/80 active:bg-elevated transition-colors flex items-center gap-3"
              >
                <div className="w-8 h-8 rounded-lg bg-elevated grid place-items-center shrink-0">
                  <Phone size={13} className="text-muted" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {fmtPhone(h.number)}
                  </div>
                  {h.leadName && (
                    <div className="text-xs text-muted truncate">{h.leadName}</div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="flex items-center gap-1 text-[11px] text-muted">
                    <Clock size={10} />
                    {relativeTime(h.lastCalled)}
                  </div>
                  {h.callCount > 1 && (
                    <div className="text-[10px] text-muted/70 mt-0.5">
                      {h.callCount} calls
                    </div>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
