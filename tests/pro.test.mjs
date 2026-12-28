import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.LICENSE_SECRET = "test-secret-test-secret-test-secret-0123";
process.env.STRIPE_SECRET_KEY = "sk_test_x";
process.env.PUBLIC_URL = "https://brightspacemcp.com";
delete process.env.STRIPE_PRICE_SEMESTER;
delete process.env.STRIPE_PRICE_YEAR;

const lib = await import("../netlify/lib/pro.mjs");
const { licenseKeyFor, licenseKeyForSession, subscriptionFromKey, parseKey, addMonths, PLANS } = lib;
const handler = (await import("../netlify/functions/pro.mjs")).default;

let stripe;
beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.LICENSE_SECRET = "test-secret-test-secret-test-secret-0123";
  stripe = { calls: [], responses: {} };
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace("/v1/", "") + (u.search || "");
    stripe.calls.push({ path, method: init.method, body: init.body?.toString() });
    const key = `${init.method} ${path}`;
    const bare = `${init.method} ${u.pathname.replace("/v1/", "")}`;
    const [status, body] = stripe.responses[key] ?? stripe.responses[bare] ?? [404, { error: { message: "No such thing" } }];
    return new Response(JSON.stringify(body), { status });
  };
});

afterEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
});

const post = (path, body, type = "application/json") =>
  handler(new Request(`https://brightspacemcp.com${path}`, {
    method: "POST",
    headers: { "content-type": type },
    body: type === "application/json" ? JSON.stringify(body) : new URLSearchParams(body).toString(),
  }));

const paidSession = (plan, created) => ({
  status: "complete",
  payment_status: "paid",
  created,
  metadata: { plan },
  amount_total: PLANS[plan].amount,
  payment_intent: "pi_123",
});

test("pass keys round-trip, match the Pro client pattern, and reject tampering", () => {
  const key = licenseKeyForSession("cs_test_a1B2_c3");
  assert.match(key, /^bmp_[A-Za-z0-9]+_[A-Za-z0-9_-]{16,}$/);
  assert.deepEqual(parseKey(key), { kind: "pass", sessionId: "cs_test_a1B2_c3" });
  assert.equal(parseKey(key.slice(0, -2) + "zz"), null);
  assert.equal(parseKey("bmp_x_short"), null);
  assert.equal(parseKey(undefined), null);
});

test("legacy subscription keys still parse", () => {
  const key = licenseKeyFor("sub_1ABCdef");
  assert.match(key, /^bmp_1ABCdef_[A-Za-z0-9_-]{24}$/);
  assert.equal(subscriptionFromKey(key), "sub_1ABCdef");
  assert.equal(subscriptionFromKey(key.replace("1ABCdef", "1ABCdeg")), null);
});

test("addMonths adds calendar months and clamps month ends", () => {
  const jan31 = Date.UTC(2026, 0, 31, 12) / 1000;
  assert.equal(new Date(addMonths(jan31, 1) * 1000).toISOString(), "2026-02-28T12:00:00.000Z");
  const oct15 = Date.UTC(2026, 9, 15) / 1000;
  assert.equal(new Date(addMonths(oct15, 4) * 1000).toISOString(), "2027-02-15T00:00:00.000Z");
  assert.equal(new Date(addMonths(oct15, 12) * 1000).toISOString(), "2027-10-15T00:00:00.000Z");
});

test("checkout creates a one-time payment session for the chosen pass", async () => {
  stripe.responses["POST checkout/sessions"] = [200, { url: "https://checkout.stripe.com/c/pay/cs_1" }];
  const res = await post("/api/checkout", { plan: "year" }, "form");
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "https://checkout.stripe.com/c/pay/cs_1");
  const body = new URLSearchParams(stripe.calls[0].body);
  assert.equal(body.get("mode"), "payment");
  assert.equal(body.get("metadata[plan]"), "year");
  assert.equal(body.get("line_items[0][price_data][currency]"), "cad");
  assert.equal(body.get("line_items[0][price_data][unit_amount]"), "1900");
  assert.equal(body.get("success_url"), "https://brightspacemcp.com/pro/activate?session_id={CHECKOUT_SESSION_ID}");
  assert.equal(body.get("subscription_data[trial_period_days]"), null);

  await post("/api/checkout", { plan: "semester" });
  const sem = new URLSearchParams(stripe.calls[1].body);
  assert.equal(sem.get("line_items[0][price_data][unit_amount]"), "900");
  assert.equal(sem.get("mode"), "payment");
});

test("checkout uses configured Stripe price ids when present", async () => {
  process.env.STRIPE_PRICE_SEMESTER = "price_sem";
  stripe.responses["POST checkout/sessions"] = [200, { url: "https://checkout.stripe.com/c/pay/cs_2" }];
  await post("/api/checkout", {});
  delete process.env.STRIPE_PRICE_SEMESTER;
  const body = new URLSearchParams(stripe.calls[0].body);
  assert.equal(body.get("line_items[0][price]"), "price_sem");
  assert.equal(body.get("metadata[plan]"), "semester");
});

