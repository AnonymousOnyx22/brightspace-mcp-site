import { event } from "../../netlify/lib/pro.mjs";
import { route } from "../_shared.js";

export const onRequest = route((req) => (req.method === "POST" ? event(req) : new Response(null, { status: 204 })));
