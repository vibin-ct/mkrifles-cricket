import type { Instrumentation } from "next";

/** Next.js calls this when a page or a save fails on the server. The problem is noted for Admin > Activity. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  // The import sits inside this check so the database code is left out of the edge (middleware) build.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { noteServerError } = await import("./lib/servererror");
    await noteServerError(err, request, context.routeType);
  }
};
