/* Game page: mode tabs (Rooftop Run / Capture the Flag).
   ARIA tabs pattern; the chosen mode is remembered for the visit, and the
   other games hear about changes through a "game:modechange" event. */
(function () {
  'use strict';

  var tablist = document.querySelector('[data-mode-tabs]');
  if (!tablist) return;

  var STORAGE_KEY = 'zr-game-mode';
  var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
  var modes = tabs.map(function (tab) { return tab.getAttribute('data-mode'); });

  function panelFor(tab) {
    return document.getElementById(tab.getAttribute('aria-controls'));
  }

  function select(mode, moveFocus) {
    tabs.forEach(function (tab) {
      var selected = tab.getAttribute('data-mode') === mode;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panelFor(tab).hidden = !selected;
      if (selected && moveFocus) tab.focus();
    });
    try { window.sessionStorage.setItem(STORAGE_KEY, mode); } catch (error) { /* not remembered */ }
    document.dispatchEvent(new CustomEvent('game:modechange', { detail: { mode: mode } }));
  }

  tabs.forEach(function (tab, index) {
    panelFor(tab).setAttribute('role', 'tabpanel');
    tab.addEventListener('click', function () { select(modes[index], false); });
    tab.addEventListener('keydown', function (event) {
      var next = null;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === null) return;
      event.preventDefault();
      select(modes[next], true);
    });
  });

  var saved = null;
  try { saved = window.sessionStorage.getItem(STORAGE_KEY); } catch (error) { /* default below */ }
  tablist.hidden = false;
  select(modes.indexOf(saved) > -1 ? saved : 'runner', false);
})();

/* Capture the Flag: Zahra — five beginner security puzzles that unlock the
   profile vault. Progress lives in sessionStorage; everything works with
   keyboard and screen readers (results are announced in a live region). */
