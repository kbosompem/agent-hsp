// Phone view (src-tauri/src/remote.rs): a web page on the church network that
// shows what is on the projector. The console draws the live slide offscreen
// as a JPEG each time it changes and hands it to the app, which serves it to
// phones. Watch-only.
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { domToJpeg } from "modern-screenshot";
import SlideView, { OutputTheme, Slide } from "./SlideView";

export type PhoneStatus = { running: boolean; url: string | null; error: string | null; watching: boolean };

const KEY = "hsp-phone";
const W = 1280;
const H = 720;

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
    const t = window.setInterval(() => ask("remote_status"), 5000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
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
          await document.fonts.ready.catch(() => {});
          await Promise.all(Array.from(n.querySelectorAll("img")).map((i) => i.decode().catch(() => {})));
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const url = await domToJpeg(n, { width: W, height: H, scale: 1, quality: 0.8 });
          const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
          await invoke("remote_frame", bytes, { headers: { "x-info": encodeURIComponent(info.current) } });
        } while (again.current);
      } catch (e) {
        console.error("phone view", e);
      } finally {
        busy.current = false;
      }
    };
    void draw();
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