test("without Stripe, checkout sends buyers back to the passes", async () => {
  delete process.env.STRIPE_SECRET_KEY;
  const res = await post("/api/checkout", { plan: "year" });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "https://brightspacemcp.com/pro/?checkout=unavailable#passes");
  assert.equal(stripe.calls.length, 0);
  const status = await (await handler(new Request("https://brightspacemcp.com/api/pro-status"))).json();
  assert.equal(status.checkoutEnabled, false);
  assert.equal(status.mode, "waitlist");
});

test("pro-status reports checkout when Stripe is configured", async () => {
  const status = await (await handler(new Request("https://brightspacemcp.com/api/pro-status"))).json();
  assert.equal(status.checkoutEnabled, true);
  assert.deepEqual(status.plans.map((p) => [p.id, p.amount, p.months]), [["semester", 900, 4], ["year", 1900, 12]]);
});

test("activation page shows the pass key only for a paid checkout", async () => {
  const created = Math.floor(Date.now() / 1000) - 60;
  stripe.responses["GET checkout/sessions/cs_done"] = [200, paidSession("semester", created)];
  stripe.responses["GET checkout/sessions/cs_open"] = [200, { status: "open", payment_status: "unpaid" }];
  const ok = await handler(new Request("https://brightspacemcp.com/pro/activate?session_id=cs_done"));
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.ok(html.includes(licenseKeyForSession("cs_done")));
  assert.ok(html.includes("Semester Pass"));
  assert.ok(html.includes(`https://brightspacemcp.com/pro/brightspace-mcp-pro.tgz setup --key ${licenseKeyForSession("cs_done")}`));
  assert.equal((await handler(new Request("https://brightspacemcp.com/pro/activate?session_id=cs_open"))).status, 402);
  assert.equal((await handler(new Request("https://brightspacemcp.com/pro/activate?session_id=<script>"))).status, 400);
});

test("license check is active until expiresAt, then expired", async () => {
  const now = Math.floor(Date.now() / 1000);
  const created = now - 30 * 86400;
  stripe.responses["GET checkout/sessions/cs_sem"] = [200, paidSession("semester", created)];
  stripe.responses["GET payment_intents/pi_123?expand[]=latest_charge"] = [200, { latest_charge: { refunded: false, disputed: false } }];
  const key = licenseKeyForSession("cs_sem");
  const res = await post("/api/license", { key });
  const body = await res.json();
  assert.equal(body.active, true);
  assert.equal(body.status, "active");
  assert.equal(body.plan, "semester");
  assert.equal(body.expiresAt, addMonths(created, 4));
  assert.equal(body.periodEnd, body.expiresAt);

  const old = now - 200 * 86400;
  stripe.responses["GET checkout/sessions/cs_sem"] = [200, paidSession("semester", old)];
  const expired = await (await post("/api/license", { key })).json();
  assert.equal(expired.active, false);
  assert.equal(expired.status, "expired");

  stripe.responses["GET checkout/sessions/cs_sem"] = [200, paidSession("year", old)];
  const year = await (await post("/api/license", { key })).json();
  assert.equal(year.active, true);
  assert.equal(year.expiresAt, addMonths(old, 12));
});

test("refunded passes are inactive, and forged keys never reach Stripe", async () => {
  const created = Math.floor(Date.now() / 1000) - 60;
  stripe.responses["GET checkout/sessions/cs_ref"] = [200, paidSession("semester", created)];
  stripe.responses["GET payment_intents/pi_123?expand[]=latest_charge"] = [200, { latest_charge: { refunded: true } }];
  const body = await (await post("/api/license", { key: licenseKeyForSession("cs_ref") })).json();
  assert.equal(body.active, false);
  assert.equal(body.status, "refunded");

  const before = stripe.calls.length;
  const forged = await post("/api/license", { key: "bmp_9Zz_AAAAAAAAAAAAAAAAAAAAAAAA" });
  assert.equal(forged.status, 404);
  assert.equal(stripe.calls.length, before);
});

test("legacy subscription license checks still work", async () => {
  stripe.responses["GET subscriptions/sub_9Zz"] = [200, { status: "active", current_period_end: 1790000000, customer: "cus_1" }];
  const res = await post("/api/license", { key: licenseKeyFor("sub_9Zz") });
  assert.deepEqual(await res.json(), { active: true, status: "active", periodEnd: 1790000000, legacy: true });
});

test("manage shows a one-time pass instead of a billing portal", async () => {
  const created = Math.floor(Date.now() / 1000) - 60;
  stripe.responses["GET checkout/sessions/cs_done"] = [200, paidSession("year", created)];
  const res = await post("/api/manage", { key: licenseKeyForSession("cs_done") }, "form");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes("Full-Year Pass"));
  assert.ok(!stripe.calls.some((c) => c.path.startsWith("billing_portal")));
  assert.equal((await post("/api/manage", { key: "nope" })).status, 400);
});

test("only POST is accepted on the API", async () => {
  assert.equal((await handler(new Request("https://brightspacemcp.com/api/license"))).status, 405);
});

