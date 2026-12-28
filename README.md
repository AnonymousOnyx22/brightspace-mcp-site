# brightspacemcp.com

Static site for the free, open source student MCP servers, plus the optional Pro pages.

- All 14 local MCP servers are free. `/more-mcps/` is the hub.
- `/pro/` offers one-time passes: $9 CAD Semester Pass (4 months) and $19 CAD Full-Year Pass (12 months).
- Without Stripe settings, `/api/checkout` sends buyers back to `/pro/`, which says checkout is unavailable.
- `netlify/functions/pro.mjs` serves checkout, license checks, pass status and anonymous event counts.

## Tests

```
npm test
```

## Turning Stripe checkout on

Set these in Netlify environment variables, then redeploy:

- `STRIPE_SECRET_KEY`: Stripe secret key (test or live).
- `LICENSE_SECRET`: random string, at least 32 characters, used to sign `bmp_` keys. Don't change it after keys are issued.
- `STRIPE_PRICE_SEMESTER` (optional): Stripe one-time Price id for the $9 CAD Semester Pass. If unset, Checkout creates a $9 CAD line item.
- `STRIPE_PRICE_YEAR` (optional): Stripe one-time Price id for the $19 CAD Full-Year Pass. If unset, Checkout creates a $19 CAD line item.
- `PUBLIC_URL` (optional): defaults to `https://brightspacemcp.com`.
- `STRIPE_PORTAL_CONFIG` (optional): only used for legacy subscription keys.

Checkout uses `mode: "payment"`. `/api/license` returns `active` only while the payment is paid, not refunded, and `now < expiresAt`.

## Cloudflare Pages

`functions/` wraps the same code as `netlify/lib/pro.mjs`. `npm run build` copies the public files to `dist/`.

```
npm run build
npx wrangler@4 pages deploy
```

Set `STRIPE_SECRET_KEY` and `LICENSE_SECRET` as Pages secrets. `LICENSE_SECRET` must be the same value used on Netlify, or keys already sold stop working. `CONTACT_WEBHOOK_URL` (optional) is a Discord webhook that receives contact messages.
