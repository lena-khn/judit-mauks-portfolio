import { MIN_PASSWORD, checkPassword, isAuthed, sameOrigin, savePassword, sessionCookie, setupTokenValid, slow, useUpSetupLinks } from './_auth.js';

// POST { token, check: true }        → is this setup link still valid?
// POST { token, password }           → create the password from a setup link (works once)
// POST { current, password }         → change the password while signed in
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { token, check, current, password } = req.body || {};

    if (token !== undefined) {
      const valid = await setupTokenValid(token);
      if (check) return res.status(200).json({ valid });
      if (!valid) { await slow(); return res.status(403).json({ error: 'This setup link has expired or was already used.' }); }
    } else {
      if (!(await isAuthed(req))) return res.status(401).json({ error: 'Please sign in again.' });
      if (!(await checkPassword(current))) { await slow(); return res.status(401).json({ error: 'Your current password is wrong.' }); }
    }

    if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
      return res.status(400).json({ error: `Use at least ${MIN_PASSWORD} characters.` });
    }
    if (password.length > 200) return res.status(400).json({ error: 'That password is too long.' });

    await savePassword(password);
    if (token !== undefined) await useUpSetupLinks(); // a setup link only works once
    res.setHeader('Set-Cookie', await sessionCookie());
    return res.status(200).json({ ok: true, signedIn: true });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
