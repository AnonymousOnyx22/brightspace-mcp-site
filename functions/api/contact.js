// Contact form. Cloudflare Pages has no built-in form storage, so each message goes to
// CONTACT_WEBHOOK_URL (a Discord webhook works). If that is missing or fails, the visitor
// is told it was not sent and gets a prefilled GitHub issue, so nothing is lost silently.
import { env, esc, page, readBody } from "../../netlify/lib/pro.mjs";
import { route } from "../_shared.js";

const TOPICS = ["Bug or question", "Privacy or data deletion", "Something else"];

async function deliver({ email, topic, message }) {
  const url = env("CONTACT_WEBHOOK_URL");
  if (!url) return false;
  try {
    const text = `Contact form: ${topic}\nReply to: ${email}\n\n${message}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function contact(req) {
  const body = await readBody(req);
  if (body.company) return Response.redirect(new URL("/contact/sent/", req.url), 303);
  const email = String(body.email || "").trim();
  const message = String(body.message || "").trim();
  const topic = TOPICS.includes(body.topic) ? body.topic : "Something else";
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !message || message.length > 1500) {
    return page("Check your message", `<div class="hero"><h1>Check your message</h1><p class="lede">Add a valid email and a message of up to 1,500 characters.</p><a class="btn" href="/contact/">Back to contact</a></div>`, 400);
  }
  if (await deliver({ email, topic, message })) return Response.redirect(new URL("/contact/sent/", req.url), 303);
  const issue = `https://github.com/AnonymousOnyx22/brightspace-d2l-mcp/issues/new?title=${encodeURIComponent(topic)}&body=${encodeURIComponent(message)}`;
  return page("Your message was not sent", `<div class="hero"><h1>Your message was not sent</h1><p class="lede">Here is what you wrote, so you can copy it. You can post it as a GitHub issue instead. Issues are public, so leave out your Pro key and anything private.</p><p class="note" style="white-space:pre-wrap">${esc(message)}</p><div class="cta-row"><a class="btn primary" href="${esc(issue)}">Open a GitHub issue</a><a class="btn" href="/contact/">Try again</a></div></div>`, 502);
}

export const onRequest = route(contact, ["POST"]);
