# Judit Mauks — UGC portfolio

Live site: https://judit-mauks.vercel.app · Admin: https://judit-mauks.vercel.app/admin

Static site (HTML/CSS/vanilla JS) with a small admin panel, hosted on Vercel.

- `index.html`, `css/`, `js/`, `media/` — the site. `js/content.js` applies content saved from the admin; with nothing saved, the HTML is shown as is.
- `content.default.json` — the site's original content, used as the starting point in the admin.
- `admin/` — the admin panel (videos, texts, photos, contact, password).
- `api/` — Vercel functions: sign-in, saving content, upload tokens. Content and uploads are stored in Vercel Blob (`BLOB_READ_WRITE_TOKEN`, set by Vercel).
- `scripts/make-setup-link.mjs` — creates a one-time link to set or reset the admin password:
  `node --env-file=.env.local scripts/make-setup-link.mjs link.txt`

Deploy: `npx vercel deploy --prod` from this folder.
