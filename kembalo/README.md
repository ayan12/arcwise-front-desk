# Kembalo
Loyalty cards and comeback reminders for shops with regulars. One app, many shops. Cloudflare Workers + D1.

- `src/core.js` the rules, `src/types.js` starting setup per business type, `src/worker.js` server, `public/a` screens, `schema.sql` database
- Test: `node --test test/kembalo.test.mjs`
- Run locally: put SECRET and ADMIN_PASSWORD in `.dev.vars`, then `wrangler d1 execute kembalo --local --file schema.sql` and `wrangler dev`
- Go live: create the D1 database, put its id in `wrangler.toml`, run `schema.sql` on it, deploy, then add SECRET (24+ random characters) and ADMIN_PASSWORD (10+) in the Cloudflare dashboard. Never change SECRET later: every PIN stops working.
- Shop addresses are printed on counter signs, so slugs never change.
