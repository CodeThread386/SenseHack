import { REGISTRATION_FORMS, CONTACT_EMAIL } from '../config.js';
import { G, warp as timelineAt } from '../lib/timeline.js';
import { startGlyph } from './glyph.js';

export function initSite(shell) {
  startGlyph();
  initScheduleTabs();

  const $ = (id) => document.getElementById(id);

  function hasSeenAnnouncement() {
    try { return sessionStorage.getItem('sh_announcement_seen') === '1'; } catch { return false; }
  }
  function markAnnouncementSeen() {
    try { sessionStorage.setItem('sh_announcement_seen', '1'); } catch {}
  }

  const announcement = $('announcementDialog');
  const announcementClose = $('announcementClose');
  const announcementDownload = $('announcementDownload');

  function closeAnnouncement() {
    markAnnouncementSeen();
    if (typeof announcement?.close === 'function') announcement.close();
    else announcement?.removeAttribute('open');
    shell?.resumeScroll();
  }

  window.addEventListener('boot:done', () => {
    if (announcement && !hasSeenAnnouncement() && !announcement.open) {
      shell?.pauseScroll();
      if (typeof announcement.showModal === 'function') announcement.showModal();
      else announcement.setAttribute('open', '');
    }
  });

  announcementClose?.addEventListener('click', closeAnnouncement);
  announcementDownload?.addEventListener('click', closeAnnouncement);
  announcement?.addEventListener('close', () => {
    markAnnouncementSeen();
    shell?.resumeScroll();
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    announcement?.addEventListener('click', (e) => {
      if (e.target !== announcement) return;
      const rect = announcement.getBoundingClientRect();
      const isOutside = (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
      if (isOutside) {
        closeAnnouncement();
      }
    });
  }

  // 1. Registration Links Configuration
  document.querySelectorAll('.form-link').forEach(link => {
    const key = link.dataset.form;
    const url = REGISTRATION_FORMS[key];
    if (url) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } else {
      link.addEventListener('click', event => {
        event.preventDefault();
        alert(`The ${key.replace(/([A-Z])/g,' $1').toLowerCase()} Google Form URL has not been configured in src/config.js.`);
      });
    }
  });

  // 2. Query Submission Form (delivered to ieee@vit.ac.in)
  const form = $('queryForm');
  if (form) {
    const feedback = $('formFeedback');
    const emailInput = $('queryEmail');
    const messageInput = $('queryMessage');

    function clearFieldValidation(input) {
      if (!input) return;
      input.removeAttribute('aria-invalid');
      if (input.getAttribute('aria-describedby') === 'formFeedback') {
        input.removeAttribute('aria-describedby');
      }
      if (feedback && !form.querySelector('[aria-invalid="true"]')) {
        feedback.textContent = '';
        feedback.className = 'form-feedback';
      }
    }

    emailInput?.addEventListener('input', () => clearFieldValidation(emailInput));
    messageInput?.addEventListener('input', () => clearFieldValidation(messageInput));

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('querySubmit');

      const email = emailInput ? emailInput.value.trim() : '';
      const message = messageInput ? messageInput.value.trim() : '';
      const honeypot = form.querySelector('input[name="website"]')?.value;

      if (honeypot) return; // bot submission ignored

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (feedback) {
          feedback.className = 'form-feedback error';
          feedback.textContent = 'Please enter a valid email address.';
        }
        emailInput?.setAttribute('aria-invalid', 'true');
        emailInput?.setAttribute('aria-describedby', 'formFeedback');
        clearFieldValidation(messageInput);
        if (emailInput) emailInput.focus();
        return;
      }

      if (!message || message.length < 8) {
        if (feedback) {
          feedback.className = 'form-feedback error';
          feedback.textContent = 'Please write a query of at least 8 characters.';
        }
        messageInput?.setAttribute('aria-invalid', 'true');
        messageInput?.setAttribute('aria-describedby', 'formFeedback');
        clearFieldValidation(emailInput);
        if (messageInput) messageInput.focus();
        return;
      }

      button.disabled = true;
      const originalText = button.innerHTML;
      button.innerHTML = '<span class="btn-text">Sending query…</span> <span class="btn-spinner" aria-hidden="true"></span>';
      if (feedback) {
        feedback.className = 'form-feedback';
        feedback.textContent = 'Sending your query to ieee@vit.ac.in…';
      }

      let sent = false;
      const to = CONTACT_EMAIL;

      // 1) Our own endpoint (Resend) when it is configured on the server
      try {
        const apiRes = await fetch('/api/send-query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, message })
        });
        if (apiRes.ok) {
          sent = true;
        } else if (apiRes.status === 400 || apiRes.status === 429) {
          const errData = await apiRes.json().catch(() => ({}));
          if (feedback) {
            feedback.className = 'form-feedback error';
            feedback.textContent = errData.error || 'Please check your query.';
          }
          button.disabled = false;
          button.innerHTML = originalText;
          return;
        }
      } catch (err) { /* fall through to mailto */ }

      if (sent) {
        if (feedback) {
          feedback.className = 'form-feedback success';
          feedback.textContent = `Query sent to ${to}. Our team will reply by email.`;
        }
        clearFieldValidation(emailInput);
        clearFieldValidation(messageInput);
        form.reset();
      } else {
        if (feedback) {
          feedback.className = 'form-feedback error';
          feedback.textContent = '';
          const mailHref = `mailto:${to}?subject=${encodeURIComponent("SenseHack '26 query from " + email)}&body=${encodeURIComponent(message + '\n\nReply to: ' + email)}`;
          const a = document.createElement('a');
          a.className = 'email-inline-link';
          a.href = mailHref;
          a.textContent = `Email ${to} directly ↗`;
          feedback.append(document.createTextNode('Web form unavailable right now. '), a);
        }
      }

      button.disabled = false;
      button.innerHTML = originalText;
    });
  }

  // 3. Navigation Link Highlighting via rAF-throttled scrollspy
  const navLinks = [...document.querySelectorAll('.links a')];
  const menuLinks = [...document.querySelectorAll('.menu-nav > a')];
  const allNavLinks = [...navLinks, ...menuLinks];
  const siteEl = $('site');
  const trackEl = $('top');
  const contactEl = $('contact');
  const pgSections = [...document.querySelectorAll('#site .pg')];

  function updateScrollspy() {
    if (!allNavLinks.length) return;
    let activeId = '';
    if (siteEl && siteEl.getBoundingClientRect().top > window.innerHeight * 0.45) {
      if (trackEl) {
        const trackRect = trackEl.getBoundingClientRect();
        const trackMax = trackRect.height - window.innerHeight;
        const pr = trackMax > 0 ? Math.min(1, Math.max(0, -trackRect.top / trackMax)) : 0;
        const { g } = timelineAt(pr);
        if (g >= G.gallery[0] && g <= G.gallery[1]) activeId = 'gallery';
        else if (g >= G.travel2[1] - .02 && g <= G.disks[1]) activeId = 'tracks';
      }
    } else {
      const triggerY = window.innerHeight * 0.4;
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24 ||
          (contactEl && contactEl.getBoundingClientRect().top <= triggerY)) {
        activeId = 'contact';
      } else {
        for (const sec of pgSections) {
          if (sec.getBoundingClientRect().top <= triggerY) activeId = sec.id;
        }
      }
    }
    allNavLinks.forEach(a => {
      const match = Boolean(activeId) && a.getAttribute('href') === `#${activeId}`;
      a.classList.toggle('on', match);
      if (match) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }

  let spyRaf = 0;
  const scheduleScrollspy = () => {
    if (spyRaf) return;
    spyRaf = requestAnimationFrame(() => {
      spyRaf = 0;
      updateScrollspy();
    });
  };
  window.addEventListener('scroll', scheduleScrollspy, { passive: true });
  window.addEventListener('resize', scheduleScrollspy, { passive: true });
  updateScrollspy();
}

