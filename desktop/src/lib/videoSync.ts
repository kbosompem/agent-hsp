// Who plays a video slide's sound, and the messages that keep it to one
// window. The projector plays picture and sound together, from one player.
// The console plays the sound itself only when there is no projector, or the
// projector was not allowed to, and the projector then follows it, muted.
//
//   projector -> console   video-ready    a video slide is up, who plays it?
//   console -> projector   video-role     you do, from here; or: the console does
//   console -> projector   video-hello    say video-ready again
//   console -> projector   video-control  play, pause, restart
//   projector -> console   video-refused  could not play it with sound
//   whoever has the sound  video-sync     where it is, 4 times a second

import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { logEvent } from "./log";

export type Player = "projector" | "console";
export type VideoAction = "play" | "pause" | "restart";
export type VideoSync = { src: string; t: number; playing: boolean; by: Player };
export type VideoRole = { src: string; sound: Player; t: number; playing: boolean };
export type VideoControl = { src: string; action: VideoAction };

export const SYNC_MS = 250;
/** No word from the projector page this long after a video goes up: the console plays the sound. */
const READY_MS = 3000;

type Current = { src: string; t: number; playing: boolean; by: Player | null; refused: boolean };

export function useVideoSound(slideSrc: string | null, projectorOpen: boolean, onStatus: (s: string) => void) {
  /** The console's own player, silent and empty while the projector has the sound. */
  const el = useRef<HTMLVideoElement>(null);
  const cur = useRef<Current | null>(null);
  const timer = useRef(0);
  const open = useRef(projectorOpen);
  open.current = projectorOpen;
  const status = useRef(onStatus);
  status.current = onStatus;

  function quiet() {
    const v = el.current;
    if (!v?.getAttribute("src")) return;
    v.pause();
    v.removeAttribute("src");
    v.load();
  }

  function playHere(viaApp = false) {
    const v = el.current;
    if (!v) return;
    void v.play().catch((e) => {
      const name = String(e?.name || e);
      if (name === "AbortError") return; // replaced or paused before it started
      if (name === "NotAllowedError" && !viaApp) return void invoke("play_media").catch(() => {});
      status.current("Could not play the video's sound: " + name);
    });
  }

  function role(c: Current) {
    if (c.by) void emit("video-role", { src: c.src, sound: c.by, t: c.t, playing: c.playing } satisfies VideoRole);
  }

  /** The console takes the sound, from where the projector left it. */
  function takeSound(why: string) {
    const c = cur.current;
    const v = el.current;
    if (!c || !v || c.by === "console") return;
    window.clearTimeout(timer.current);
    logEvent("info", "video sound from the console: " + why);
    c.by = "console";
    v.src = c.src;
    v.currentTime = c.t;
    if (c.playing) playHere();
    role(c);
  }

  /** A video is going up (call it before show_slide), or the one showing is shown again. */
  function start(src: string) {
    if (cur.current?.src === src) return control("play");
    quiet();
    window.clearTimeout(timer.current);
    cur.current = { src, t: 0, playing: true, by: null, refused: false };
    if (!open.current) return takeSound("no projector window");
    void emit("video-hello", { src });
    timer.current = window.setTimeout(() => {
      if (cur.current?.src === src && !cur.current.by) takeSound("the projector did not answer");
    }, READY_MS);
  }

  function control(action: VideoAction) {
    const c = cur.current;
    if (!c) return;
    if (action === "restart") c.t = 0;
    c.playing = action !== "pause";
    const v = el.current;
    if (c.by === "console" && v) {
      if (action === "pause") return v.pause();
      if (action === "restart") v.currentTime = 0;
      playHere();
    } else {
      void emit("video-control", { src: c.src, action } satisfies VideoControl);
    }
  }

  useEffect(() => {
    const subs = [
      listen<{ src: string }>("video-ready", (e) => {
        const c = cur.current;
        const v = el.current;
        // Not one of ours yet: start() asks again.
        if (!c || !v || c.src !== e.payload.src) return;
        window.clearTimeout(timer.current);
        if (!c.refused) {
          if (c.by === "console") {
            c.t = v.currentTime;
            c.playing = !v.paused && !v.ended;
            quiet();
          }
          c.by = "projector";
        }
        role(c);
      }),
      listen<{ src: string; error: string }>("video-refused", (e) => {
        const c = cur.current;
        if (!c || c.src !== e.payload.src) return;
        c.refused = true;
        takeSound("the projector could not play it (" + e.payload.error + ")");
      }),
      listen<VideoSync>("video-sync", (e) => {
        const c = cur.current;
        if (!c || c.by !== "projector" || e.payload.by !== "projector" || c.src !== e.payload.src) return;
        c.t = e.payload.t;
        c.playing = e.payload.playing;
      }),
    ];
    const onPlay = () => {
      const c = cur.current;
      if (c?.by === "console" && c.playing && el.current?.paused) playHere(true);
    };
    window.addEventListener("hsp-play", onPlay);
    return () => {
      subs.forEach((u) => void u.then((f) => f()));
      window.removeEventListener("hsp-play", onPlay);
      window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the sound with what is on screen.
  useEffect(() => {
    if (!slideSrc) {
      window.clearTimeout(timer.current);
      cur.current = null;
      quiet();
      return;
    }
    if (cur.current?.src !== slideSrc) start(slideSrc);
    const t = window.setInterval(() => {
      const c = cur.current;
      const v = el.current;
      if (c?.by !== "console" || !v) return;
      void emit("video-sync", { src: c.src, t: v.currentTime, playing: !v.paused && !v.ended, by: "console" } satisfies VideoSync);
    }, SYNC_MS);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideSrc]);

  // The projector window closed under a video: its sound carries on here.
  useEffect(() => {
    if (!projectorOpen) takeSound("the projector window closed");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectorOpen]);

  return { el, start, control };
}
