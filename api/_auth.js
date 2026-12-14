// Shared sign-in helpers. Files starting with "_" are not exposed as routes by Vercel.
//
// Judit's password is never stored: only a salted scrypt hash, kept in Blob storage under
// auth/admin-<random>.json (a random, unlisted address). The very first password is set
// through a one-time setup link (auth/setup-<random>.json holds the link's hash).
import { createHmac, createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { put, list, del } from '@vercel/blob';

const scrypt = promisify(scryptCb);
const COOKIE = 'jm_admin';
const MAX_AGE = 60 * 60 * 24 * 14; // stay signed in for 14 days
const SETUP_TTL = 1000 * 60 * 60 * 24 * 14; // setup links work for 14 days
export const MIN_PASSWORD = 10;

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

/* ---------- reading the stored records (cached briefly per server instance) ---------- */
let cache = { at: 0, admin: null, setup: null, adminBlobs: [], setupBlobs: [] };
const newest = (blobs, prefix) => blobs.filter((b) => b.pathname.startsWith(prefix))
  .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
const readJSON = async (blob) => {
  if (!blob) return null;
  const url = `${blob.url}?v=${new Date(blob.uploadedAt).getTime()}`;
  for (let i = 0; ; i++) { // one quick retry smooths over brief network hiccups
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(`blob ${r.status}`);
      return await r.json();
    } catch (e) { if (i >= 1) throw e; await new Promise((ok) => setTimeout(ok, 400)); }
  }
};
const load = async (fresh = false) => {
  if (!fresh && Date.now() - cache.at < 30_000) return cache;
  const { blobs } = await list({ prefix: 'auth/' });
  const adminBlobs = newest(blobs, 'auth/admin-');
  const setupBlobs = newest(blobs, 'auth/setup-');
  cache = { at: Date.now(), admin: await readJSON(adminBlobs[0]), setup: await readJSON(setupBlobs[0]), adminBlobs, setupBlobs };
  return cache;
};
export const hasPassword = async () => Boolean((await load()).admin?.hash);

/* ---------- password hashing ---------- */
const hashPassword = async (password, salt = randomBytes(16).toString('hex')) =>
  ({ salt, hash: (await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 })).toString('hex') });

export const checkPassword = async (password) => {
  const { admin } = await load(true);
  if (!admin?.hash || typeof password !== 'string' || !password) return false;
  const { hash } = await hashPassword(password, admin.salt);
  return safeEqual(hash, admin.hash);
};

export const savePassword = async (password) => {
  const old = (await load(true)).adminBlobs;
  const rec = { ...(await hashPassword(password)), updatedAt: new Date().toISOString() };
  await put('auth/admin.json', JSON.stringify(rec), { access: 'public', addRandomSuffix: true, contentType: 'application/json', cacheControlMaxAge: 60 });
  if (old.length) await del(old.map((b) => b.url)); // drop the old hash
  cache.at = 0;
  return rec;
};

/* ---------- one-time setup links ---------- */
export const setupTokenValid = async (token) => {
  if (typeof token !== 'string' || token.length < 32) return false;
  const { setup } = await load(true);
  if (!setup?.hash || Date.now() - new Date(setup.createdAt).getTime() > SETUP_TTL) return false;
  return safeEqual(sha256(token), setup.hash);
};
export const useUpSetupLinks = async () => {
  const { setupBlobs } = await load(true);
  if (setupBlobs.length) await del(setupBlobs.map((b) => b.url));
  cache.at = 0;
};

/* ---------- session cookie ---------- */
// signed with the stored password hash, so changing the password signs out every other device
const sign = (value, admin) => createHmac('sha256', `jm-admin:${admin.hash}:${process.env.BLOB_READ_WRITE_TOKEN || ''}`).update(value).digest('base64url');

export const sessionCookie = async () => {
  const { admin } = await load(true);
  const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE);
  return `${COOKIE}=${exp}.${sign(exp, admin)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
};
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export const isAuthed = async (req) => {
  try {
    const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
    if (!raw) return false;
    const [exp, sig] = raw.slice(COOKIE.length + 1).split('.');
    if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
    const { admin } = await load();
    if (admin?.hash && safeEqual(sig, sign(exp, admin))) return true;
    // the password may have just changed on another server instance: check again with fresh data
    if (Date.now() - cache.at < 5_000) return false;
    const fresh = await load(true);
    return Boolean(fresh.admin?.hash) && safeEqual(sig, sign(exp, fresh.admin));
  } catch { return false; }
};

// blocks cross-site requests: they must come from this site's own pages
export const sameOrigin = (req) => {
  const origin = req.headers.origin;
  return !origin || origin === `https://${req.headers.host}` || origin === `http://${req.headers.host}`;
};

export const slow = () => new Promise((r) => setTimeout(r, 700)); // slows down password guessing
