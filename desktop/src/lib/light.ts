// Light mode, for slower computers: the console's own copy of a video or a
// motion background is a still picture, and YouTube downloads stop at 720p.
// The projector looks the same.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";

export type LightPref = "auto" | "on" | "off";
/** This computer (src-tauri/src/machine.rs). */
export type Machine = { threads: number; memory_gb: number; slow: boolean };

const KEY = "hsp-light";
type State = { pref: LightPref; machine: Machine | null; light: boolean };

function saved(): LightPref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "on" || v === "off" ? v : "auto";
  } catch {
    return "auto";
  }
}

const make = (pref: LightPref, machine: Machine | null): State => ({ pref, machine, light: pref === "on" || (pref === "auto" && !!machine?.slow) });
let state = make(saved(), null);
const subs = new Set<() => void>();
function set(s: State) {
  state = s;
  subs.forEach((f) => f());
}

void invoke<Machine>("machine").then((m) => set(make(state.pref, m))).catch(() => {});

export function setLightPref(pref: LightPref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* kept for this session */
  }
  set(make(pref, state.machine));
}

export function useLight(): State {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => state
  );
}
