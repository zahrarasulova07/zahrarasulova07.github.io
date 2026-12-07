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

  initHeader();
  initNav();
})();
