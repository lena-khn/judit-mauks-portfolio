/* Judit Mauks — curtain, reveals, flower cursor, reel + player (no dependencies) */
(window.contentReady || Promise.resolve()).then(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- Loading curtain: lift once fonts are ready (min 1.1s, max 1.8s) ---------- */
  const ready = () => {
    document.body.classList.add('is-ready');
    setTimeout(() => document.body.classList.remove('is-loading'), reduced ? 0 : 900);
  };
  if (reduced) ready();
  else {
    const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
    const min = new Promise((r) => setTimeout(r, 1100));
    Promise.race([Promise.all([min, fonts]), new Promise((r) => setTimeout(r, 1800))]).then(ready);
  }

  /* ---------- Split big headings into lines (each rises out of a mask) ---------- */
  $$('.split').forEach((h) => {
    const parts = h.innerHTML.split(/<br\s*\/?>/i);
    const tmp = document.createElement('div');
    tmp.innerHTML = parts.join(' ');
    const label = tmp.textContent.replace(/\s+/g, ' ').trim();
    h.innerHTML = parts.map((t, i) => `<span class="line" aria-hidden="true"><span style="--i:${i}">${t.trim()}</span></span>`).join('');
    h.setAttribute('aria-label', label);
  });

  /* ---------- Scroll reveals ---------- */
  const els = $$('.reveal, [data-watch], .booking__cta');
  if (reduced || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-in', 'is-seen'));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('is-in', 'is-seen'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
    els.forEach((el) => {
      // stagger siblings inside lists / strips
      const sibs = el.parentElement ? [...el.parentElement.children].filter((c) => c.classList.contains('reveal')) : [el];
      if (sibs.includes(el)) el.style.transitionDelay = `${Math.min(sibs.indexOf(el), 6) * 80}ms`;
      io.observe(el);
    });
  }

  /* ---------- Scroll-linked motion: progress line + gentle parallax ---------- */
  const progress = $('.progress');
  const photos = $$('.hello__img img');
  if (!reduced) {

    let ticking = false;
    const vh = () => window.innerHeight;
    const frame = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - vh();
      progress.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;

      photos.forEach((img) => {                   // photos glide inside their frames
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh()) {
          img.style.translate = `0 ${(((r.top + r.height / 2) / vh() - 0.5) * -9).toFixed(2)}%`;
        }
      });
      ticking = false;
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    frame();
  }

  /* ---------- Footer CTA: scale the line so it spans the full width ---------- */
  const cta = $('.booking__cta');
  const fit = $('.booking__fit');
  if (cta && fit) {
    const fitCta = () => {
      cta.style.fontSize = '';
      const w = cta.clientWidth;
      const tw = fit.scrollWidth;
      if (tw) cta.style.fontSize = `${(parseFloat(getComputedStyle(cta).fontSize) * w / tw * 0.995).toFixed(2)}px`;
    };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(fitCta);
    window.addEventListener('resize', fitCta);
  }

  /* ---------- Reel: duplicate the set so the slow slide loops seamlessly ---------- */
  const track = $('.reel__track');
  if (track) {
    [...track.children].forEach((item) => {
      const copy = item.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.tabIndex = -1;
      track.appendChild(copy);
    });
  }

  /* ---------- Reel: muted preview on hover ---------- */
  if (finePointer && !reduced) {
    $$('.reel__item').forEach((item) => {
      const v = $('video', item);
      item.addEventListener('mouseenter', () => {
        v.preload = 'auto';
        v.play().then(() => item.classList.add('is-playing')).catch(() => {});
      });
      item.addEventListener('mouseleave', () => { item.classList.remove('is-playing'); v.pause(); });
    });
  }

  /* ---------- Player (plays with sound) ---------- */
  const player = $('.player');
  const pv = $('.player__video');
  const cap = $('.player__cap');
  const closeBtn = $('.player__close');
  let lastFocus = null;

  const open = (btn) => {
    const d = btn.dataset;
    if (!d.src) return;
    lastFocus = document.activeElement;
    $$('.reel__item video').forEach((v) => v.pause());
    pv.poster = d.poster || '';
    pv.src = d.src;
    cap.innerHTML = '';
    const b = document.createElement('b'); b.textContent = d.detail || '';
    cap.append(b, ` \u2014 ${d.title || ''}`);
    player.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => player.classList.add('is-open'));
    closeBtn.focus();
    pv.play().catch(() => {});
  };
  const shut = () => {
    player.classList.remove('is-open');
    pv.pause();
    document.body.style.overflow = '';
    setTimeout(() => { player.hidden = true; pv.removeAttribute('src'); pv.load(); }, reduced ? 0 : 400);
    if (lastFocus) lastFocus.focus();
  };
  $$('[data-play]').forEach((b) => b.addEventListener('click', () => open(b)));
  closeBtn.addEventListener('click', shut);
  player.addEventListener('click', (e) => { if (e.target === player) shut(); });
  document.addEventListener('keydown', (e) => {
    if (player.hidden) return;
    if (e.key === 'Escape') shut();
    if (e.key === 'Tab') { // keep focus inside the player
      const f = [closeBtn, pv];
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  });

  /* ---------- Creative process: step pills switch the text, auto-advancing while in view ---------- */
  const proc = $('.process');
  if (proc) {
    const tabs = $$('.process__tab', proc);
    const panels = $$('.process__panel', proc);
    const fig = $('.process__figure', proc);
    const dur = 6000;
    let cur = 0, timer = 0, auto = !reduced, visible = false;
    const show = (n, focus) => {
      cur = (n + tabs.length) % tabs.length;
      tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === cur)); t.tabIndex = k === cur ? 0 : -1; });
      panels.forEach((p, k) => p.classList.toggle('is-active', k === cur));
      if (focus) tabs[cur].focus();
      fig.classList.add('is-bump'); setTimeout(() => fig.classList.remove('is-bump'), 450);
      // restart the timer line on the active pill
      proc.classList.remove('is-playing'); void proc.offsetWidth;
      schedule();
    };
    const schedule = () => {
      clearTimeout(timer);
      if (auto && visible) { proc.classList.add('is-playing'); timer = setTimeout(() => show(cur + 1), dur); }
      else proc.classList.remove('is-playing');
    };
    const stopAuto = () => { auto = false; schedule(); };
    tabs.forEach((t, k) => {
      t.addEventListener('click', () => { stopAuto(); show(k); });
      t.addEventListener('mouseenter', () => { if (finePointer) { stopAuto(); show(k); } });
      t.addEventListener('keydown', (e) => {
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (d) { e.preventDefault(); stopAuto(); show(cur + d, true); }
      });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }, { threshold: 0.35 }).observe(proc);
    }
    // line the text column up with the top of the step boxes
    const side = $('.process__side', proc), copyCol = $('.process__copy', proc);
    const alignCopy = () => {
      if (getComputedStyle(copyCol).display === 'contents') { proc.style.removeProperty('--copy-top'); return; }
      const rowTop = side.getBoundingClientRect().top;
      const boxesTop = $('.process__tabs', proc).getBoundingClientRect().top - rowTop;
      const titleEnd = $('.process__title', proc).getBoundingClientRect().bottom - rowTop + 24;
      const figEnd = fig.getBoundingClientRect().bottom - rowTop;
      // tallest possible column: everything plus the longest step
      const cur = $('.process__panel.is-active', proc);
      const tallest = Math.max(...panels.map((p) => p.offsetHeight));
      const pad = parseFloat(getComputedStyle(copyCol).paddingTop) || 0;
      const colH = copyCol.offsetHeight - pad - cur.offsetHeight + tallest;
      // level with the boxes, moved up only if it would run past her feet, never into the title
      const top = Math.max(titleEnd, Math.min(boxesTop, figEnd - colH));
      proc.style.setProperty('--copy-top', `${Math.round(top)}px`);
    };
    alignCopy();
    window.addEventListener('resize', alignCopy);
    if (document.fonts) document.fonts.ready.then(alignCopy);
  }

  /* ---------- Email links: open the mail app and copy the address as a fallback ---------- */
  const toast = $('.toast');
  let toastTimer = 0;
  const say = (msg) => {
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), 3200);
  };
  const copyText = (text) => {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((res, rej) => {        // older browsers / plain http
      const t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      const ok = document.execCommand && document.execCommand('copy');
      t.remove(); ok ? res() : rej();
    });
  };
  $$('a[href^="mailto:"]').forEach((a) => {
    a.addEventListener('click', () => {      // no preventDefault: the mail app still opens if there is one
      const email = a.getAttribute('href').slice(7).split('?')[0];
      copyText(email)
        .then(() => say(`Email copied: ${email}`))
        .catch(() => say(`Email: ${email}`));
    });
  });

  /* ---------- Flower cursor: follows, spins, recolours per section ---------- */
  if (finePointer) {
    const cur = $('.cursor');
    document.documentElement.classList.add('has-cursor');
    let x = -100, y = -100, cx = x, cy = y, raf = 0;
    const ease = reduced ? 1 : 0.24;

    const loop = () => {
      cx += (x - cx) * ease;
      cy += (y - cy) * ease;
      cur.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      raf = Math.abs(x - cx) + Math.abs(y - cy) > 0.1 ? requestAnimationFrame(loop) : 0;
    };
    const tone = (el) => {
      if (!player.hidden) return 'dark';
      const t = el && el.closest && el.closest('[data-tone]');
      return t ? t.dataset.tone : 'light';
    };

    window.addEventListener('mousemove', (e) => {
      x = e.clientX; y = e.clientY;
      cur.classList.add('is-on');
      cur.dataset.tone = tone(e.target);
      cur.classList.toggle('is-hover', !!e.target.closest('a, button'));
      if (!raf) raf = requestAnimationFrame(loop);
    }, { passive: true });
    window.addEventListener('scroll', () => {
      cur.dataset.tone = tone(document.elementFromPoint(x, y));
    }, { passive: true });
    document.addEventListener('mouseleave', () => cur.classList.remove('is-on'));

    // magnetic links: drift a few pixels towards the pointer
    if (!reduced) {
      $$('[data-magnetic]').forEach((el) => {
        el.addEventListener('mousemove', (e) => {
          const r = el.getBoundingClientRect();
          const dx = (e.clientX - (r.left + r.width / 2)) * 0.25;
          const dy = (e.clientY - (r.top + r.height / 2)) * 0.35;
          el.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
        });
        el.addEventListener('mouseleave', () => { el.style.translate = ''; });
      });
    }
    window.addEventListener('mousedown', () => cur.classList.add('is-down'));
    window.addEventListener('mouseup', () => cur.classList.remove('is-down'));
  }

  /* ---------- Feedback slider ---------- */
  const fb = $('#feedback');
  const fbItems = fb ? $$('.feedback__item', fb) : [];
  if (fb && !fb.hidden && fbItems.length) {
    const pad = (n) => String(n).padStart(2, '0');
    const now = $('.feedback__now', fb);
    $('.feedback__all', fb).textContent = pad(fbItems.length);
    fb.classList.toggle('is-single', fbItems.length < 2);
    let cur = 0; let timer = 0; let visible = false; let held = false;
    const DUR = 8000;
    const restartBar = () => { fb.classList.remove('is-playing'); void fb.offsetWidth; if (visible && !held && !reduced && fbItems.length > 1) fb.classList.add('is-playing'); };
    const showFb = (n) => {
      cur = (n + fbItems.length) % fbItems.length;
      fbItems.forEach((el, i) => { el.classList.toggle('is-active', i === cur); el.setAttribute('aria-hidden', String(i !== cur)); });
      now.textContent = pad(cur + 1);
      schedule();
    };
    const schedule = () => {
      clearTimeout(timer); restartBar();
      if (visible && !held && !reduced && fbItems.length > 1) timer = setTimeout(() => showFb(cur + 1), DUR);
    };
    $$('[data-fb]', fb).forEach((b) => b.addEventListener('click', () => showFb(cur + (b.dataset.fb === 'next' ? 1 : -1))));
    fb.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') showFb(cur + 1);
      if (e.key === 'ArrowLeft') showFb(cur - 1);
    });
    const body = $('.feedback__body', fb);
    body.addEventListener('mouseenter', () => { held = true; schedule(); });
    body.addEventListener('mouseleave', () => { held = false; schedule(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }, { threshold: 0.35 }).observe(fb);
    }
  }
});
