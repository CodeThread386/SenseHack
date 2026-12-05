import Lenis from 'lenis';
import { toRaw, galleryRaw, postRaw, G, diskRaw, TRACK_VH } from '../lib/timeline.js';

export const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const CHAPTERS = [
  { n: '01', name: 'On air', at: 0, go: 0 },
  { n: '02', name: 'Seven tracks', at: toRaw(.24), go: toRaw(.27) },
  { n: '03', name: 'By the numbers', at: toRaw(.52), go: toRaw(.58) },
  { n: '04', name: 'Gallery', at: galleryRaw(G.gallery[0] + (G.gallery[1] - G.gallery[0]) * .12), go: galleryRaw(G.gallery[0] + (G.gallery[1] - G.gallery[0]) * .45) },
  { n: '05', name: 'Track archive', at: galleryRaw(G.travel2[1] - .01), go: diskRaw(0) },
  { n: '06', name: 'Signal lost', at: postRaw(.655), go: postRaw(.69) }
];

const GLYPHS = '▓▒░#%&@$01<>/\\';

const scrambleRaf = new WeakMap();

export function scramble(el, text, dur = 420) {
  const prev = scrambleRaf.get(el);
  if (prev) cancelAnimationFrame(prev);
  if (REDUCE || dur <= 0) {
    scrambleRaf.delete(el);
    el.textContent = text;
    return;
  }
  const t0 = performance.now();
  (function step(now) {
    const k = Math.min(1, (now - t0) / dur);
    let out = '';
    for (let i = 0; i < text.length; i++) {
      out += (i / text.length < k || text[i] === ' ') ? text[i] : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    el.textContent = out;
    if (k < 1) scrambleRaf.set(el, requestAnimationFrame(step));
    else scrambleRaf.delete(el);
  })(t0);
}

export function createShell() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  const toast = document.getElementById('toast');
  let toastTimer;
  const say = (msg) => {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  };

  let lenis = null;
  if (!REDUCE) {
    try {
      lenis = new Lenis({ lerp: 0.08, smoothWheel: true, wheelMultiplier: 0.8 });
      const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    } catch (e) {
      lenis = null;
    }
  }
  const scrollToY = (y) => {
    window.dispatchEvent(new Event('nav:manual'));
    if (lenis) lenis.scrollTo(y, { duration: 0.9 });
    else window.scrollTo({ top: y, behavior: REDUCE ? 'auto' : 'smooth' });
  };

  const menu = document.getElementById('menu');
  const menuBtn = document.getElementById('menuBtn');
  const menuClose = document.getElementById('menuClose');

  const startLenisSafely = () => {
    if (lenis && !document.querySelector('dialog[open]')) {
      lenis.start();
    }
  };

  const setMenu = (open) => {
    if (!menu) return;
    if (open) {
      menuBtn?.setAttribute('aria-expanded', 'true');
      if (typeof menu.showModal === 'function') {
        if (!menu.open) menu.showModal();
      } else {
        menu.setAttribute('open', '');
      }
      if (lenis) lenis.stop();
    } else {
      menuBtn?.setAttribute('aria-expanded', 'false');
      if (typeof menu.close === 'function') {
        if (menu.open) menu.close();
      } else {
        menu.removeAttribute('open');
      }
      startLenisSafely();
    }
  };

  menu?.addEventListener('close', () => {
    menuBtn?.setAttribute('aria-expanded', 'false');
    startLenisSafely();
  });

  menuBtn?.addEventListener('click', () => {
    setMenu(!menu.open);
  });
  menuClose?.addEventListener('click', () => {
    setMenu(false);
  });

  // Dismiss on blank backdrop space click
  menu?.addEventListener('click', (e) => {
    if (e.target === menu) {
      setMenu(false);
    }
  });

  // Automatically close drawer if viewport expands past mobile breakpoint
  const mql = window.matchMedia('(max-width: 1060px)');
  mql.addEventListener('change', (e) => {
    if (!e.matches && menu?.open) {
      setMenu(false);
    }
  });

  const track = document.getElementById('top');
  track.style.height = TRACK_VH + 'vh';
  const progressToY = (p) => track.offsetTop + (track.offsetHeight - innerHeight) * p;

  document.querySelectorAll('[data-scramble]').forEach(a => {
    const t = a.textContent;
    a.addEventListener('mouseenter', () => scramble(a, t));
  });

  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      if (id === 'top') {
        e.preventDefault(); setMenu(false); scrollToY(0); history.replaceState(null, '', '#top'); return;
      }
      if (id === 'tracks') {
        e.preventDefault(); setMenu(false); scrollToY(progressToY(CHAPTERS[4].go)); history.replaceState(null, '', '#tracks'); return;
      }
      if (id === 'gallery') {
        e.preventDefault();
        setMenu(false);
        scrollToY(progressToY(CHAPTERS[3].go));
        history.replaceState(null, '', '#gallery');
        return;
      }
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      e.preventDefault();
      setMenu(false);
      const y = target.getBoundingClientRect().top + window.scrollY;
      scrollToY(Math.max(0, y));
      history.replaceState(null, '', `#${id}`);
    });
  });

  return {
    lenis,
    say,
    track,
    scrollToY,
    progressToY,
    pauseScroll: () => lenis?.stop(),
    resumeScroll: startLenisSafely,
  };
}
