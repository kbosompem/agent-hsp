// Phone view (src-tauri/src/remote.rs): a web page on the church network that
// shows what is on the projector. The console draws the live slide offscreen
// as a JPEG each time it changes and hands it to the app, which serves it to
// phones. Watch-only.
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { domToJpeg } from "modern-screenshot";
import { logEvent } from "./lib/log";
import { settle } from "./NdiFeed";
import SlideView, { OutputTheme, Slide } from "./SlideView";

export type PhoneStatus = { running: boolean; url: string | null; error: string | null; watching: boolean };

const KEY = "hsp-phone";
const W = 1280;
const H = 720;
/** A drawing that takes longer than this is given up and tried again. */
const DRAW_MS = 8000;
const RETRY_MS = 2000;

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let t = 0;
  const late = new Promise<never>((_, no) => {
    t = window.setTimeout(() => no(new Error("took longer than " + ms / 1000 + " s")), ms);
  });
  return Promise.race([p, late]).finally(() => window.clearTimeout(t));
}

let state: { enabled: boolean; status: PhoneStatus | null } = {
  enabled: (() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  })(),
  status: null,
};
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

export function setPhoneEnabled(on: boolean) {
  state = { ...state, enabled: on };
  localStorage.setItem(KEY, on ? "1" : "0");
  notify();
}

export function usePhone() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state
  );
}

function label(s: Slide | null): string {
  if (!s) return "Nothing on screen";
  if (s.kind === "verse" || s.kind === "verse2") return s.title + (s.kind === "verse" && s.sub ? " · " + s.sub : "");
  if (s.kind === "blank") return "Blackout";
  if (s.kind === "logo") return "Logo";
  if (s.kind === "summary") return "Sermon summary";
  if (s.kind === "definition") return "Definition: " + s.title;
  if (s.kind === "video") return "Video";
  return s.title || "Slide";
}

export default function PhoneFeed({ slide, theme, listening, held }: { slide: Slide | null; theme: OutputTheme | null; listening: boolean; held: boolean }) {
  const { enabled } = usePhone();
  const node = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const again = useRef(false);
  const failed = useRef(false);
  const redraw = useRef<() => Promise<void>>(async () => {});
  // The newest values, for a redraw queued while one was running.
  const info = useRef("");
  info.current = JSON.stringify({ label: label(slide), kind: slide?.kind ?? null, listening, held });

  useEffect(() => {
    let alive = true;
    const ask = (cmd: string, args?: Record<string, unknown>) =>
      void invoke<PhoneStatus>(cmd, args).then((s) => {
        if (alive) {
          state = { ...state, status: s };
          notify();
        }
      }).catch(() => {});
    ask("remote_configure", { enabled });
    if (!enabled) return;
    // Configure, not just status: it starts the server again if it has died.
    const t = window.setInterval(() => ask("remote_configure", { enabled: true }), 5000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let retry = 0;
    let gone = false;
    const draw = async () => {
      if (busy.current) {
        again.current = true;
        return;
      }
      busy.current = true;
      try {
        do {
          again.current = false;
          const n = node.current;
          if (!n) break;
          await settle(n);
          const url = await within(domToJpeg(n, { width: W, height: H, scale: 1, quality: 0.8 }), DRAW_MS);
          const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
          await invoke("remote_frame", bytes, { headers: { "x-info": encodeURIComponent(info.current) } });
        } while (again.current);
        failed.current = false;
      } catch (e) {
        // Once per run of failures, so a slide that cannot be drawn does not fill the log.
        if (!failed.current) logEvent("error", "phone view: " + String(e));
        failed.current = true;
        // A newer slide may have replaced the one this draw was for.
        if (!gone || again.current) retry = window.setTimeout(() => void redraw.current(), RETRY_MS);
      } finally {
        busy.current = false;
      }
    };
    redraw.current = draw;
    void draw();
    return () => {
      gone = true;
      window.clearTimeout(retry);
    };
  }, [enabled, slide, theme, listening, held]);

  if (!enabled) return null;
  const box: CSSProperties = { position: "relative", width: W, height: H, overflow: "hidden" };
  return (
    <div aria-hidden style={{ position: "fixed", left: -8000, top: 0, pointerEvents: "none" }}>
      <div ref={node} style={box}>
        <SlideView slide={slide} theme={theme} still idle="Nothing on screen" />
      </div>
    </div>
  );
}
