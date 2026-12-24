// NDI® output (src-tauri/src/ndi.rs). The console draws the live slide
// offscreen at 1920x1080 each time it changes and hands the picture to the
// app, which sends it on the network 30 times a second. A picture or video
// background on this computer is laid under the slide by the app itself, so a
// motion background moves on the stream; this page draws the slide without it
// (theme.bare). NDI® is a registered trademark of Vizrt NDI AB
// (https://ndi.video).
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { domToPixel } from "modern-screenshot";
import SlideView, { OutputTheme, Slide, sizeClass } from "./SlideView";

export type NdiPrefs = { full: boolean; lower: boolean; name: string };
export type NdiStatus = {
  available: boolean;
  error: string | null;
  ffmpeg: boolean;
  outputs: { target: "full" | "lower"; name: string; connections: number; error: string | null }[];
};

const KEY = "hsp-ndi";
const W = 1920;
const H = 1080;

function loadPrefs(): NdiPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { full: !!p.full, lower: !!p.lower, name: typeof p.name === "string" && p.name.trim() ? p.name : "Agent HSP" };
  } catch {
    return { full: false, lower: false, name: "Agent HSP" };
  }
}

// One store for the Projector menu and the feed.
let state: { prefs: NdiPrefs; status: NdiStatus | null } = { prefs: loadPrefs(), status: null };
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

export function setNdiPrefs(p: Partial<NdiPrefs>) {
  state = { ...state, prefs: { ...state.prefs, ...p } };
  localStorage.setItem(KEY, JSON.stringify(state.prefs));
  notify();
}

function setStatus(s: NdiStatus | null) {
  state = { ...state, status: s };
  notify();
}

export function useNdi() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state
  );
}

// Nothing up, or a media video (not sent yet): black, never the console's idle text.
const BLANK: Slide = { kind: "blank", title: "", body: "", sub: "" };

const isLocal = (url?: string) => !!url && /^(asset:\/\/localhost\/|https?:\/\/asset\.localhost\/)/.test(url);

/** Verse and lyric text in a band at the bottom, over nothing: for keying over a camera. */
function LowerThird({ slide, theme }: { slide: Slide | null; theme: OutputTheme | null }) {
  let text = "";
  let ref = "";
  if (slide?.kind === "verse") {
    text = slide.body;
    ref = slide.title + (slide.sub ? " · " + slide.sub : "");
  } else if (slide?.kind === "verse2") {
    try {
      const d = JSON.parse(slide.body);
      text = d.a.text;
      ref = slide.title + (d.a.tr ? " · " + d.a.tr : "");
    } catch {
      text = "";
    }
  } else if (slide?.kind === "text") {
    text = slide.body;
    ref = slide.title;
  }
  const accent: CSSProperties = { color: theme?.accent ?? "#e9c465", borderColor: theme?.accent ?? "#e9c465" };
  return (
    <div className="slide lower" style={{ background: "transparent", ["--ts" as any]: theme?.textScale ?? 1 }}>
      {text.trim() && (
        <div className="lowerband" style={accent}>
          <div className={"lowertext " + sizeClass(text)}>{text}</div>
          {ref && <div className="lowerref" style={accent}>{ref}</div>}
        </div>
      )}
    </div>
  );
}

/** Wait for fonts, pictures and layout, but never for long: a window that is
 * covered or minimized gets no animation frames at all, and waiting for one
 * froze the feed until the console was in front again. */
export async function settle(node: HTMLElement) {
  const atMost = (p: Promise<unknown>, ms: number) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
  await atMost(Promise.all([document.fonts.ready, ...Array.from(node.querySelectorAll("img")).map((i) => i.decode().catch(() => {}))]), 1500);
  await atMost(new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), 100);
}

/** Mount once in the console with the live slide and theme. */
export default function NdiFeed({ slide, theme }: { slide: Slide | null; theme: OutputTheme | null }) {
  const { prefs, status } = useNdi();
  const fullRef = useRef<HTMLDivElement>(null);
  const lowerRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const again = useRef(false);

  // Start, stop or rename the sources; poll the connection count while on.
  useEffect(() => {
    let alive = true;
    void invoke<NdiStatus>("ndi_configure", { full: prefs.full, lower: prefs.lower, name: prefs.name }).then((s) => alive && setStatus(s)).catch(() => {});
    if (!prefs.full && !prefs.lower) return;
    const t = window.setInterval(() => void invoke<NdiStatus>("ndi_status").then((s) => alive && setStatus(s)).catch(() => {}), 3000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [prefs.full, prefs.lower, prefs.name]);

  // What the app lays under the slide, when it can.
  const ff = !!status?.ffmpeg;
  const bgKind = theme?.bgKind === "video" && ff && isLocal(theme.video) ? "video" : theme?.bgKind === "image" && ff && isLocal(theme.image) ? "image" : "none";
  const bgUrl = bgKind === "video" ? theme?.video ?? "" : bgKind === "image" ? theme?.image ?? "" : "";
  const fullTheme: OutputTheme | null = theme ? { ...theme, bare: bgKind !== "none" } : null;
  // The newest background, for a redraw queued while one was running.
  const bgRef = useRef({ kind: bgKind, url: bgUrl });
  bgRef.current = { kind: bgKind, url: bgUrl };
  const on = prefs.full || prefs.lower;

  useEffect(() => {
    if (!on) return;
    const draw = async () => {
      if (busy.current) {
        again.current = true;
        return;
      }
      busy.current = true;
      try {
        do {
          again.current = false;
          const jobs: [HTMLDivElement | null, "full" | "lower", boolean][] = [
            [fullRef.current, "full", prefs.full],
            [lowerRef.current, "lower", prefs.lower],
          ];
          for (const [node, target, wanted] of jobs) {
            if (!node || !wanted) continue;
            await settle(node);
            const px = await domToPixel(node, { width: W, height: H, scale: 1 });
            const headers: Record<string, string> = {
              "x-target": target,
              "x-bg-kind": target === "full" ? bgRef.current.kind : "none",
              "x-bg": target === "full" ? encodeURIComponent(bgRef.current.url) : "",
            };
            await invoke("ndi_frame", new Uint8Array(px.buffer, px.byteOffset, px.byteLength), { headers });
          }
        } while (again.current);
      } catch (e) {
        console.error("ndi", e);
      } finally {
        busy.current = false;
      }
    };
    void draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide, theme, bgKind, bgUrl, on, prefs.full, prefs.lower]);

  if (!on) return null;
  // Offscreen at full size; container units in slides.css scale from this box.
  const box: CSSProperties = { position: "relative", width: W, height: H, overflow: "hidden" };
  return (
    <div aria-hidden style={{ position: "fixed", left: -4 * W, top: 0, pointerEvents: "none" }}>
      {prefs.full && (
        <div ref={fullRef} style={box}>
          <SlideView slide={!slide || slide.kind === "video" ? BLANK : slide} theme={fullTheme} still />
        </div>
      )}
      {prefs.lower && (
        <div ref={lowerRef} style={box}>
          <LowerThird slide={slide} theme={theme} />
        </div>
      )}
    </div>
  );
}
