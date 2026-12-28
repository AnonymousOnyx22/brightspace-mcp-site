import { activatePage } from "../../netlify/lib/pro.mjs";
import { route } from "../_shared.js";

export const onRequest = route((req) => activatePage(req), ["GET", "HEAD"]);
