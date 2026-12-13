"use client";

import { useEffect, useRef, useState } from "react";

export type ShareRow = { name: string; attended: number; total: number; pct: number };
type Props = {
  rows: ShareRow[];
  team: string; // "1st XI" or "All teams"
  period: string; // "This year · 1 Jan – 11 Dec 2026"
  asOf: string; // "Fri 11 Dec 2026"
  fileDate: string; // "2026-12-11"
  held: number; // sessions held in the period
};

// Same colours and thresholds as the chart on screen.
const GREEN = "#14532D";
const ORANGE = "#F5820B";
const RED = "#D92D20";
const tone = (pct: number) => (pct < 30 ? RED : pct < 60 ? ORANGE : GREEN);
const MAX_BYTES = 1_000_000;
const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

/**
 * "Share to WhatsApp" for Attendance by player. Draws a clean report image (club logo, team, dates,
 * today's date, every player's bar and %) and opens the phone's share sheet, where WhatsApp is one tap.
 * The image is drawn ahead of time, so the tap opens the share sheet straight away (iPhone requires
 * that). Computers without file sharing download the image and open WhatsApp with the message ready.
 */
export default function AttendanceShare(props: Props) {
  const file = useRef<File | null>(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");
  const key = JSON.stringify(props);

  useEffect(() => {
    let live = true;
    setReady(false);
    drawReport(props).then((blob) => {
      if (!live || !blob) return;
      file.current = new File([blob], `mk-rifles-nets-attendance-${props.fileDate}.jpg`, { type: "image/jpeg" });
      setReady(true);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const text = `MK Rifles CC · Nets attendance · ${props.team}\n${props.period} · ${props.held} ${props.held === 1 ? "session" : "sessions"} held\nAs of ${props.asOf}`;

  async function share() {
    const f = file.current;
    if (!f) return;
    setNote("");
    if (navigator.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f], text });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setNote("Couldn't open sharing. Try again.");
      }
      return;
    }
    // No file sharing (most computers): save the image, then open WhatsApp with the message.
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    setNote("Image saved. Attach it in WhatsApp.");
  }

  return (
    <div className="-mt-1.5 flex items-center justify-end gap-3">
      {note && <p className="min-w-0 flex-1 text-[13px] leading-tight text-club-muted">{note}</p>}
      <button
        type="button"
        onClick={share}
        disabled={!ready || props.rows.length === 0}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#25D366]/40 bg-[#f7f9f8]/80 dark:bg-[rgba(255,255,255,.06)] dark:text-[#4BD98A] pl-3 pr-3.5 text-[14px] font-semibold text-[#128C4A] shadow-sm transition active:scale-[.97] disabled:opacity-50"
      >
        <WhatsAppIcon />
        {ready ? "Share to WhatsApp" : "Preparing…"}
      </button>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#25D366]" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4 5.2 5.2 0 0 0 3.2.7 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

/* ---------------- the report image ---------------- */

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function fit(c: CanvasRenderingContext2D, s: string, max: number) {
  if (c.measureText(s).width <= max) return s;
  while (s.length > 1 && c.measureText(s + "…").width > max) s = s.slice(0, -1);
  return s + "…";
}

async function drawReport({ rows, team, period, asOf, held }: Props): Promise<Blob | null> {
  const W = 1080;
  const PAD = 56;
  const HEAD = 360;
  const ROW = 84;
  const FOOT = 84;
  const H = HEAD + Math.max(1, rows.length) * ROW + 70 + FOOT;

  // Drawn at twice the size (2160 px wide) so text stays sharp in WhatsApp HD and when zoomed.
  const S = 2;
  const cv = document.createElement("canvas");
  cv.width = W * S;
  cv.height = H * S;
  const c = cv.getContext("2d");
  if (!c) return null;
  c.scale(S, S);
  c.imageSmoothingQuality = "high";

  // Background: the app's sage with a soft green wash.
  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#E4ECE6");
  bg.addColorStop(1, "#D3DED6");
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 700);
  glow.addColorStop(0, "rgba(62,132,94,0.28)");
  glow.addColorStop(1, "rgba(62,132,94,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);

  // Header: logo, title, team, dates.
  const logo = await loadImage("/icons/splash-logo.png");
  if (logo) c.drawImage(logo, PAD, 44, 150, 133);
  const tx = PAD + 178;
  c.fillStyle = "#4A5A50";
  c.font = `600 26px ${FONT}`;
  c.fillText("MK RIFLES CRICKET CLUB", tx, 82);
  c.fillStyle = "#10231A";
  c.font = `700 56px ${FONT}`;
  c.fillText("Nets attendance", tx, 146);
  c.fillStyle = GREEN;
  c.font = `600 32px ${FONT}`;
  c.fillText(fit(c, team, W - tx - PAD), tx, 192);

  // "As of" date chip, then the period and sessions held.
  c.font = `600 26px ${FONT}`;
  const chip = `As of ${asOf}`;
  const cw = c.measureText(chip).width + 40;
  roundRect(c, PAD, 220, cw, 50, 25);
  c.fillStyle = GREEN;
  c.fill();
  c.fillStyle = "#FFFFFF";
  c.fillText(chip, PAD + 20, 254);
  c.fillStyle = "#4A5A50";
  c.font = `500 26px ${FONT}`;
  c.fillText(fit(c, `${period} · ${held} ${held === 1 ? "session" : "sessions"} held`, W - PAD * 2 - cw - 24), PAD + cw + 24, 254);

  // Card with the players.
  const cardY = 296;
  const cardH = Math.max(1, rows.length) * ROW + 110;
  c.save();
  c.shadowColor = "rgba(16,35,26,0.12)";
  c.shadowBlur = 30;
  c.shadowOffsetY = 8;
  roundRect(c, PAD - 16, cardY, W - (PAD - 16) * 2, cardH, 28);
  c.fillStyle = "rgba(247,249,247,0.95)";
  c.fill();
  c.restore();

  // Colour key.
  const key = [
    { t: "Regular 60%+", col: GREEN },
    { t: "Occasional 30–59%", col: ORANGE },
    { t: "Rare under 30%", col: RED },
  ];
  c.font = `600 22px ${FONT}`;
  let kx = PAD + 8;
  for (const k of key) {
    c.fillStyle = k.col;
    c.beginPath();
    c.arc(kx + 9, cardY + 46, 9, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#4A5A50";
    c.fillText(k.t, kx + 26, cardY + 54);
    kx += c.measureText(k.t).width + 62;
  }

  // One row per player: name and "came/held · %" above a coloured bar.
  const left = PAD + 8;
  const right = W - PAD - 8;
  let y = cardY + 100;
  if (!rows.length) {
    c.fillStyle = "#4A5A50";
    c.font = `500 28px ${FONT}`;
    c.fillText("No sessions held in these dates yet.", left, y + 30);
  }
  for (const r of rows) {
    const col = tone(r.pct);
    c.font = `700 28px ${FONT}`;
    const pctText = `${r.pct}%`;
    const pw = c.measureText(pctText).width;
    c.font = `500 26px ${FONT}`;
    const came = `${r.attended}/${r.total}  `;
    const cwid = c.measureText(came).width;
    c.fillStyle = "#4A5A50";
    c.fillText(came, right - pw - cwid, y + 26);
    c.fillStyle = col;
    c.font = `700 28px ${FONT}`;
    c.fillText(pctText, right - pw, y + 26);
    c.fillStyle = "#10231A";
    c.font = `600 28px ${FONT}`;
    c.fillText(fit(c, r.name, right - left - pw - cwid - 24), left, y + 26);
    // Bar
    roundRect(c, left, y + 44, right - left, 16, 8);
    c.fillStyle = "rgba(20,83,45,0.10)";
    c.fill();
    if (r.pct > 0) {
      roundRect(c, left, y + 44, Math.max(16, ((right - left) * Math.min(100, r.pct)) / 100), 16, 8);
      c.fillStyle = col;
      c.fill();
    }
    y += ROW;
  }

  // Footer
  c.fillStyle = "#4A5A50";
  c.font = `500 22px ${FONT}`;
  c.fillText("Attendance % = sessions attended ÷ sessions held. Upcoming sessions are not counted.", PAD, H - 44);

  // JPEG keeps it small; step the quality down only if needed to stay around 1 MB.
  const jpeg = (q: number) => new Promise<Blob | null>((ok) => cv.toBlob((b) => ok(b), "image/jpeg", q));
  let blob: Blob | null = null;
  for (const q of [0.92, 0.88, 0.84, 0.8, 0.75]) {
    blob = await jpeg(q);
    if (!blob || blob.size <= MAX_BYTES) break;
  }
  return blob;
}
