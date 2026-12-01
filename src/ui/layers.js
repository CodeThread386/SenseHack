import { sstep, bump } from '../lib/utils.js';
import { REDUCE, scramble } from './shell.js';
import { G, diskScroll, diskRaw } from '../lib/timeline.js';
import { TRACKS } from '../data.js';

const $ = (id) => document.getElementById(id);

function setLayer(el, alpha, transform) {
  el.style.opacity = alpha.toFixed(3);
  const on = alpha > .01;
  if (el.classList.contains('on') !== on) {
    el.classList.toggle('on', on);
    el.setAttribute('aria-hidden', String(!on));
  }
  if (el.inert !== !on) el.inert = !on;
  if (transform !== undefined) el.style.transform = transform;
}

const DESK_STACK = [
  { x: -4.5, y: -3.0, r: -3.8 },
  { x:  4.0, y: -2.0, r:  3.2 },
  { x: -3.5, y:  3.0, r: -2.4 },
  { x:  5.0, y:  2.5, r:  4.0 }
];

export function createLayers(shell) {
  const air = $('lAir'), num = $('lNum'), gal = $('gallery'), disksLayer = $('tracks'), sig = $('lSig');
  const counts = [...document.querySelectorAll('[data-count]')].map(el => ({ el, n: +el.dataset.count, plus: el.hasAttribute('data-plus') }));
  const frame = document.querySelector('.frame');
  const flash = $('flash'), sigLine = $('sigLine');
  let sigShown = false;

  const cards = [...gal.querySelectorAll('.gal-card')];
  const ticks = [...gal.querySelectorAll('.gal-ticks i')];
  const galTitle = $('galTitle'), galSub = $('galSub'), galNote = $('galNote'), galNo = $('galNo');
  let galIdx = -1;
  const [GA, GB] = G.gallery;
  const GAL_IN0 = GA + .005, GAL_IN1 = GA + .04, GAL_OUT0 = GB - .035, GAL_OUT1 = GB - .005;
  const FIRST = GA + .045, LAST = GB - .04;

  const diskHint = $('diskHint');

  const galleryDialog = $('galleryDialog');
  const galModalImg = $('galModalImg');
  const galModalTitle = $('galModalTitle');
  const galModalSub = $('galModalSub');
  const galModalNote = $('galModalNote');
  const galModalCounter = $('galModalCounter');
  const galModalClose = $('galModalClose');
  const galModalPrev = $('galModalPrev');
  const galModalNext = $('galModalNext');
  let modalIdx = 0;
  const n = cards.length;

  function openGalleryModal(i) {
    if (!galleryDialog || !n) return;
    modalIdx = Math.max(0, Math.min(n - 1, i));
    const card = cards[modalIdx];
    const img = card.querySelector('img');
    if (galModalImg && img) {
      galModalImg.src = img.currentSrc || img.getAttribute('src') || '';
      galModalImg.alt = img.alt || card.dataset.title || '';
    }
    if (galModalTitle) galModalTitle.textContent = card.dataset.title || '';
    if (galModalSub) galModalSub.textContent = card.dataset.sub || '';
    if (galModalNote) galModalNote.textContent = card.dataset.note || '';
    if (galModalCounter) galModalCounter.textContent = `${String(modalIdx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    if (galModalPrev) galModalPrev.disabled = modalIdx <= 0;
    if (galModalNext) galModalNext.disabled = modalIdx >= n - 1;
    shell?.pauseScroll();
    if (!galleryDialog.open) {
      if (typeof galleryDialog.showModal === 'function') galleryDialog.showModal();
      else galleryDialog.setAttribute('open', '');
    }
  }

  function closeGalleryModal() {
    if (!galleryDialog) return;
    if (typeof galleryDialog.close === 'function') {
      if (galleryDialog.open) galleryDialog.close();
    } else {
      galleryDialog.removeAttribute('open');
    }
    shell?.resumeScroll();
  }

  cards.forEach((el, i) => {
    const btn = el.querySelector('.gal-card-btn') || el;
    btn.addEventListener('click', () => openGalleryModal(i));
  });
  galModalClose?.addEventListener('click', closeGalleryModal);
  galModalPrev?.addEventListener('click', () => openGalleryModal(modalIdx - 1));
  galModalNext?.addEventListener('click', () => openGalleryModal(modalIdx + 1));
  galleryDialog?.addEventListener('close', () => shell?.resumeScroll());
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    galleryDialog?.addEventListener('click', (e) => {
      if (e.target !== galleryDialog) return;
      const rect = galleryDialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
        closeGalleryModal();
      }
    });
  }

  const fallback = document.createElement('div');
  fallback.className = 'tracks-fallback';
  fallback.id = 'tracksFallback';
  const fbMeta = document.createElement('p');
  fbMeta.className = 'tracks-fallback-meta';
  const fbTitle = document.createElement('h3');
  const fbTag = document.createElement('p');
  fbTag.className = 'tracks-fallback-tag';
  const fbDesc = document.createElement('p');
  fbDesc.className = 'tracks-fallback-desc';
  const fbChips = document.createElement('div');
  fbChips.className = 'tracks-fallback-chips';
  fallback.append(fbMeta, fbTitle, fbTag, fbDesc, fbChips);
  disksLayer.appendChild(fallback);

  const renderFallback = (idx) => {
    const t = TRACKS[idx >= 0 ? idx : 0];
    if (!t) return;
    fbMeta.textContent = `${t.n} / ${String(TRACKS.length).padStart(2, '0')}`;
    fbTitle.textContent = t.name;
    fbTag.textContent = t.tag;
    fbDesc.textContent = t.desc;
    fbChips.textContent = '';
    t.focus.split('·').map(s => s.trim()).filter(Boolean).forEach(label => {
      const span = document.createElement('span');
      span.textContent = label;
      fbChips.appendChild(span);
    });
  };
  renderFallback(0);

  // Flat 2D track selector: each chip is one of the seven disks.
  const picker = document.createElement('div');
  picker.className = 'trk2d';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Pick a track');
  const goTrack = (i) => shell.scrollToY(shell.progressToY(diskRaw(Math.max(0, Math.min(TRACKS.length - 1, i)))));
  const mkArrow = (dir) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'trk2d-arrow';
    b.dataset.cursor = dir < 0 ? 'Previous' : 'Next';
    b.setAttribute('aria-label', dir < 0 ? 'Previous track' : 'Next track');
    b.innerHTML = dir < 0
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
    b.addEventListener('click', () => goTrack(pickerIdx < 0 ? 0 : pickerIdx + dir));
    return b;
  };
  let pickerIdx = -1;
  const prevBtn = mkArrow(-1), nextBtn = mkArrow(1);
  picker.appendChild(prevBtn);
  const chips = TRACKS.map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'trk2d-chip';
    b.dataset.cursor = t.name;
    b.setAttribute('aria-label', `Track ${t.n}: ${t.name}`);
    b.textContent = t.n;
    b.addEventListener('click', () => goTrack(i));
    picker.appendChild(b);
    return b;
  });
  picker.appendChild(nextBtn);
  disksLayer.appendChild(picker);

  return function update({ p, pr, q, g, inWorld, glitch, z, speed }) {
    const airA = 1 - sstep(.015, .06, p);
    setLayer(air, airA, `translateY(${(sstep(.015, .06, p) * 40).toFixed(1)}px)`);

    const numOut = sstep(0, G.numOut[1], g);
    const numA = sstep(.455, .49, q) * (1 - numOut);
    setLayer(num, numA, `translateY(${((1 - sstep(.455, .5, q)) * 40 - numOut * 40).toFixed(1)}px)`);
    const counted = sstep(.465, .53, q);
    for (const c of counts) {
      const t = Math.round(c.n * counted) + (c.plus && counted > .98 ? '+' : '');
      if (c.el.textContent !== t) c.el.textContent = t;
    }

    const galA = bump(GAL_IN0, GAL_IN1, GAL_OUT0, GAL_OUT1, g) * (inWorld ? 1 : 0);
    setLayer(gal, galA, `translateY(${((1 - sstep(GAL_IN0, GAL_IN1 + .02, g)) * 40 - sstep(GAL_OUT0, GAL_OUT1, g) * 40).toFixed(1)}px)`);
    if (galA > .01) {
      const raw = Math.min(1, Math.max(0, (g - FIRST) / (LAST - FIRST))) * (n - 1);
      const base = Math.floor(raw);
      const f = REDUCE ? Math.round(raw) : base + sstep(.3, .7, raw - base);
      const isMobile = window.innerWidth <= 820;
      const mobileScale = isMobile ? 0.70 : 1.0;

      cards.forEach((el, i) => {
        const desk = DESK_STACK[i];
        const pDrop = i === 0 ? 1.0 : Math.min(1.0, Math.max(0.0, raw - (i - 1)));

        let yPlunge, sc, r, opacity, shadowLift;

        if (REDUCE) {
          yPlunge = 0;
          sc = 1.0;
          r = 0;
          opacity = sstep(0.0, 0.4, pDrop);
          shadowLift = 0;
        } else {
          if (pDrop <= 0.01) {
            yPlunge = -6.0;
            sc = 1.04;
            r = (desk.r + 6.0) * mobileScale;
            opacity = 0;
            shadowLift = 1.0;
          } else if (pDrop < 0.85) {
            const tNorm = pDrop / 0.85;
            const plunge = tNorm * tNorm;
            yPlunge = (1.0 - plunge) * -6.0;
            sc = 1.04 - plunge * 0.04;
            r = (desk.r + (1.0 - plunge) * 6.0) * mobileScale;
            opacity = sstep(0.01, 0.35, pDrop);
            shadowLift = 1.0 - plunge * 0.7;
          } else {
            const bounceT = (pDrop - 0.85) / 0.15;
            const squash = Math.sin(bounceT * Math.PI) * 1.5;
            yPlunge = squash;
            sc = 1.0 - Math.sin(bounceT * Math.PI) * 0.015;
            r = desk.r * mobileScale;
            opacity = 1.0;
            shadowLift = (1.0 - bounceT) * 0.3;
          }
        }

        const zIndex = 10 + i * 10;
        const cover = i === n - 1 ? 0 : Math.min(1.0, Math.max(0.0, raw - i));
        const dim = cover * 0.28;

        const restX = desk.x * mobileScale;
        const totalY = desk.y * mobileScale + yPlunge;

        el.style.opacity = opacity.toFixed(3);
        el.style.pointerEvents = opacity > 0.8 ? 'auto' : 'none';
        el.style.transform = `translate(${restX.toFixed(2)}%, ${totalY.toFixed(2)}%) rotate(${r.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
        el.style.zIndex = String(zIndex);
        el.style.setProperty('--dim', dim.toFixed(3));
        el.style.setProperty('--lift', shadowLift.toFixed(3));
      });
      const idx = Math.min(n - 1, Math.round(f));
      if (idx !== galIdx) {
        galIdx = idx;
        const c = cards[idx];
        scramble(galTitle, c.dataset.title, 320);
        galSub.textContent = c.dataset.sub;
        galNote.textContent = c.dataset.note;
        galNo.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
        ticks.forEach((t, i) => t.classList.toggle('on', i <= idx));
      }
    }

    const diskA = bump(G.travel2[1] - .02, G.travel2[1] + .015, G.disks[1] - .04, G.disks[1], g) * (inWorld ? 1 : 0);
    setLayer(disksLayer, diskA);
    if (diskA > .01) {
      const ds = diskScroll(g);
      diskHint.style.opacity = (sstep(.15, .45, ds) * (1 - sstep(1.6, 2.2, ds)) * .4 + .55).toFixed(3);
      const idx = ds < 0 ? -1 : Math.min(chips.length - 1, Math.floor(ds));
      if (idx !== pickerIdx) {
        pickerIdx = idx;
        prevBtn.disabled = idx <= 0;
        nextBtn.disabled = idx >= chips.length - 1;
        chips.forEach((c, i) => {
          const active = i === idx;
          c.classList.toggle('on', active);
          c.setAttribute('aria-pressed', String(active));
          if (active) c.setAttribute('aria-current', 'true');
          else c.removeAttribute('aria-current');
        });
        renderFallback(idx);
      }
    }

    const sigA = bump(.64, .66, .715, .74, q);
    setLayer(sig, sigA, sigA > 0 && !REDUCE
      ? `translate(${((Math.random() - .5) * 14 * glitch).toFixed(1)}px, ${((Math.random() - .5) * 6 * glitch).toFixed(1)}px)`
      : '');
    if (sigA > .5 && !sigShown) {
      sigShown = true;
      scramble(sigLine, 'Re-tuning to channel 27…', 700);
    } else if (sigA < .1) {
      sigShown = false;
    }

    flash.style.opacity = '0';
    frame.style.setProperty('--scrim', (inWorld ? 0 : airA).toFixed(3));
  };
}
