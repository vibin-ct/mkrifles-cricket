import { isUnlocked } from "@/lib/auth";
import { posInt } from "@/lib/validate";
import { driveReady, driveUpload, sessionXlsx } from "@/lib/export";

export async function POST(_req: Request, { params }: { params: Promise<{ sid: string }> }) {
  if (!(await isUnlocked("app")) || !(await isUnlocked("nets"))) return Response.json({ error: "Nets is locked. Unlock and try again." }, { status: 401 });
  if (!driveReady()) return Response.json({ error: "Google Drive isn't set up yet." }, { status: 400 });
  const file = await sessionXlsx(posInt((await params).sid) ?? 0);
  if (!file) return Response.json({ error: "Session not found." }, { status: 404 });
  try {
    const link = await driveUpload(file.name, file.data);
    return Response.json({ ok: true, name: file.name, link });
  } catch (e) {
    // Only our own friendly messages go back to the browser; anything else is logged on the server.
    const m = (e as Error).message ?? "";
    if (!/^(Google|Couldn't)/.test(m)) console.error("Drive upload failed:", e);
    return Response.json({ error: /^(Google|Couldn't)/.test(m) ? m : "Couldn't save to Google Drive." }, { status: 502 });
  }
}
