import { handleUpload } from '@vercel/blob/client';
import { isAuthed } from './_auth.js';

// Issues short-lived upload tokens so the browser can send large videos straight to Blob storage.
// Only a signed-in admin gets a token; Vercel's completion callback is verified by handleUpload itself.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const result = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!(await isAuthed(req))) throw new Error('Please sign in again.');
        if (!/^uploads\/[\w.-]+$/.test(pathname)) throw new Error('Bad file name.');
        return {
          allowedContentTypes: ['video/mp4', 'video/quicktime', 'video/webm', 'image/jpeg', 'image/png', 'image/webp'],
          maximumSizeInBytes: 300 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });
    return res.status(200).json(result);
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Upload failed.' });
  }
}
