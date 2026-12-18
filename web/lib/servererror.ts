import { recordProblem } from "./activity";
import { MEMBER_COOKIE, readData } from "./session";

/** Note a page or save that failed on the server, with the member who hit it (from their signed cookie). Never throws. */
export async function noteServerError(err: unknown, request: { path: string; headers: NodeJS.Dict<string | string[]> }, routeType: string) {
  try {
    const h = (n: string) => ([] as string[]).concat(request.headers[n] ?? "").join("; ");
    const cookie = new RegExp(`(?:^|;\\s*)${MEMBER_COOKIE}=([^;]+)`).exec(h("cookie"))?.[1];
    const t = await readData(cookie && decodeURIComponent(cookie));
    const e = err as Error;
    await recordProblem({
      kind: routeType === "action" ? "save" : "server",
      address: request.path,
      message: e?.message,
      stack: e?.stack,
      member: typeof t.m === "number" ? t.m : null,
      ua: h("user-agent"),
    });
  } catch (e) {
    console.error("problem not saved:", (e as Error).message);
  }
}
