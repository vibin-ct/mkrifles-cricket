import { isUnlocked } from "@/lib/auth";
import { posInt } from "@/lib/validate";
import { sessionXlsx, XLSX } from "@/lib/export";

export async function GET(_req: Request, { params }: { params: Promise<{ sid: string }> }) {
  if (!(await isUnlocked("app")) || !(await isUnlocked("nets"))) return new Response("Locked", { status: 401 });
  const file = await sessionXlsx(posInt((await params).sid) ?? 0);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": XLSX,
      "Content-Disposition": `attachment; filename="${file.name}"`,
      "Cache-Control": "no-store",
    },
  });
}
