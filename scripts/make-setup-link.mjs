// Creates a one-time link Judit opens to create (or reset) her admin password.
// Any earlier unused link stops working. The link itself is written to the file given
// as the first argument, so it never has to be printed anywhere.
//   node --env-file=.env.local scripts/make-setup-link.mjs <output-file> [site-url]
import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { put, list, del } from '@vercel/blob';

const [out, site = 'https://judit-mauks.vercel.app'] = process.argv.slice(2);
if (!out) { console.error('Usage: make-setup-link.mjs <output-file> [site-url]'); process.exit(1); }
if (!process.env.BLOB_READ_WRITE_TOKEN) { console.error('BLOB_READ_WRITE_TOKEN is missing'); process.exit(1); }

const { blobs } = await list({ prefix: 'auth/setup-' });
if (blobs.length) await del(blobs.map((b) => b.url));

const token = randomBytes(32).toString('base64url');
const rec = { hash: createHash('sha256').update(token).digest('hex'), createdAt: new Date().toISOString() };
await put('auth/setup.json', JSON.stringify(rec), { access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60 });

writeFileSync(out, `${site.replace(/\/$/, '')}/admin/#setup=${token}\n`);
console.log(`Setup link written (valid 14 days, works once). Replaced ${blobs.length} older link(s).`);
