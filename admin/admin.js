/* Admin panel: sign in, edit content, upload media to Vercel Blob, save & publish. */
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const media = (src) => (src && src.startsWith('media/') ? `/${src}` : src || '');
const two = (n) => String(n).padStart(2, '0');

let content = null;      // the working copy being edited
let savedJSON = '';      // what is live right now
let demo = false;        // local preview without the backend: editing works, saving doesn't

/* ---------- small UI helpers ---------- */
let toastTimer = 0;
const toast = (msg) => {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 3600);
};
const dirty = () => JSON.stringify(content) !== savedJSON;
const refreshStatus = () => {
  const s = $('#status'); const d = dirty();
  s.classList.toggle('is-dirty', d);
  s.textContent = demo ? 'Preview mode — saving works on the live site only'
    : d ? 'Unsaved changes' : content.savedAt ? `Live · last saved ${new Date(content.savedAt).toLocaleString()}` : 'Live · showing the original content';
  $('#save').disabled = !d || demo;
  $('#discard').disabled = !d;
};
window.addEventListener('beforeunload', (e) => { if (content && dirty()) { e.preventDefault(); e.returnValue = ''; } });

// read/write a value at a path like "texts.aboutLead" or "steps.2.name"
const getAt = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), content);
const setAt = (path, value) => {
  const keys = path.split('.'); const last = keys.pop();
  keys.reduce((o, k) => o[k], content)[last] = value;
};
const input = (path, label, { area = false, type = 'text', placeholder = '' } = {}) => `
  <label class="field">
    <span class="field__label">${esc(label)}</span>
    ${area ? `<textarea data-path="${path}" rows="2" placeholder="${esc(placeholder)}">${esc(getAt(path))}</textarea>`
           : `<input type="${type}" data-path="${path}" value="${esc(getAt(path))}" placeholder="${esc(placeholder)}">`}
  </label>`;
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-path]');
  if (!el || !content) return;
  setAt(el.dataset.path, el.value);
  refreshStatus();
});

/* ---------- uploads (straight from the browser to Blob storage) ---------- */
let blobClient = null;
const slug = (name) => name.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'file';
const uploadFile = async (file, base, ext, onProgress) => {
  if (demo) throw new Error('Uploading works on the live site only.');
  blobClient ||= await import('./blob-client.js');
  const res = await blobClient.upload(`uploads/${slug(base)}.${ext}`, file, {
    access: 'public',
    handleUploadUrl: '/api/upload',
    onUploadProgress: (p) => onProgress && onProgress(p.percentage),
  });
  return res.url;
};
const extOf = (file) => (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';

// shrink big photos before upload (keeps transparency for the cutout)
const toWebp = async (file, maxSide) => {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.86));
  return { blob, w: cv.width, h: cv.height };
};

