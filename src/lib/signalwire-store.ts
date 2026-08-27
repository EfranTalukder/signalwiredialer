"use client";

import { create } from "zustand";

export type CallState =
  | "idle"
  | "connecting"
  | "ringing"
  | "active"
  | "held"
  | "ended"
  | "error";

export type ActiveCall = {
  id: string;
  direction: "outbound" | "inbound";
  remote: string;
  localNumber: string | null;
  startedAt: number;
  state: CallState;
  muted: boolean;
};

export type PendingDisposition = {
  callRowId: string;
  remote: string;
  leadId: string | null;
  endedAt: number;
};

export type RotationMode = "round-robin" | "random";

export type AutoRotation = {
  enabled: boolean;
  mode: RotationMode;
};

export type PowerDialerQueue = {
  leads: { id: string; phone: string; name: string | null }[];
  currentIndex: number;
};

export type PendingNextCall = {
  id: string;
  phone: string;
  name: string | null;
};

type Store = {
  ready: boolean;
  registering: boolean;
  registrationError: string | null;
  /** Last outbound-call failure, shown on the dialer. Separate from
      registrationError so a dead call isn't reported as a dead registration. */
  callError: string | null;
  selectedFromNumber: string | null;
  numbers: { id: number; e164: string; label: string | null }[];
  activeCall: ActiveCall | null;
  pendingDisposition: PendingDisposition | null;
  autoRotation: AutoRotation;
  pickFromPerCall: boolean;
  pendingNextCall: PendingNextCall | null;
  powerDialer: PowerDialerQueue | null;
  speakerOn: boolean;

  setReady: (b: boolean) => void;
  setRegistering: (b: boolean) => void;
  setRegistrationError: (e: string | null) => void;
  setCallError: (e: string | null) => void;
  setNumbers: (n: { id: number; e164: string; label: string | null }[]) => void;
  setSelectedFromNumber: (n: string | null) => void;
  setActiveCall: (c: ActiveCall | null) => void;
  updateActiveCall: (patch: Partial<ActiveCall>) => void;
  setPendingDisposition: (d: PendingDisposition | null) => void;
  setAutoRotation: (a: AutoRotation) => void;
  setPickFromPerCall: (b: boolean) => void;
  setPendingNextCall: (n: PendingNextCall | null) => void;
  setSpeakerOn: (b: boolean) => void;
  startPowerDialer: (
    leads: { id: string; phone: string; name: string | null }[],
  ) => void;
  advancePowerDialer: () => { id: string; phone: string; name: string | null } | null;
  cancelPowerDialer: () => void;
};

const AUTO_ROTATION_KEY = "pd_auto_rotation";
const RR_INDEX_KEY = "pd_rr_index";
const PICK_FROM_PER_CALL_KEY = "pd_pick_from_per_call";

function loadPickFromPerCall(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(PICK_FROM_PER_CALL_KEY) === "1";
  } catch {
    return false;
  }
}

function savePickFromPerCall(b: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PICK_FROM_PER_CALL_KEY, b ? "1" : "0");
}

function loadAutoRotation(): AutoRotation {
  if (typeof window === "undefined") return { enabled: false, mode: "round-robin" };
  try {
    const raw = localStorage.getItem(AUTO_ROTATION_KEY);
    if (!raw) return { enabled: false, mode: "round-robin" };
    return JSON.parse(raw) as AutoRotation;
  } catch {
    return { enabled: false, mode: "round-robin" };
  }
}

function saveAutoRotation(a: AutoRotation) {
  if (typeof window === "undefined") return;
  localStorage.setItem(AUTO_ROTATION_KEY, JSON.stringify(a));
}

export function pickRotatedNumber(
  numbers: { e164: string }[],
  mode: RotationMode,
): string | null {
  if (numbers.length === 0) return null;
  if (numbers.length === 1) return numbers[0].e164;

  if (mode === "random") {
    return numbers[Math.floor(Math.random() * numbers.length)].e164;
  }

  let idx = 0;
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(RR_INDEX_KEY) : null;
    if (raw) idx = (parseInt(raw, 10) + 1) % numbers.length;
  } catch {}
  if (typeof window !== "undefined") localStorage.setItem(RR_INDEX_KEY, String(idx));
  return numbers[idx].e164;
}

export const useSignalWireStore = create<Store>((set, get) => ({
  ready: false,
  registering: false,
  registrationError: null,
  callError: null,
  selectedFromNumber: null,
  numbers: [],
  activeCall: null,
  pendingDisposition: null,
  autoRotation: loadAutoRotation(),
  pickFromPerCall: loadPickFromPerCall(),
  pendingNextCall: null,
  powerDialer: null,
  speakerOn: false,

  setReady: (b) => set({ ready: b }),
  setRegistering: (b) => set({ registering: b }),
  setRegistrationError: (e) => set({ registrationError: e }),
  setCallError: (e) => set({ callError: e }),
  setNumbers: (n) => {
    const cur = get().selectedFromNumber;
    set({
      numbers: n,
      selectedFromNumber: cur && n.some((x) => x.e164 === cur) ? cur : n[0]?.e164 ?? null,
    });
  },
  setSelectedFromNumber: (n) => set({ selectedFromNumber: n }),
  setActiveCall: (c) => set({ activeCall: c }),
  updateActiveCall: (patch) => {
    const cur = get().activeCall;
    if (!cur) return;
    set({ activeCall: { ...cur, ...patch } });
  },
  setPendingDisposition: (d) => set({ pendingDisposition: d }),
  setAutoRotation: (a) => {
    saveAutoRotation(a);
    set({ autoRotation: a });
  },
  setPickFromPerCall: (b) => {
    savePickFromPerCall(b);
    set({ pickFromPerCall: b });
  },
  setPendingNextCall: (n) => set({ pendingNextCall: n }),
  setSpeakerOn: (b) => set({ speakerOn: b }),
  startPowerDialer: (leads) =>
    set({ powerDialer: { leads, currentIndex: 0 } }),
  advancePowerDialer: () => {
    const cur = get().powerDialer;
    if (!cur) return null;
    const next = cur.currentIndex + 1;
    if (next >= cur.leads.length) {
      set({ powerDialer: null });
      return null;
    }
    set({ powerDialer: { ...cur, currentIndex: next } });
    return cur.leads[next];
  },
  cancelPowerDialer: () => set({ powerDialer: null, pendingNextCall: null }),
}));
