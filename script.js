(() => {
  const root = document.documentElement;
  const scriptURL = document.currentScript?.src;

  function whenReady(init) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }

  const themeKey = 'portfolio-theme';

  function restoreTheme() {
    try {
      root.dataset.theme = localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark';
    } catch {
      // The theme can still change for this page when storage is unavailable.
    }
  }

  restoreTheme();

  whenReady(function () {
    const toggle = document.querySelector('.theme-toggle');
    if (!toggle) return;

    function syncToggle() {
      const light = root.dataset.theme === 'light';
      toggle.setAttribute('aria-pressed', String(light));
      toggle.title = light ? 'Switch to dark mode' : 'Switch to light mode';
    }

    toggle.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      syncToggle();
      try {
        localStorage.setItem(themeKey, root.dataset.theme);
      } catch {
        // Keep the current page's theme if saving fails.
      }
    });

    window.addEventListener('pageshow', event => {
      if (!event.persisted) return;
      restoreTheme();
      syncToggle();
    });

    window.addEventListener('storage', event => {
      if (event.key !== themeKey && event.key !== null) return;
      restoreTheme();
      syncToggle();
    });

    syncToggle();
    toggle.hidden = false;
  });

  function reserveFirstPaint() {
    const path = location.pathname.replace(/\/index\.html$/, '/');
    const key = 'portfolio-swarm-v3:' + path;
    try {
      if (location.hash || document.hidden ||
          matchMedia('(prefers-reduced-motion: reduce)').matches ||
          performance.getEntriesByType('navigation')[0]?.type === 'back_forward' ||
          localStorage.getItem(key)) return () => {};
      localStorage.setItem(key, 'seen');

      const listeners = new AbortController();
      const options = { capture: true, signal: listeners.signal };
      const timer = setTimeout(release, 900);

      function release() {
        clearTimeout(timer);
        listeners.abort();
        if (root.dataset.swarm !== 'pending') return;
        delete root.dataset.swarm;
        if (document.activeElement?.classList.contains('swarm-skip')) {
          document.querySelector('.nav-logo')?.focus({ preventScroll: true });
        }
        document.dispatchEvent(new Event('swarm:end'));
      }

      document.addEventListener('swarm:ready', release, options);
      document.addEventListener('click', release, options);
      document.addEventListener('focusin', event => {
        if (!event.target.classList.contains('swarm-skip')) release();
      }, options);
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') release();
      }, options);
      window.addEventListener('pagehide', release, options);
      root.dataset.swarm = 'pending';
      return release;
    } catch {
      delete root.dataset.swarm;
      return () => {};
    }
  }

  const release = scriptURL ? reserveFirstPaint() : () => {};

  /* ============================================================
     TERMINAL GREETING — typewriter cycling through languages
     ============================================================ */
  whenReady(function () {
    const phrases = [
      'Hi, I\'m',                    // English
      'console.log("Hi, I\'m")',     // JavaScript
      'Hola, soy',                   // Spanish
      'print("Hi, I\'m")',           // Python
      'Bonjour, je suis',            // French
      'echo "Hi, I\'m"',             // Bash
      'مرحباً، أنا',                  // Arabic
      'printf("Hi, I\'m");',         // C
      'Ciao, sono',                  // Italian
      'puts "Hi, I\'m"',             // Ruby
      'ہیلو، میں',                   // Urdu
      'fmt.Println("Hi, I\'m")',     // Go
    ];

    const el = document.getElementById('greeting-text');
    if (!el) return;

    const TYPE_MS = 65;   // ms per character typed
    const DEL_MS = 35;   // ms per character deleted
    const PAUSE = 1800; // ms to hold the full phrase
    const GAP = 400;  // ms pause after fully deleted

    let phraseIndex = 0;
    let charIndex = 0;
    let deleting = false;
    let timer;
    let due;
    let remaining = 600;
    let held = Boolean(document.documentElement.dataset.swarm);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');

    function schedule(delay) {
      due = performance.now() + delay;
      timer = setTimeout(tick, delay);
    }

    function pause() {
      if (timer === undefined) return;
      remaining = Math.max(0, due - performance.now());
      clearTimeout(timer);
      timer = undefined;
    }

    function resume() {
      if (timer === undefined && !held && !motion.matches) schedule(remaining);
    }

    function tick() {
      timer = undefined;
      const current = phrases[phraseIndex];

      if (!deleting) {
        // Type forward
        charIndex++;
        el.textContent = current.slice(0, charIndex);

        if (charIndex === current.length) {
          // Fully typed — pause then start deleting
          deleting = true;
          schedule(PAUSE);
          return;
        }
        schedule(TYPE_MS);
      } else {
        // Delete backward
        charIndex--;
        el.textContent = current.slice(0, charIndex);

        if (charIndex === 0) {
          // Fully deleted — move to next phrase
          deleting = false;
          phraseIndex = (phraseIndex + 1) % phrases.length;
          schedule(GAP);
          return;
        }
        schedule(DEL_MS);
      }
    }

    function syncMotion() {
      if (motion.matches) {
        pause();
        el.textContent = phrases[0];
      } else {
        el.textContent = phrases[phraseIndex].slice(0, charIndex);
        resume();
      }
    }

    document.addEventListener('swarm:start', () => {
      held = true;
      pause();
    });
    document.addEventListener('swarm:terminal', () => {
      if (charIndex === 0 && phraseIndex === 0) remaining = Math.min(remaining, TYPE_MS);
      held = false;
      resume();
    });
    document.addEventListener('swarm:end', () => {
      held = false;
      resume();
    });
    if (motion.addEventListener) motion.addEventListener('change', syncMotion);
    else motion.addListener(syncMotion);
    syncMotion();
  });


  /* ============================================================
     HERO GLOW — radial gradient follows mouse
     ============================================================ */
  whenReady(function () {
    const hero = document.getElementById('hero');
    if (!hero) return;

    let rafId = null;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');

    hero.addEventListener('mousemove', function (e) {
      const intro = document.documentElement.dataset.swarm;
      if (rafId || motion.matches || intro === 'pending' || intro === 'building') return;
      rafId = requestAnimationFrame(function () {
        const rect = hero.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        hero.style.setProperty('--glow-x', x.toFixed(2) + '%');
        hero.style.setProperty('--glow-y', y.toFixed(2) + '%');
        rafId = null;
      });
    });

    // Reset to center when mouse leaves
    hero.addEventListener('mouseleave', function () {
      hero.style.setProperty('--glow-x', '50%');
      hero.style.setProperty('--glow-y', '35%');
    });
  });


  /* ============================================================
     NAV — hamburger toggle + active link on scroll
     ============================================================ */
  whenReady(function () {
    const toggle = document.querySelector('.nav-toggle');
    const navLinks = document.querySelector('.nav-links');
    const links = document.querySelectorAll('.nav-links a');
    if (!toggle || !navLinks) return;

    // Hamburger open / close
    toggle.addEventListener('click', function () {
      const isOpen = navLinks.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen);
    });

    function closeMenu() {
      navLinks.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    }

    // Reset the nav for the top of the page when replay takes over.
    links.forEach(link => link.addEventListener('click', closeMenu));
    document.addEventListener('swarm:start', () => {
      closeMenu();
      links.forEach(link => link.classList.remove('active'));
    });

    // Active link highlight on scroll
    const sections = document.querySelectorAll('main section[id]');
    if (!sections.length) return;

    function onScroll() {
      const scrollY = window.scrollY + 80;
      sections.forEach(function (section) {
        const top = section.offsetTop;
        const height = section.offsetHeight;
        const id = section.getAttribute('id');
        const link = document.querySelector('.nav-links a[href="#' + id + '"]');
        if (link) {
          if (scrollY >= top && scrollY < top + height) {
            links.forEach(function (l) { l.classList.remove('active'); });
            link.classList.add('active');
          }
        }
      });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  });

  /* ============================================================
     CONTACT DROPDOWN
     ============================================================ */
  whenReady(function () {
    const dropdown = document.querySelector('.contact-dropdown');
    if (!dropdown) return;

    const toggle = dropdown.querySelector('.contact-dropdown-toggle');
    if (!toggle) return;

    // Toast
    const toast = document.createElement('div');
    toast.className = 'copy-toast';
    document.body.appendChild(toast);
    let toastTimer;

    function showToast(msg) {
      clearTimeout(toastTimer);
      toast.textContent = msg;
      toast.classList.add('show');
      toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2000);
    }

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = dropdown.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open);
    });

    // Copy-to-clipboard buttons
    dropdown.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigator.clipboard.writeText(btn.dataset.copy).then(function () {
          showToast(btn.dataset.label + ' copied to clipboard');
        });
        dropdown.classList.remove('open');
        toggle.setAttribute('aria-expanded', false);
      });
    });

    // Close on outside click
    document.addEventListener('click', function () {
      dropdown.classList.remove('open');
      toggle.setAttribute('aria-expanded', false);
    });
  });


  /* ============================================================
     PROJECT CARDS — click anywhere on card to open live demo
     ============================================================ */
  whenReady(function () {
    document.querySelectorAll('.project-card[data-href]').forEach(function (card) {
      card.addEventListener('click', function (e) {
        if (e.target.closest('a')) return;
        window.open(card.dataset.href, '_blank', 'noopener,noreferrer');
      });
    });
  });

  whenReady(function loadSwarm() {
    if (!scriptURL || !document.querySelector('main')) {
      release();
      return;
    }

    const controls = document.createElement('template');
    controls.innerHTML = `
      <button type="button" class="swarm-skip" hidden>Skip intro</button>
      <button type="button" class="swarm-replay" aria-label="Replay intro" hidden>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
          stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 11a8 8 0 1 1 2 6.3M4 5v6h6" />
        </svg>
        <span aria-hidden="true">Replay intro</span>
      </button>
    `;
    document.body.prepend(controls.content);

    const engine = document.createElement('script');
    engine.src = new URL('swarm.js', scriptURL).href;
    engine.addEventListener('error', release, { once: true });
    document.head.append(engine);
  });
})();
