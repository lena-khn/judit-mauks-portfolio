# Judit Mauks: UGC portfolio

Portfolio site for UGC creator Judit Mauks, with a custom admin panel so the content can be updated without touching code.

**Live site:** https://judit-mauks.vercel.app

## What's in it

- **Portfolio**: highlighted videos, creative process, services and contact
- **Admin panel**: edit videos, text, photos and contact details, protected by a password
- **Safe fallback**: if nothing has been saved in the admin, the original content is shown

## Built with

HTML, CSS and vanilla JavaScript, with Vercel functions and Vercel Blob for content and uploads.

## How it's organised

- `index.html`, `css/`, `js/`, `media/`: the site. `js/content.js` applies content saved from the admin
- `content.default.json`: the original content, used as the starting point in the admin
- `admin/`: the admin panel
- `api/`: Vercel functions for sign-in, saving content and upload tokens. They need `BLOB_READ_WRITE_TOKEN`, which Vercel sets
- `scripts/make-setup-link.mjs`: creates a one-time link to set or reset the admin password:
  `node --env-file=.env.local scripts/make-setup-link.mjs link.txt`

Deploy with `npx vercel deploy --prod` from this folder.