(function () {
  'use strict';

  var root = document.querySelector('[data-game]');
  if (!root) return;

  var STORAGE_KEY = 'zr-ctf-v1';
  var POINTS = { solved: 100, hinted: 50, skipped: 0 };
  var MAX_SCORE = 500;

  /* Uppercase letters and digits only, so "ada university" === "ADA-UNIVERSITY". */
  function letters(value) {
    return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  var CHALLENGES = [
    {
      id: 'caesar',
      name: 'Education',
      flag: 'flag{ROT3}',
      check: function (form) {
        return letters(form.elements.answer.value) === 'ADAUNIVERSITY';
      },
      success: 'Decrypted. Julius Caesar would be proud.'
    },
    {
      id: 'packets',
      name: 'Achievements',
      flag: 'flag{OPEN_WIRE}',
      check: function (form) {
        var value = letters(form.elements.answer.value);
        return value === 'FLAGOPENWIRE' || value === 'OPENWIRE';
      },
      success: 'Caught in the clear. This is exactly why HTTPS exists.'
    },
    {
      id: 'tools',
      name: 'Tools & Technologies',
      flag: 'flag{SCAN_SNIFF_PROXY}',
      check: function (form) {
        var f = form.elements;
        return f.capture.value === 'Wireshark' && f.ports.value === 'Nmap' && f.proxy.value === 'Burp Suite';
      },
      success: 'Perfect match. Every tool has its job.'
    },
    {
      id: 'password',
      name: 'Soft Skills',
      flag: 'flag{ENTROPY}',
      check: function (form) {
        return form.elements.password.value === 'b';
      },
      success: 'Spotted. Long and unpredictable beats short and famous.'
    },
    {
      id: 'final',
      name: 'Languages',
      flag: 'flag{PROFILE_CAPTURED}',
      check: function (form) {
        return letters(form.elements.answer.value) === 'ROSE';
      },
      success: 'Key accepted: ROSE. The vault is open.'
    }
  ];

  var MESSAGES = {
    wrongFirst: 'Not quite. A hint just appeared below.',
    wrongAgain: 'Still not it. Lean on the hint and try again.',
    skipped: 'Skipped, no shame. Here’s the flag so you can keep going.',
    emptyText: 'Type an answer first.',
    emptySelect: 'Pick a tool for every job first.',
    emptyRadio: 'Choose one password first.',
    restarted: 'New game. All five sections are locked again.'
  };

  /* Elements ------------------------------------------------------------- */
  var hud = root.querySelector('[data-hud]');
  var progress = root.querySelector('.progress');
  var progressText = root.querySelector('[data-progress-text]');
  var scoreText = root.querySelector('[data-score]');
  var live = root.querySelector('[data-live]');

  var resultEl = root.querySelector('[data-result]');
  var resultTitle = resultEl.querySelector('[data-result-title]');
  var resultMessage = resultEl.querySelector('[data-result-message]');
  var resultFlag = resultEl.querySelector('[data-result-flag]');
  var resultPoints = resultEl.querySelector('[data-result-points]');
  var nextButton = resultEl.querySelector('[data-next]');

  var summaryEl = root.querySelector('[data-summary]');
  var summaryScore = summaryEl.querySelector('[data-summary-score]');
  var summarySections = summaryEl.querySelector('[data-summary-sections]');
  var restartButton = summaryEl.querySelector('[data-restart]');

  var challengeEls = CHALLENGES.map(function (challenge) {
    return root.querySelector('[data-challenge="' + challenge.id + '"]');
  });
  var vaultItems = Array.prototype.slice.call(root.querySelectorAll('.vault__item'));
  var panels = challengeEls.concat([resultEl, summaryEl]);

  /* State ---------------------------------------------------------------- */
  function freshState() {
    return { results: [null, null, null, null, null], wrong: [0, 0, 0, 0, 0] };
  }

  function isValidState(candidate) {
    return candidate &&
      Array.isArray(candidate.results) && candidate.results.length === CHALLENGES.length &&
      Array.isArray(candidate.wrong) && candidate.wrong.length === CHALLENGES.length &&
      candidate.results.every(function (r) { return r === null || POINTS.hasOwnProperty(r); });
  }

  function loadState() {
    try {
      var saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY));
      return isValidState(saved) ? saved : freshState();
    } catch (error) {
      return freshState();
    }
  }

  function saveState() {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      /* Storage unavailable (private mode, quota): the game still works, it just won't resume. */
    }
  }

  var state = loadState();

  function currentIndex() {
    var index = state.results.indexOf(null);
    return index === -1 ? CHALLENGES.length : index;
  }

  function unlockedCount() {
    return state.results.filter(Boolean).length;
  }

  function score() {
    return state.results.reduce(function (sum, result) {
      return sum + (result ? POINTS[result] : 0);
    }, 0);
  }

  /* Helpers -------------------------------------------------------------- */
  function announce(message) {
    live.textContent = '';
    window.setTimeout(function () { live.textContent = message; }, 60);
  }

  function replayStroke(svg) {
    if (!svg) return;
    svg.classList.remove('brush-stroke--animate');
    void svg.getBoundingClientRect(); /* restart the animation */
    svg.classList.add('brush-stroke--painted', 'brush-stroke--animate');
  }

  function showOnly(panel) {
    panels.forEach(function (el) { el.hidden = el !== panel; });
  }

  function fields(form) {
    return Array.prototype.slice.call(form.querySelectorAll('input, select'));
  }

  /* Rendering ------------------------------------------------------------ */
  function updateHud() {
    var count = unlockedCount();
    progress.setAttribute('data-progress', String(count));
    progress.setAttribute('aria-valuenow', String(count));
    progress.setAttribute('aria-valuetext', count + ' of 5 sections');
    progressText.textContent = count + '/5';
    scoreText.textContent = String(score());
  }

  function renderVaultItem(index, animate) {
    var item = vaultItems[index];
    var open = Boolean(state.results[index]);

    item.classList.toggle('vault__item--open', open);
    item.classList.remove('vault__item--revealing');
    item.querySelectorAll('[data-lock]').forEach(function (el) { el.hidden = open; });
    item.querySelector('[data-content]').hidden = !open;

    if (open && animate) {
      void item.getBoundingClientRect();
      item.classList.add('vault__item--revealing');
    }
  }

  function resetForm(section) {
    var form = section.querySelector('form');
    form.reset();
    section.querySelector('[data-hint]').hidden = true;
    fields(form).concat(Array.prototype.slice.call(form.querySelectorAll('fieldset'))).forEach(function (el) {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    });
  }

  function fillFlagList(section) {
    var list = section.querySelector('[data-flag-list]');
    if (!list) return;
    list.replaceChildren();
    CHALLENGES.slice(0, -1).forEach(function (challenge) {
      var item = document.createElement('li');
      var code = document.createElement('code');
      code.textContent = challenge.flag;
      item.appendChild(code);
      list.appendChild(item);
    });
  }

  function showChallenge(index, moveFocus) {
    var section = challengeEls[index];
    resetForm(section);
    fillFlagList(section);
    showOnly(section);
    if (moveFocus) section.querySelector('.challenge__title').focus();
  }

  function showResult(index, outcome) {
    var challenge = CHALLENGES[index];
    var isLast = index === CHALLENGES.length - 1;

    resultTitle.textContent = challenge.name + ' unlocked';
    resultMessage.textContent = outcome === 'skipped' ? MESSAGES.skipped : challenge.success;
    resultFlag.textContent = challenge.flag;
    resultPoints.textContent = '+' + POINTS[outcome];
    nextButton.textContent = isLast ? 'See my profile' : 'Next challenge';

    showOnly(resultEl);
    replayStroke(resultEl.querySelector('.brush-stroke'));
    resultTitle.focus();
  }

  function verdict() {
    var skipped = state.results.filter(function (r) { return r === 'skipped'; }).length;
    if (score() === MAX_SCORE) return 'Flawless: not a single hint needed.';
    if (skipped === CHALLENGES.length) return 'You skipped your way in. Sneaky, and very on-theme.';
    if (skipped === 0) return 'Every flag captured by hand.';
    return 'Every flag counts, and skipping is a strategy too.';
  }

  function showSummary(moveFocus) {
    root.classList.add('game--complete');
    summarySections.replaceChildren();

    vaultItems.forEach(function (item, index) {
      var block = document.createElement('div');
      block.className = 'summary__section';
      var heading = document.createElement('h4');
      heading.textContent = CHALLENGES[index].name;
      block.appendChild(heading);
      var content = item.querySelector('[data-content]').cloneNode(true);
      while (content.firstChild) block.appendChild(content.firstChild);
      summarySections.appendChild(block);
    });

    summaryScore.textContent = 'You scored ' + score() + ' out of ' + MAX_SCORE + '. ' + verdict();
    showOnly(summaryEl);
    replayStroke(summaryEl.querySelector('.brush-stroke'));
    if (moveFocus) summaryEl.querySelector('.summary__title').focus();
  }

  /* Actions -------------------------------------------------------------- */
  function emptyMessage(form) {
    var unfilled = fields(form).filter(function (field) {
      if (field.type === 'radio') return !form.querySelector('input[type="radio"]:checked');
      return field.value.trim() === '';
    });
    if (!unfilled.length) return null;
    if (unfilled[0].tagName === 'SELECT') return { message: MESSAGES.emptySelect, field: unfilled[0] };
    if (unfilled[0].type === 'radio') return { message: MESSAGES.emptyRadio, field: unfilled[0] };
    return { message: MESSAGES.emptyText, field: unfilled[0] };
  }

  function revealHint(form) {
    var hint = form.querySelector('[data-hint]');
    hint.hidden = false;
    fields(form).forEach(function (field) {
      field.setAttribute('aria-describedby', hint.id);
      if (field.type === 'text') field.setAttribute('aria-invalid', 'true');
    });
  }

  function finish(index, outcome) {
    state.results[index] = outcome;
    saveState();
    updateHud();
    renderVaultItem(index, true);
    announce(outcome === 'skipped'
      ? 'Skipped. ' + CHALLENGES[index].name + ' unlocked.'
      : 'Correct, plus ' + POINTS[outcome] + ' points. ' + CHALLENGES[index].name + ' unlocked.');
    showResult(index, outcome);
  }

  function handleSubmit(index, event) {
    event.preventDefault();
    var form = event.currentTarget;

    var empty = emptyMessage(form);
    if (empty) {
      announce(empty.message);
      empty.field.focus();
      return;
    }

    if (CHALLENGES[index].check(form)) {
      finish(index, state.wrong[index] > 0 ? 'hinted' : 'solved');
      return;
    }

    state.wrong[index] += 1;
    saveState();
    revealHint(form);
    announce(state.wrong[index] === 1 ? MESSAGES.wrongFirst : MESSAGES.wrongAgain);
  }

  function restart() {
    state = freshState();
    saveState();
    root.classList.remove('game--complete');
    vaultItems.forEach(function (item, index) { renderVaultItem(index, false); });
    updateHud();
    showChallenge(0, true);
    announce(MESSAGES.restarted);
  }

  /* Init ----------------------------------------------------------------- */
  challengeEls.forEach(function (section, index) {
    section.querySelector('form').addEventListener('submit', function (event) {
      handleSubmit(index, event);
    });
    section.querySelector('[data-skip]').addEventListener('click', function () {
      finish(index, 'skipped');
    });
  });

  nextButton.addEventListener('click', function () {
    var index = currentIndex();
    if (index >= CHALLENGES.length) showSummary(true);
    else showChallenge(index, true);
  });

  restartButton.addEventListener('click', restart);

  hud.hidden = false;
  vaultItems.forEach(function (item, index) { renderVaultItem(index, false); });
  updateHud();

  var start = currentIndex();
  if (start >= CHALLENGES.length) showSummary(false);
  else showChallenge(start, false);
})();
