import { proStatus } from "../../netlify/lib/pro.mjs";
import { route } from "../_shared.js";

export const onRequest = route(() => proStatus(), ["GET", "HEAD"]);
