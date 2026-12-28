import { windowsSetupFile } from "../../netlify/lib/pro.mjs";
import { route } from "../_shared.js";

export const onRequest = route((req) => windowsSetupFile(req), ["GET", "HEAD"]);
