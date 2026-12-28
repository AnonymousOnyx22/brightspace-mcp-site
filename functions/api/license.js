import { license } from "../../netlify/lib/pro.mjs";
import { route } from "../_shared.js";

export const onRequest = route((req) => license(req), ["POST"]);
