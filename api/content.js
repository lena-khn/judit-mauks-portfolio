import { put, head, BlobNotFoundError } from '@vercel/blob';
import { isAuthed, sameOrigin } from './_auth.js';

const PATH = 'content.json';

// one quick retry smooths over brief network hiccups
const fetchText = async (url) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(`blob ${r.status}`);
      return await r.text();
    } catch (e) { if (i >= 1) throw e; await new Promise((ok) => setTimeout(ok, 400)); }
  }
};

// GET → the saved site content (404 until the first save) · PUT → save new content (signed in only)
export default async function handler(req, res) {
  if (req.method === 'GET') {
    let meta;
    try {
      meta = await head(PATH);
    } catch (e) {
      if (e instanceof BlobNotFoundError) {
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=10');
        return res.status(404).json({ error: 'No saved content yet' });
      }
      console.error(e);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: 'Storage is not reachable right now.' });
    }
    try {
      // cache-bust with the upload time so a fresh save shows straight away
      const text = await fetchText(`${meta.url}?v=${Date.now()}`); // always ask storage for the newest copy
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=10, stale-while-revalidate=60');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).send(text);
    } catch (e) {
      console.error(e);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: 'Storage is not reachable right now.' });
    }
  }

  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' });
  if (!(await isAuthed(req))) return res.status(401).json({ error: 'Please sign in again.' });

  const c = req.body;
  if (!c || typeof c !== 'object' || Array.isArray(c) || !Array.isArray(c.videos) || typeof c.texts !== 'object') {
    return res.status(400).json({ error: 'That doesn’t look like site content.' });
  }
  const savedAt = new Date().toISOString();
  const json = JSON.stringify({ ...c, savedAt });
  if (json.length > 300_000) return res.status(413).json({ error: 'Content is too large.' });

  const opts = { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 };
  await put(PATH, json, opts);
  // keep every saved version, so an earlier one can be restored if something goes wrong
  await put(`backups/content-${Date.now()}.json`, json, { ...opts, allowOverwrite: false });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ ok: true, savedAt });
}