test("analytics accepts known events and ignores the rest", async () => {
  const ok = await handler(new Request("https://brightspacemcp.com/api/event", { method: "POST", body: JSON.stringify({ event: "page_view", path: "/pro/?email=a@b.c" }) }));
  assert.equal(ok.status, 204);
  const bad = await handler(new Request("https://brightspacemcp.com/api/event", { method: "POST", body: "not json" }));
  assert.equal(bad.status, 204);
});

test("site copy, redirects and waitlist form", () => {
  const toml = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");
  assert.doesNotMatch(toml, /from = "\/pro"/);
  assert.doesNotMatch(toml, /from = "\/api\/\*"/);
  const pro = readFileSync(new URL("../pro/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(pro, /waitlist"|data-netlify/);
  assert.match(pro, /\$9 CAD/);
  assert.match(pro, /\$19 CAD/);
  assert.doesNotMatch(pro, /\$4 CAD/);
  assert.match(pro, /Discord, ntfy or email/);
  assert.doesNotMatch(pro, /early access|24\/7|hosted live calendar/i);
  const more = readFileSync(new URL("../more-mcps/index.html", import.meta.url), "utf8");
  assert.equal((more.match(/class="card"/g) || []).length, 14);
  assert.match(more, /100% free, open source and read-only/);
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /href="\/pro\/"/);
  assert.match(home, /analytics\.js/);
});

test("home page leads as the unified Student MCP hub", () => {
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(home, /<title>Student MCP:/);
  assert.match(home, /<\/span>Student MCP<\/a>/);
  assert.doesNotMatch(home, /<h1[^>]*>Brightspace MCP/);
  for (const lms of ["Brightspace", "Canvas", "Moodle", "Google Classroom"]) assert.ok(home.includes(lms), lms);
  for (const id of ["brightspace", "canvas", "moodle", "classroom"]) {
    assert.ok(home.includes(`data-lms="${id}"`), `tab ${id}`);
    assert.ok(home.includes(`data-lms-panel="${id}"`), `panel ${id}`);
  }
  assert.match(home, /npx -y brightspace-d2l-mcp setup/);
  assert.match(home, /npx -y canvas-lms-student-mcp setup/);
  for (const pkg of ["gpa-calculator-mcp", "student-citations-mcp", "study-planner-mcp", "paper-finder-student-mcp", "syllabus-calendar-mcp", "bibtex-reference-manager-mcp", "open-textbook-finder-mcp", "stem-calc-student-mcp", "essay-stats-mcp", "job-tracker-student-mcp"]) {
    assert.ok(home.includes(pkg), pkg);
  }
  assert.match(home, /\$9 CAD/);
  assert.match(home, /\$19 CAD/);
  assert.match(home, /href="\/brightspace-mcp\/"/);
  assert.match(home, /href="\/schools\/"/);
  const js = readFileSync(new URL("../site.js", import.meta.url), "utf8");
  assert.match(js, /data-lms-picker/);
});

test("Brightspace deep-dive and school pages still exist", () => {
  for (const f of ["../brightspace-mcp/index.html", "../schools/index.html", "../schools/waterloo/index.html"]) {
    assert.ok(readFileSync(new URL(f, import.meta.url), "utf8").includes("Brightspace"), f);
  }
});

test("every Pro package file that installers download is on the site", async () => {
  const fs = await import("node:fs");
  const file = (name) => new URL(`../pro/${name}`, import.meta.url);
  const { version } = JSON.parse(fs.readFileSync(file("version.json"), "utf8"));
  const latest = fs.readFileSync(file("brightspace-mcp-pro.tgz"));
  assert.ok(latest.length > 50_000);
  assert.ok(latest.equals(fs.readFileSync(file(`brightspace-mcp-pro-${version}.tgz`))));
});

test("Cloudflare routes read context.env, and the contact form never hides a failed send", async () => {
  const { onRequest: status } = await import("../functions/api/pro-status.js");
  const { onRequest: send } = await import("../functions/api/contact.js");
  const on = { STRIPE_SECRET_KEY: "sk_test_x", LICENSE_SECRET: "y".repeat(32) };
  const get = () => new Request("https://brightspacemcp.com/api/pro-status");
  assert.equal((await (await status({ request: get(), env: on })).json()).checkoutEnabled, true);
  const form = (fields) => new Request("https://brightspacemcp.com/api/contact", { method: "POST", body: new URLSearchParams(fields) });
  const failed = await send({ request: form({ email: "a@b.co", message: "<b>hi</b>" }), env: {} });
  assert.equal(failed.status, 502);
  const html = await failed.text();
  assert.ok(html.includes("was not sent") && html.includes("&lt;b&gt;hi") && !html.includes("<b>hi</b>"));
  assert.equal((await send({ request: form({ email: "nope", message: "hi" }), env: {} })).status, 400);
  assert.equal((await send({ request: new Request("https://brightspacemcp.com/api/contact"), env: {} })).status, 405);
  (await import("../netlify/lib/pro.mjs")).useEnv(undefined);
});
