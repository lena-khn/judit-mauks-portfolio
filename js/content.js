/* Loads the content Judit saves from /admin and applies it before the page script starts.
   If nothing has been saved yet (or the request fails), the text already in the HTML stays. */
(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  // plain text in, safe HTML out: **bold** and line breaks are the only formatting
  const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\r?\n/g, '<br>');
  // media must be our own files or an https address (uploads live on Vercel Blob)
  const safeUrl = (u) => (/^(https:\/\/[^\s"'<>]+|media\/[\w./-]+)$/.test(String(u || '')) ? u : '');
  const two = (n) => String(n).padStart(2, '0');

  const apply = (c) => {
    if (!c || typeof c !== 'object') return;

    // texts
    const t = c.texts || {};
    $$('[data-c]').forEach((el) => { if (typeof t[el.dataset.c] === 'string') el.innerHTML = fmt(t[el.dataset.c]); });

    // contact
    const ct = c.contact || {};
    const email = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(ct.email || '') ? ct.email : '';
    const insta = String(ct.instagram || '').replace(/^@/, '').replace(/[^\w.]/g, '');
    if (email) {
      $$('a[href^="mailto:"]').forEach((a) => { a.href = `mailto:${email}?subject=UGC%20collaboration`; });
      $$('[data-contact="email"]').forEach((el) => { el.textContent = email; });
    }
    if (insta) {
      $$('a[href*="instagram.com"]').forEach((a) => { a.href = `https://www.instagram.com/${insta}/`; });
      $$('[data-contact="instagram"]').forEach((el) => { el.textContent = `@${insta}`; });
    }
    if (ct.location) {
      $$('[data-contact="location"]').forEach((el) => { el.textContent = ct.location; });
      $$('[data-contact="city"]').forEach((el) => { el.textContent = String(ct.location).split(',')[0].trim(); });
    }

    // photos
    const ph = c.photos || {};
    $$('img[data-photo]').forEach((img) => {
      const p = ph[img.dataset.photo];
      if (p && safeUrl(p.src)) {
        img.src = p.src;
        img.removeAttribute('width'); img.removeAttribute('height');
        if (typeof p.alt === 'string') img.alt = p.alt;
      }
    });

    // creative process steps (always five, to keep the layout)
    if (Array.isArray(c.steps)) {
      c.steps.slice(0, 5).forEach((s, i) => {
        const tab = $(`#ptab-${i + 1}`);
        const panel = $(`#pstep-${i + 1}`);
        if (!tab || !panel || !s) return;
        tab.innerHTML = `<span class="process__tab-n">${two(i + 1)}</span>${esc(s.name)}<span class="process__tab-bar" aria-hidden="true"></span>`;
        $('.process__name', panel).textContent = s.name || '';
        $('.process__body', panel).innerHTML = `<p>${fmt(s.text)}</p>${s.aside ? `<p class="process__aside">${fmt(s.aside)}</p>` : ''}`;
      });
    }

    // services
    if (Array.isArray(c.services)) {
      const offer = $('.process__offer');
      if (offer) offer.innerHTML = c.services.filter((s) => s && s.name)
        .map((s) => `${esc(s.name)}${s.note ? ` <em>(${esc(s.note)})</em>` : ''}`).join('<br>');
    }

    // feedback: hidden until there is at least one quote
    if (Array.isArray(c.feedback)) {
      const items = c.feedback.filter((f) => f && String(f.quote || '').trim());
      const sec = $('#feedback');
      const box = $('.feedback__quotes');
      if (sec && box) {
        box.innerHTML = items.map((f, i) => `
          <figure class="feedback__item${i === 0 ? ' is-active' : ''}" id="fb-${i + 1}" aria-hidden="${i === 0 ? 'false' : 'true'}">
            <blockquote class="feedback__quote"><p>${fmt(f.quote)}</p></blockquote>
            ${f.name || f.role ? `<figcaption class="feedback__who">${f.name ? `<span class="feedback__name">${esc(f.name)}</span>` : ''}${f.role ? `<span class="feedback__role">${esc(f.role)}</span>` : ''}</figcaption>` : ''}
          </figure>`).join('');
        sec.hidden = items.length === 0;
      }
    }

    // videos: works list + sliding reel + player data
    if (Array.isArray(c.videos)) {
      const vids = c.videos.filter((v) => v && safeUrl(v.video));
      const data = (v) => `data-play data-src="${esc(v.video)}" data-poster="${esc(safeUrl(v.poster))}" data-detail="${esc(v.detail || v.client)}" data-title="${esc(v.title)}"`;
      const list = $('.works__list');
      if (list) list.innerHTML = vids.map((v, i) => `
          <li class="reveal"><button class="works__row" ${data(v)}><span class="works__n">${two(i + 1)}</span><span class="works__client">${esc(v.client)}</span><span class="works__name">${esc(v.title)}</span><span class="works__dur">${esc(v.duration)}</span></button></li>`).join('');
      const track = $('.reel__track');
      if (track) track.innerHTML = vids.map((v) => `
        <button class="reel__item" ${data(v)} aria-label="Play ${esc(v.title)} (${esc(v.client)})">
          <span class="reel__media">${safeUrl(v.poster) ? `<img src="${esc(v.poster)}" alt="" loading="lazy">` : ''}<video src="${esc(v.video)}" muted loop playsinline preload="none" aria-hidden="true"></video></span>
          <span class="reel__cap">${esc(v.client)} &mdash; ${esc(v.title)}</span>
        </button>`).join('');
      const count = $('.reel__count');
      if (count) count.textContent = `(${two(vids.length)})`;
    }
  };

  // wait at most 2.5s for saved content, then let the page start regardless
  const timeout = new Promise((r) => setTimeout(r, 2500));
  const load = fetch('/api/content', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((c) => { try { apply(c); } catch (e) { /* keep the built-in content */ } })
    .catch(() => {});
  window.contentReady = Promise.race([load, timeout]);
})();