// read the length and grab a cover frame from a video file
const inspectVideo = (file) => new Promise((resolve) => {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.src = URL.createObjectURL(file);
  const done = (cover) => { URL.revokeObjectURL(v.src); resolve({ duration: v.duration, cover }); };
  v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); }, { once: true });
  v.addEventListener('seeked', () => {
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(v.videoWidth * scale); cv.height = Math.round(v.videoHeight * scale);
    cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
    cv.toBlob((b) => done(b), 'image/webp', 0.82);
  }, { once: true });
  v.addEventListener('error', () => done(null), { once: true });
});
const fmtDur = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${two(Math.round(s % 60))}` : '');

/* ---------- Videos ---------- */
const renderVideos = () => {
  const list = $('#videos');
  list.innerHTML = content.videos.map((v, i) => `
    <li class="vcard" data-i="${i}">
      <button class="vcard__thumb" type="button" data-act="preview" aria-label="Preview ${esc(v.title)}">
        ${v.poster ? `<img src="${esc(media(v.poster))}" alt="">` : `<video src="${esc(media(v.video))}" muted preload="metadata"></video>`}
      </button>
      <div class="vcard__fields">
        <span class="vcard__n">${two(i + 1)}</span><span></span>
        ${input(`videos.${i}.client`, 'Client / brand', { placeholder: 'e.g. Gerovital' })}
        ${input(`videos.${i}.title`, 'Title', { placeholder: 'e.g. Skincare UGC' })}
        ${input(`videos.${i}.detail`, 'Label in the player', { placeholder: 'e.g. Noura · study startup' })}
        ${input(`videos.${i}.duration`, 'Length', { placeholder: '0:30' })}
      </div>
      <div class="vcard__side">
        <div class="vcard__move">
          <button class="btn btn--small" type="button" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button class="btn btn--small" type="button" data-act="down" ${i === content.videos.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
        </div>
        <label class="btn btn--small">Replace video<input type="file" accept="video/mp4,video/quicktime,video/webm" data-act="replaceVideo" hidden></label>
        <label class="btn btn--small">Replace cover<input type="file" accept="image/*" data-act="replaceCover" hidden></label>
        <button class="btn btn--small btn--danger" type="button" data-act="remove">Remove</button>
      </div>
    </li>`).join('') || '<li class="hint">No videos yet. Add one with the button above.</li>';
};

const busyCard = (li, on) => {
  li.classList.toggle('is-busy', on);
  let bar = $('.progress', li);
  if (on && !bar) { bar = document.createElement('div'); bar.className = 'progress'; bar.innerHTML = '<span></span>'; li.appendChild(bar); }
  if (!on && bar) bar.remove();
  return (pct) => { if (bar) bar.firstElementChild.style.width = `${pct}%`; };
};

const addOrReplaceVideo = async (file, i, li) => {
  if (file.size > 300 * 1024 * 1024) return toast('That video is over 300 MB. Please export a smaller file.');
  const progress = busyCard(li, true);
  try {
    toast('Uploading video…');
    const info = await inspectVideo(file);
    const url = await uploadFile(file, file.name, extOf(file), (p) => progress(p * 0.9));
    let poster = content.videos[i]?.poster || '';
    if (info.cover) poster = await uploadFile(info.cover, `${file.name}-cover`, 'webp', () => progress(95));
    const base = content.videos[i] || { client: '', title: file.name.replace(/\.[^.]+$/, ''), detail: '' };
    content.videos[i] = { ...base, video: url, poster, duration: fmtDur(info.duration) || base.duration || '' };
    toast('Video uploaded. Press “Save & publish” to put it live.');
  } catch (e) {
    toast(e.message || 'Upload failed.');
  } finally {
    busyCard(li, false);
    renderVideos(); refreshStatus();
  }
};

$('#addVideo').addEventListener('change', (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const i = content.videos.length;
  content.videos.push({ client: '', title: file.name.replace(/\.[^.]+$/, ''), detail: '', duration: '', video: '', poster: '' });
  renderVideos();
  const li = $(`.vcard[data-i="${i}"]`);
  addOrReplaceVideo(file, i, li).then(() => {
    // drop the empty row if the upload failed
    if (!content.videos[i]?.video) { content.videos.splice(i, 1); renderVideos(); refreshStatus(); }
  });
});

$('#videos').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  const li = e.target.closest('.vcard');
  if (!btn || !li || btn.tagName === 'INPUT') return;
  const i = Number(li.dataset.i); const v = content.videos;
  const act = btn.dataset.act;
  if (act === 'preview') return window.open(media(v[i].video), '_blank', 'noopener');
  if (act === 'up' && i > 0) [v[i - 1], v[i]] = [v[i], v[i - 1]];
  if (act === 'down' && i < v.length - 1) [v[i + 1], v[i]] = [v[i], v[i + 1]];
  if (act === 'remove') { if (!confirm(`Remove “${v[i].title || 'this video'}” from the site?`)) return; v.splice(i, 1); }
  renderVideos(); refreshStatus();
});
$('#videos').addEventListener('change', async (e) => {
  const el = e.target; const li = el.closest('.vcard');
  if (!li || !el.files || !el.files[0]) return;
  const file = el.files[0]; el.value = '';
  const i = Number(li.dataset.i);
  if (el.dataset.act === 'replaceVideo') return addOrReplaceVideo(file, i, li);
  if (el.dataset.act === 'replaceCover') {
    const progress = busyCard(li, true);
    try {
      const { blob } = await toWebp(file, 1280);
      content.videos[i].poster = await uploadFile(blob, `${file.name}-cover`, 'webp', progress);
      toast('Cover updated. Press “Save & publish” to put it live.');
    } catch (err) { toast(err.message || 'Upload failed.'); }
    busyCard(li, false); renderVideos(); refreshStatus();
  }
});

/* ---------- Texts ---------- */
const renderTexts = () => {
  const t = (k, label, area = true) => input(`texts.${k}`, label, { area });
  $('#texts').innerHTML = `
    <div class="group"><h3>Top of the page</h3>${t('heroTagline', 'Line next to your name on the big photo', false)}</div>
    <div class="group"><h3>Blue intro band</h3>
      ${t('bandRole', 'Small label under your name', false)}${t('bandIntro', 'First paragraph')}${t('bandMore', 'Second paragraph')}</div>
    <div class="group"><h3>About me</h3>
      ${t('aboutLead', 'Big opening line')}${t('aboutP1', 'Paragraph 1')}${t('aboutP2', 'Paragraph 2')}${t('aboutNiches', 'Bold line next to “See work”')}</div>
    <div class="group"><h3>Highlighted works</h3>${t('worksLine', 'Line under the title')}</div>
    <div class="group"><h3>My creative process</h3>
      ${content.steps.map((s, i) => `
        <div class="grid2">
          ${input(`steps.${i}.name`, `Step ${two(i + 1)} name`)}
          ${input(`steps.${i}.aside`, `Step ${two(i + 1)} extra line (optional)`)}
        </div>
        ${input(`steps.${i}.text`, `Step ${two(i + 1)} text`, { area: true })}`).join('<hr style="border:0;border-top:1px solid var(--line);width:100%">')}
      ${t('processNote', 'Note under the steps')}</div>
    <div class="group"><h3>Services</h3>
      ${content.services.map((s, i) => `
        <div class="grid2" style="align-items:end">
          ${input(`services.${i}.name`, `Service ${i + 1}`)}
          <div style="display:flex;gap:.6rem;align-items:end">${input(`services.${i}.note`, 'Note in brackets (optional)')}
            <button class="btn btn--small btn--danger" type="button" data-svc-remove="${i}" aria-label="Remove service ${i + 1}">✕</button></div>
        </div>`).join('')}
      <div><button class="btn btn--small" type="button" id="addService">+ Add service</button></div>
      ${t('servicesPrice', 'Pricing line')}</div>
    <div class="group"><h3>Feedback section</h3>
      ${t('feedbackTitle', 'Title', false)}${t('feedbackSub', 'Line under the title')}
      <p class="hint" style="margin:0">The feedback itself is added in the <b>Feedback</b> tab.</p></div>`;
};
$('#texts').addEventListener('click', (e) => {
  if (e.target.id === 'addService') { content.services.push({ name: '', note: '' }); }
  else if (e.target.dataset.svcRemove) { content.services.splice(Number(e.target.dataset.svcRemove), 1); }
  else return;
  renderTexts(); refreshStatus();
});

/* ---------- Photos ---------- */
const PHOTOS = [
  ['hero', 'Big photo at the top', 2400, true],
  ['about1', 'About me — photo 1', 1600],
  ['about2', 'About me — photo 2', 1600],
  ['about3', 'About me — portrait', 1600],
  ['cutout', 'Creative process — cutout', 1600],
];
const renderPhotos = () => {
  $('#photos').innerHTML = PHOTOS.map(([k, label, , wide]) => `
    <div class="pcard${wide ? ' pcard--wide' : ''}" data-k="${k}">
      <h3>${esc(label)}</h3>
      <div class="pcard__img"><img src="${esc(media(content.photos[k].src))}" alt=""></div>
      <label class="btn btn--small">Replace photo<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label>
      ${input(`photos.${k}.alt`, 'Description (for screen readers and Google)', { area: true })}
    </div>`).join('');
};
$('#photos').addEventListener('change', async (e) => {
  const card = e.target.closest('.pcard');
  if (!card || !e.target.files || !e.target.files[0]) return;
  const file = e.target.files[0]; e.target.value = '';
  const [k, , max] = PHOTOS.find((p) => p[0] === card.dataset.k);
  card.style.opacity = '.6';
  try {
    toast('Uploading photo…');
    const { blob } = await toWebp(file, max);
    content.photos[k].src = await uploadFile(blob, `${k}-${file.name}`, 'webp');
    toast('Photo updated. Press “Save & publish” to put it live.');
  } catch (err) { toast(err.message || 'Upload failed.'); }
  card.style.opacity = '';
  renderPhotos(); refreshStatus();
});

/* ---------- Feedback ---------- */
const renderFeedback = () => {
  const list = content.feedback;
  $('#feedbackList').innerHTML = list.map((f, i) => `
    <li class="vcard vcard--text" data-i="${i}">
      <span class="vcard__n">${two(i + 1)}</span>
      <div class="vcard__fields vcard__fields--one">
        ${input(`feedback.${i}.quote`, 'What they said', { area: true, placeholder: 'Paste their message here' })}
        <div class="grid2">
          ${input(`feedback.${i}.name`, 'Name', { placeholder: 'Their name' })}
          ${input(`feedback.${i}.role`, 'Brand / role', { placeholder: 'e.g. Marketing lead, brand name' })}
        </div>
      </div>
      <div class="vcard__side">
        <div class="vcard__move">
          <button class="btn btn--small" type="button" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button class="btn btn--small" type="button" data-act="down" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
        </div>
        <button class="btn btn--small btn--danger" type="button" data-act="remove">Remove</button>
      </div>
    </li>`).join('') || '<li class="hint">No feedback yet. The section is hidden on your site until you add some.</li>';
};
$('#addFeedback').addEventListener('click', () => {
  content.feedback.push({ quote: '', name: '', role: '' });
  renderFeedback(); refreshStatus();
  const last = $$('#feedbackList textarea').pop(); if (last) last.focus();
});
$('#feedbackList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]'); const li = e.target.closest('.vcard');
  if (!btn || !li) return;
  const i = Number(li.dataset.i); const f = content.feedback;
  if (btn.dataset.act === 'up' && i > 0) [f[i - 1], f[i]] = [f[i], f[i - 1]];
  if (btn.dataset.act === 'down' && i < f.length - 1) [f[i + 1], f[i]] = [f[i], f[i + 1]];
  if (btn.dataset.act === 'remove') { if (!confirm('Remove this feedback from the site?')) return; f.splice(i, 1); }
  renderFeedback(); refreshStatus();
});

/* ---------- Contact ---------- */
const renderContact = () => {
  $('#contact').innerHTML = `
    ${input('contact.email', 'Email', { type: 'email' })}
    ${input('contact.instagram', 'Instagram handle (without @)')}
    ${input('contact.location', 'Location', { placeholder: 'City, Country' })}`;
};

/* ---------- tabs ---------- */
$$('.tab').forEach((tab) => tab.addEventListener('click', () => {
  $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
  $$('.panel').forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
  window.scrollTo(0, 0);
}));

const renderAll = () => { renderVideos(); renderTexts(); renderPhotos(); renderFeedback(); renderContact(); refreshStatus(); };

/* ---------- save / discard ---------- */
$('#save').addEventListener('click', async () => {
  // light checks before publishing
  content.feedback = content.feedback.filter((f) => String(f.quote || '').trim() || f.name || f.role);
  const bad = content.videos.find((v) => !v.video);
  if (bad) return toast('A video is still uploading or failed. Remove it or wait.');
  if (content.contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.contact.email)) return toast('Please check the email address.');
  $('#save').disabled = true; $('#status').textContent = 'Publishing…';
  try {
    const r = await fetch('/api/content', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(content) });
    const out = await r.json().catch(() => ({}));
    if (r.status === 401) { showLogin('Your session ended. Sign in again, then press Save & publish.'); return; }
    if (!r.ok) throw new Error(out.error || 'Saving failed.');
    content.savedAt = out.savedAt || new Date().toISOString();
    localStorage.setItem('jm_saved_at', content.savedAt);
    savedJSON = JSON.stringify(content);
    toast('Published. The site updates within a minute.');
  } catch (e) { toast(e.message || 'Saving failed.'); }
  refreshStatus();
});
$('#discard').addEventListener('click', () => {
  if (!confirm('Discard all unsaved changes?')) return;
  content = JSON.parse(savedJSON); renderAll();
});

/* ---------- sign in / out + start ---------- */
const showLogin = (msg = '') => {
  $('#login').hidden = false; $('#loginError').textContent = msg;
  if (!content) $('#app').hidden = true;
  $('#password').focus();
};
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#loginError').textContent = '';
  const btn = e.submitter || $('#loginForm button'); btn.disabled = true;
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#password').value }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || 'Could not sign in.');
    $('#password').value = '';
    $('#login').hidden = true;
    if (!content) await start(); else { $('#app').hidden = false; toast('Signed in again.'); }
  } catch (err) { $('#loginError').textContent = err.message; }
  btn.disabled = false;
});
$('#signOut').addEventListener('click', async () => {
  if (dirty() && !confirm('You have unsaved changes. Sign out anyway?')) return;
  await fetch('/api/login', { method: 'DELETE' }).catch(() => {});
  savedJSON = JSON.stringify(content); // don't warn again on reload
  location.reload();
});

const load = async (tries = 0) => {
  // unique address so the admin never gets the site's short-lived cached copy
  const r = await fetch(`/api/content?t=${Date.now()}`, { cache: 'no-store' }).catch(() => null);
  if (r && r.ok) {
    const c = await r.json();
    // right after a save, storage can briefly hand back the previous version: wait for the newest one
    const mine = localStorage.getItem('jm_saved_at');
    if (mine && (!c.savedAt || c.savedAt < mine) && tries < 8) {
      await new Promise((ok) => setTimeout(ok, 1500));
      return load(tries + 1);
    }
    return c;
  }
  // only start from the built-in content when nothing was ever saved, never after an error
  // (otherwise saving could overwrite her real content with the defaults)
  if (r && r.status === 404 && !demo) return (await fetch('/content.default.json', { cache: 'no-store' })).json();
  if (demo) return (await fetch('/content.default.json', { cache: 'no-store' })).json();
  throw new Error('load');
};
const showFatal = () => {
  $('#app').hidden = true;
  showLogin('');
  $('#loginForm').innerHTML = `<p class="eyebrow">Judit Mauks</p><h1 class="login__title">Oops</h1>
    <p class="login__lead">Your content couldn’t be loaded just now. Nothing was changed. Check your connection and try again.</p>
    <button class="btn btn--primary" type="button" onclick="location.reload()">Try again</button>`;
};
const start = async () => {
  try { content = await load(); } catch { content = null; showFatal(); return; }
  // make sure every part exists, even in older saves
  const def = await (await fetch('/content.default.json', { cache: 'no-store' })).json();
  for (const k of ['contact', 'texts', 'photos']) content[k] = { ...def[k], ...(content[k] || {}) };
  for (const k of Object.keys(def.photos)) content.photos[k] = { ...def.photos[k], ...(content.photos[k] || {}) };
  for (const k of ['steps', 'services', 'videos', 'feedback']) if (!Array.isArray(content[k])) content[k] = def[k];
  savedJSON = JSON.stringify(content);
  $('#app').hidden = false;
  renderAll();
};

/* ---------- passwords ---------- */
const postJSON = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
  return out;
};
const checkNew = (a, b) => {
  if (a.length < 10) return 'Use at least 10 characters.';
  if (a !== b) return 'The two passwords don’t match.';
  return '';
};
document.addEventListener('change', (e) => {
  const box = e.target.closest('[data-show]');
  if (box) $$(box.dataset.show).forEach((i) => { i.type = box.checked ? 'text' : 'password'; });
});

let setupToken = '';
$('#setupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#setupError'); err.textContent = '';
  const a = $('#setupPass').value; const problem = checkNew(a, $('#setupPass2').value);
  if (problem) { err.textContent = problem; return; }
  const btn = $('#setupForm button[type=submit]'); btn.disabled = true;
  try {
    await postJSON('/api/password', { token: setupToken, password: a });
    history.replaceState(null, '', location.pathname); // the link is used up now
    $('#setup').hidden = true;
    await start();
    toast('Your password is set. You’re signed in.');
  } catch (ex) { err.textContent = ex.message; }
  btn.disabled = false;
});

$('#passForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#passError'); err.textContent = '';
  const a = $('#newPass').value; const problem = checkNew(a, $('#newPass2').value);
  if (problem) { err.textContent = problem; return; }
  const btn = $('#passForm button[type=submit]'); btn.disabled = true;
  try {
    await postJSON('/api/password', { current: $('#curPass').value, password: a });
    e.target.reset(); $$('#passForm input').forEach((i) => { if (i.dataset.show === undefined && i.type === 'text') i.type = 'password'; });
    toast('Password changed.');
  } catch (ex) {
    if (/sign in/i.test(ex.message)) showLogin(ex.message); else err.textContent = ex.message;
  }
  btn.disabled = false;
});

/* ---------- start ---------- */
(async () => {
  const token = new URLSearchParams(location.hash.slice(1)).get('setup');
  const r = await fetch('/api/login', { cache: 'no-store' }).catch(() => null);
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  // preview mode only when there is no backend at all (a plain local file server)
  const noBackend = r && (r.status === 404 || !(r.headers.get('content-type') || '').includes('json'));
  if (isLocal && !token && noBackend) { demo = true; await start(); return; }
  if (!r || !r.ok) { showFatal(); return; }
  const { signedIn, hasPassword } = await r.json();
  if (token) {
    const { valid } = await postJSON('/api/password', { token, check: true }).catch(() => ({ valid: false }));
    if (valid) { setupToken = token; $('#setup').hidden = false; $('#setupPass').focus(); return; }
    history.replaceState(null, '', location.pathname);
    if (!signedIn) return showLogin(hasPassword ? 'That setup link has expired or was already used. Sign in with your password.' : 'That setup link has expired or was already used. Ask for a new one.');
  }
  if (signedIn) await start();
  else showLogin(hasPassword ? '' : 'Your admin isn’t set up yet. Open the setup link you were sent.');
})();