function initScheduleTabs() {
  const tabs = Array.from(document.querySelectorAll('.sched-tab'));
  if (!tabs.length) return;

  function selectTab(tabToSelect) {
    tabs.forEach(tab => {
      const isSelected = tab === tabToSelect;
      tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      tab.setAttribute('tabindex', isSelected ? '0' : '-1');

      const panelId = tab.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) {
        if (isSelected) {
          panel.removeAttribute('hidden');
        } else {
          panel.setAttribute('hidden', 'until-found');
        }
      }
    });
  }

  document.querySelectorAll('.sched-panel').forEach(panel => {
    panel.addEventListener('beforematch', () => {
      const tabId = panel.getAttribute('aria-labelledby');
      const tab = document.getElementById(tabId);
      if (tab) selectTab(tab);
    });
  });

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      selectTab(tab);
    });

    tab.addEventListener('keydown', (event) => {
      let targetIndex = null;
      if (event.key === 'ArrowRight') {
        targetIndex = (index + 1) % tabs.length;
      } else if (event.key === 'ArrowLeft') {
        targetIndex = (index - 1 + tabs.length) % tabs.length;
      } else if (event.key === 'Home') {
        targetIndex = 0;
      } else if (event.key === 'End') {
        targetIndex = tabs.length - 1;
      }

      if (targetIndex !== null) {
        event.preventDefault();
        const nextTab = tabs[targetIndex];
        selectTab(nextTab);
        nextTab.focus();
      }
    });
  });
}
