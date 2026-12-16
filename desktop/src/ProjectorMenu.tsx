// The Projector menu in the console header: find the projector window, reload
// or close it, and choose the display it fills. Turns red when the projector
// window is closed, so a lost projector is never silent.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { invoke } from "@tauri-apps/api/core";
import { Projector } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { setNdiPrefs, useNdi } from "./NdiFeed";
import { setPhoneEnabled, usePhone } from "./PhoneFeed";

type Display = { index: number; name: string; width: number; height: number; primary: boolean; projector: boolean };

const run = (cmd: string, args?: Record<string, unknown>) => void invoke(cmd, args).catch((e) => toast.error(String(e)));

export default function ProjectorMenu({ open }: { open: boolean }) {
  const [displays, setDisplays] = useState<Display[]>([]);
  const ndi = useNdi();
  const phone = usePhone();
  const phoneUrl = phone.enabled ? phone.status?.url ?? null : null;
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (!phoneUrl) return setQr("");
    void QRCode.toDataURL(phoneUrl, { margin: 1, width: 160 }).then(setQr).catch(() => setQr(""));
  }, [phoneUrl]);
  const out = (t: "full" | "lower") => ndi.status?.outputs.find((o) => o.target === t);
  const seen = (t: "full" | "lower") => {
    const o = out(t);
    if (!o) return "";
    if (o.error) return "error";
    return o.connections ? o.connections + (o.connections === 1 ? " viewer" : " viewers") : "on";
  };
  return (
    <DropdownMenu onOpenChange={(o) => o && void invoke<Display[]>("list_displays").then(setDisplays).catch(() => setDisplays([]))}>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant={open ? "outline" : "destructive"}
          className={cn("size-9", !open && "animate-pulse")}
          title={open ? "Projector window: find it, reload it, or choose its display (F brings it to the front)" : "The projector window is closed"}
          aria-label={open ? "Projector" : "Projector closed"}
        >
          <Projector />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuItem onSelect={() => run("projector_show")}>
          {open ? "Bring to front" : "Open the projector"} <DropdownMenuShortcut>F</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run("projector_reopen")}>Reload (if it looks stuck)</DropdownMenuItem>
        {open && <DropdownMenuItem onSelect={() => run("projector_close")}>Close</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Fill a display</DropdownMenuLabel>
        {displays.map((d) => (
          <DropdownMenuItem key={d.index} onSelect={() => run("projector_to_display", { index: d.index, name: d.name, fill: true })}>
            <span className="truncate">
              {d.index + 1}. {d.name} · {d.width}×{d.height}
              {d.primary ? " · main screen" : ""}
            </span>
            {d.projector && <DropdownMenuShortcut>projector here</DropdownMenuShortcut>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => run("identify_displays")}>Which display is which? (numbers for 4 s, never over a filled projector)</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Phone view</DropdownMenuLabel>
        <DropdownMenuCheckboxItem checked={phone.enabled} onSelect={(e) => e.preventDefault()} onCheckedChange={(c) => setPhoneEnabled(!!c)}>
          Show what is on the projector on a phone
          {phone.enabled && phone.status?.watching && <DropdownMenuShortcut>watching</DropdownMenuShortcut>}
        </DropdownMenuCheckboxItem>
        {phone.enabled && phone.status?.error && (
          <DropdownMenuLabel className="whitespace-normal text-xs font-normal text-destructive">{phone.status.error}</DropdownMenuLabel>
        )}
        {phoneUrl && (
          <div className="flex items-center gap-3 px-2 py-1.5">
            {qr && <img src={qr} alt="" className="size-24 rounded bg-white" />}
            <div className="text-xs text-muted-foreground">
              Scan with the phone's camera, or open
              <div className="mt-1 select-all font-mono text-sm text-foreground">{phoneUrl}</div>
              on the same Wi-Fi as this computer.
            </div>
          </div>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>NDI® output to vMix, OBS or ProPresenter</DropdownMenuLabel>
        <DropdownMenuCheckboxItem checked={ndi.prefs.full} onSelect={(e) => e.preventDefault()} onCheckedChange={(c) => setNdiPrefs({ full: !!c })}>
          {ndi.prefs.name} Output · the slide as the room sees it
          {ndi.prefs.full && <DropdownMenuShortcut>{seen("full")}</DropdownMenuShortcut>}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={ndi.prefs.lower} onSelect={(e) => e.preventDefault()} onCheckedChange={(c) => setNdiPrefs({ lower: !!c })}>
          {ndi.prefs.name} Lower third · verses over a transparent background
          {ndi.prefs.lower && <DropdownMenuShortcut>{seen("lower")}</DropdownMenuShortcut>}
        </DropdownMenuCheckboxItem>
        {ndi.status && !ndi.status.available && ndi.status.error && (
          <DropdownMenuItem onSelect={() => run("open_url", { url: navigator.platform.startsWith("Win") ? "http://ndi.link/NDIRedistV6" : "http://ndi.link/NDIRedistV6Apple" })}>
            <span className="whitespace-normal text-xs text-destructive">{ndi.status.error}</span>
          </DropdownMenuItem>
        )}
        {(ndi.prefs.full || ndi.prefs.lower) && ndi.status?.available && !ndi.status.ffmpeg && (
          <DropdownMenuLabel className="whitespace-normal text-xs font-normal text-muted-foreground">
            Without ffmpeg a motion background goes out as its still picture.
          </DropdownMenuLabel>
        )}
        <DropdownMenuItem onSelect={() => run("open_url", { url: "https://ndi.video" })}>
          <span className="whitespace-normal text-xs text-muted-foreground">About NDI at ndi.video. NDI® is a registered trademark of Vizrt NDI AB.</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            const here = displays.find((d) => d.primary) ?? displays[0];
            if (here) run("projector_to_display", { index: here.index, name: here.name, fill: false });
          }}
        >
          Bring back as a window on the main screen
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
