import { sstep, bump } from '../lib/utils.js';
import { REDUCE, scramble } from './shell.js';
import { G, diskScroll, diskRaw, GAL_IN0, GAL_IN1, GAL_OUT0, GAL_OUT1, galleryAmt } from '../lib/timeline.js';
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

const FAN_DESKTOP = [
  { x:  10, y:  8, r: -6.5 },
  { x:   3, y: -4, r: -2.0 },
  { x:  -3, y: -6, r:  2.2 },
  { x: -10, y:  7, r:  6.2 }
];
const FAN_MOBILE = [
  { x:  3, y:  3, r: -3.2 },
  { x: -3, y:  1, r:  2.8 },
  { x:  2, y: -3, r:  2.4 },
  { x: -2, y: -1, r: -3.0 }
];

export function createLayers(shell) {
  const air = $('lAir'), num = $('lNum'), gal = $('gallery'), disksLayer = $('tracks'), sig = $('lSig');
  const counts = [...document.querySelectorAll('[data-count]')].map(el => ({ el, n: +el.dataset.count, plus: el.hasAttribute('data-plus') }));
  const frame = document.querySelector('.frame');
  const flash = $('flash'), sigLine = $('sigLine');
  let sigShown = false;

  const cards = [...gal.querySelectorAll('.gal-card')];
  const galStage = gal.querySelector('.gal-stage');
  const galTitle = $('galTitle'), galSub = $('galSub'), galNote = $('galNote'), galNo = $('galNo');
  const [GA, GB] = G.gallery;
  const GD = GB - GA;
  let hoveredIdx = -1, focusedIdx = -1, activeCapIdx = -1;

  function applyGalleryCaption(idx) {
    if (idx === activeCapIdx) return;
    activeCapIdx = idx;
    if (idx < 0) {
      scramble(galTitle, "SenseHack '25", 0);
      galSub.textContent = '04 frames from the last edition';
      galNo.textContent = '04 FRAMES';
      galNote.textContent = 'Click any photo to inspect';
    } else {
      const c = cards[idx];
      scramble(galTitle, c.dataset.title || '', 260);
      galSub.textContent = c.dataset.sub || '';
      galNote.textContent = c.dataset.note || '';
      galNo.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`;
    }
  }
  const syncGalleryCaption = () => applyGalleryCaption(hoveredIdx >= 0 ? hoveredIdx : focusedIdx);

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
    btn.addEventListener('pointerenter', () => { hoveredIdx = i; syncGalleryCaption(); });
    btn.addEventListener('pointerleave', () => { if (hoveredIdx === i) { hoveredIdx = -1; syncGalleryCaption(); } });
    btn.addEventListener('focusin', () => { focusedIdx = i; syncGalleryCaption(); });
    btn.addEventListener('focusout', () => { if (focusedIdx === i) { focusedIdx = -1; syncGalleryCaption(); } });
  });
  galStage?.addEventListener('pointerleave', () => { hoveredIdx = -1; syncGalleryCaption(); });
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

    const galA = galleryAmt(g) * (inWorld ? 1 : 0);
    setLayer(gal, galA, `translateY(${((1 - sstep(GAL_IN0, GAL_IN1 + GD * .12, g)) * 40 - sstep(GAL_OUT0, GAL_OUT1, g) * 40).toFixed(1)}px)`);
    if (galA > .01) {
      const fan = window.innerWidth <= 820 ? FAN_MOBILE : FAN_DESKTOP;
      cards.forEach((el, i) => {
        const { x: targetX, y: targetY, r: targetR } = fan[i];
        el.style.zIndex = String(10 + i * 10);
        if (REDUCE) {
          el.style.setProperty('--gal-x', `${targetX.toFixed(2)}%`);
          el.style.setProperty('--gal-y', `${targetY.toFixed(2)}%`);
          el.style.setProperty('--gal-r', `${targetR.toFixed(2)}deg`);
          el.style.setProperty('--gal-s', '1');
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        } else {
          const staggerStart = GAL_IN0 + i * GD * .035;
          const staggerEnd = GAL_IN1 + i * GD * .035;
          const pCard = sstep(staggerStart, staggerEnd, g);
          const op = sstep(0, 0.45, pCard);
          el.style.setProperty('--gal-x', `${targetX.toFixed(2)}%`);
          el.style.setProperty('--gal-y', `${(targetY + (1 - pCard) * 24).toFixed(2)}%`);
          el.style.setProperty('--gal-r', `${(targetR * (1.4 - 0.4 * pCard)).toFixed(2)}deg`);
          el.style.setProperty('--gal-s', (0.92 + 0.08 * pCard).toFixed(3));
          el.style.opacity = op.toFixed(3);
          el.style.pointerEvents = pCard > 0.8 ? 'auto' : 'none';
        }
      });
    } else if (activeCapIdx !== -1 || hoveredIdx !== -1 || focusedIdx !== -1) {
      hoveredIdx = -1;
      focusedIdx = -1;
      applyGalleryCaption(-1);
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
