import { isUnlocked } from "@/lib/auth";
import { driveReady, driveUpload, sessionXlsx } from "@/lib/export";

export async function POST(_req: Request, { params }: { params: Promise<{ sid: string }> }) {
  if (!(await isUnlocked("app")) || !(await isUnlocked("nets"))) return Response.json({ error: "Nets is locked. Unlock and try again." }, { status: 401 });
  if (!driveReady()) return Response.json({ error: "Google Drive isn't set up yet." }, { status: 400 });
  const file = await sessionXlsx(Number((await params).sid));
  if (!file) return Response.json({ error: "Session not found." }, { status: 404 });
  try {
    const link = await driveUpload(file.name, file.data);
    return Response.json({ ok: true, name: file.name, link });
  } catch (e) {
    return Response.json({ error: (e as Error).message || "Couldn't save to Google Drive." }, { status: 502 });
  }
}
