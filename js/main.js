/* Zahra Rasulova portfolio — all site behaviour lives here. */
(function () {
  'use strict';

  /* Sticky header: add a hairline + shadow once the page has scrolled. */
  function initHeader() {
    var header = document.querySelector('.site-header');
    if (!header) return;

    var ticking = false;
    function update() {
      header.classList.toggle('site-header--scrolled', window.scrollY > 4);
      ticking = false;
    }

    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });

    update();
  }

  /* Mobile navigation: progressive enhancement. Without JS the links
     simply stay visible; with JS a toggle button collapses them. */
  function initNav() {
    var nav = document.querySelector('.nav');
    if (!nav) return;

    var toggle = nav.querySelector('.nav__toggle');
    var menu = nav.querySelector('.nav__list');
    if (!toggle || !menu) return;

    var desktop = window.matchMedia('(min-width: 40em)');

    function isOpen() {
      return toggle.getAttribute('aria-expanded') === 'true';
    }

    function setOpen(open, returnFocus) {
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('nav--open', open);
      if (!open && returnFocus) toggle.focus();
    }

    toggle.hidden = false;
    nav.classList.add('nav--enhanced');

    toggle.addEventListener('click', function () {
      setOpen(!isOpen(), false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isOpen()) setOpen(false, true);
    });

    document.addEventListener('click', function (event) {
      if (isOpen() && !nav.contains(event.target)) setOpen(false, false);
    });

    menu.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false, false);
    });

    /* Tabbing out of the open menu closes it. */
    nav.addEventListener('focusout', function (event) {
      if (isOpen() && event.relatedTarget && !nav.contains(event.relatedTarget)) {
        setOpen(false, false);
      }
    });

    desktop.addEventListener('change', function (event) {
      if (event.matches) setOpen(false, false);
    });
  }

  /* Home hero — the site's one motion moment: the name decrypts letter by
     letter, then a rose brushstroke is painted beneath it. Plays once per
     visit; with reduced motion the name is shown as-is and the stroke fades. */
  var DECRYPT = {
    glyphs: '01<>/\\{}[]#%&*+=?$_',
    startDelay: 140,   // ms before the first letter settles
    stagger: 48,       // ms between letters settling
    jitter: 40,        // ms of random variation per letter
    swapEvery: 60,     // ms between glyph changes on unsettled letters
    fontWait: 500,     // ms max to wait for the display font
    storageKey: 'zr-intro-played'
  };

  function randomGlyph() {
    return DECRYPT.glyphs.charAt(Math.floor(Math.random() * DECRYPT.glyphs.length));
  }

  function hasPlayed() {
    try { return window.sessionStorage.getItem(DECRYPT.storageKey) === '1'; }
    catch (error) { return false; }
  }

  function markPlayed() {
    try { window.sessionStorage.setItem(DECRYPT.storageKey, '1'); }
    catch (error) { /* storage unavailable: the intro may replay, harmless */ }
  }

  function initHeroIntro() {
    var title = document.querySelector('[data-decrypt]');
    if (!title) return;

    var stroke = document.querySelector('.hero__stroke');
    var text = title.textContent.trim();
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var played = hasPlayed();

    function paintStroke(animate) {
      if (!stroke) return;
      stroke.classList.add('brush-stroke--painted');
      if (animate) stroke.classList.add('brush-stroke--animate');
    }

    if (played || reduceMotion) {
      paintStroke(!played);
      markPlayed();
      return;
    }
    markPlayed();

    /* Screen readers read the plain name; the scramble layer is hidden from them. */
    var label = document.createElement('span');
    label.className = 'visually-hidden';
    label.textContent = text;

    var layer = document.createElement('span');
    layer.className = 'cipher';
    layer.setAttribute('aria-hidden', 'true');

    var letters = [];
    text.split(' ').forEach(function (word, wordIndex) {
      if (wordIndex > 0) layer.appendChild(document.createTextNode(' '));
      var wordEl = document.createElement('span');
      wordEl.className = 'cipher__word';

      Array.from(word).forEach(function (char) {
        var charEl = document.createElement('span');
        charEl.className = 'cipher__char cipher__char--pending';
        var finalEl = document.createElement('span');
        finalEl.className = 'cipher__final';
        finalEl.textContent = char;
        var glyphEl = document.createElement('span');
        glyphEl.className = 'cipher__glyph';
        glyphEl.textContent = randomGlyph();
        charEl.append(finalEl, glyphEl);
        wordEl.appendChild(charEl);

        letters.push({
          el: charEl,
          glyph: glyphEl,
          settleAt: DECRYPT.startDelay + letters.length * DECRYPT.stagger +
            Math.random() * DECRYPT.jitter
        });
      });

      layer.appendChild(wordEl);
    });

    title.replaceChildren(label, layer);

    function run() {
      var startTime = null;
      var lastSwap = 0;
      var remaining = letters.length;

      function frame(now) {
        if (startTime === null) startTime = now;
        var elapsed = now - startTime;
        var swap = now - lastSwap >= DECRYPT.swapEvery;
        if (swap) lastSwap = now;

        letters.forEach(function (letter) {
          if (!letter.glyph) return;
          if (elapsed >= letter.settleAt) {
            letter.glyph.remove();
            letter.glyph = null;
            letter.el.classList.remove('cipher__char--pending');
            remaining -= 1;
          } else if (swap) {
            letter.glyph.textContent = randomGlyph();
          }
        });

        if (remaining > 0) {
          window.requestAnimationFrame(frame);
        } else {
          paintStroke(true);
          /* Restore plain text once settled so the font's kerning returns. */
          window.setTimeout(function () { title.textContent = text; }, 400);
        }
      }

      window.requestAnimationFrame(frame);
    }

    var fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
    var timeout = new Promise(function (resolve) {
      window.setTimeout(resolve, DECRYPT.fontWait);
    });
    Promise.race([fontsReady, timeout]).then(run);
  }

  /* Video facade: show a local thumbnail until the visitor asks for the video,
     then load the privacy-friendly YouTube embed. Without JS the play control
     stays a link to the video on YouTube. */
  var EMBED_ALLOW = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';

  function playVideo(facade) {
    var id = facade.getAttribute('data-video-id');
    var title = facade.getAttribute('data-video-title') || 'YouTube video';

    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0';
    iframe.title = title;
    iframe.allow = EMBED_ALLOW;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allowFullscreen = true;

    facade.replaceChildren(iframe);
    iframe.focus();
  }

  function initVideoFacades() {
    document.querySelectorAll('.video-facade[data-video-id]').forEach(function (facade) {
      var link = facade.querySelector('.video-facade__play');
      if (!link) return;

      /* Upgrade the fallback link to a real button (Enter and Space both work). */
      var button = document.createElement('button');
      button.type = 'button';
      button.className = link.className;
      button.setAttribute('aria-label', 'Play video: ' + facade.getAttribute('data-video-title'));
      while (link.firstChild) button.appendChild(link.firstChild);
      link.replaceWith(button);

      button.addEventListener('click', function () {
        playVideo(facade);
      });
    });
  }

  initHeader();
  initNav();
  initHeroIntro();
  initVideoFacades();
})();
