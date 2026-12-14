import { checkPassword, hasPassword, sessionCookie, clearCookie, isAuthed, sameOrigin, slow } from './_auth.js';

// GET → { signedIn, hasPassword } · POST {password} → sign in · DELETE → sign out
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.status(200).json({ signedIn: await isAuthed(req), hasPassword: await hasPassword() });
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Forbidden' });

    if (req.method === 'DELETE') {
      res.setHeader('Set-Cookie', clearCookie());
      return res.status(200).json({ signedIn: false });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    if (!(await hasPassword())) return res.status(409).json({ error: 'No password has been created yet. Use your setup link.' });
    if (!(await checkPassword(req.body?.password))) {
      await slow();
      return res.status(401).json({ error: 'Wrong password.' });
    }
    res.setHeader('Set-Cookie', await sessionCookie());
    return res.status(200).json({ signedIn: true });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
