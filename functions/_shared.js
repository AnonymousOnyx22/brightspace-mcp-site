// Thin adapter shared by the Cloudflare Pages Functions. Each route reuses the
// same handlers as netlify/functions/pro.mjs, with Cloudflare's context.env
// bound first so STRIPE_SECRET_KEY, LICENSE_SECRET, PUBLIC_URL and the
// STRIPE_PRICE_* ids are read from the Pages project settings.
import { useEnv } from "../netlify/lib/pro.mjs";

export function route(handler, methods) {
  return async (context) => {
    useEnv(context.env);
    const req = context.request;
    if (methods && !methods.includes(req.method)) {
      if (methods.includes("POST") && !methods.includes("GET")) {
        return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
      }
      return new Response("Method not allowed", { status: 405, headers: { allow: methods.join(", ") } });
    }
    return handler(req, context);
  };
}
