(() => {
  const STORAGE_KEY = 'qumo-injection-lab-results-v1';
  const RESULT_LABELS = { pass: 'Passed', fail: 'Failed' };
  const cards = [...document.querySelectorAll('.test-card')];
  const countEl = document.getElementById('progress-count');
  const fillEl = document.getElementById('score-fill');
  const resetButton = document.getElementById('reset-results');
  if (!cards.length || !countEl || !fillEl) return;

  let results = load();

  function load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
    } catch {
      // Private browsing or blocked storage: the checklist still works for
      // this visit, it just will not be remembered after a reload.
    }
  }

  function render() {
    let passed = 0;
    for (const card of cards) {
      const id = card.dataset.test;
      const result = results[id] === 'pass' || results[id] === 'fail' ? results[id] : '';
      if (result === 'pass') passed += 1;
      card.classList.toggle('passed', result === 'pass');
      card.classList.toggle('failed', result === 'fail');
      for (const button of card.querySelectorAll('.result-button')) {
        button.setAttribute(
          'aria-pressed',
          String(button.dataset.result === result && Boolean(result)),
        );
      }
      const stateEl = card.querySelector('.result-state');
      if (stateEl) {
        stateEl.textContent = result ? RESULT_LABELS[result] : 'Not tested yet';
      }
    }
    countEl.textContent = `${passed} of ${cards.length} passed`;
    fillEl.style.width = `${cards.length ? (passed / cards.length) * 100 : 0}%`;
  }

  for (const card of cards) {
    for (const button of card.querySelectorAll('.result-button')) {
      button.addEventListener('click', () => {
        const id = card.dataset.test;
        const value = button.dataset.result;
        if (results[id] === value) delete results[id];
        else results[id] = value;
        save();
        render();
      });
    }
  }

  if (resetButton) {
    resetButton.addEventListener('click', () => {
      results = {};
      save();
      render();
    });
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    const copied = document.execCommand('copy');
    helper.remove();
    if (!copied) throw new Error('Copy failed');
  }

  for (const button of document.querySelectorAll('.copy-button')) {
    let resetTimer = 0;
    button.addEventListener('click', async () => {
      const original = button.dataset.label || button.textContent;
      button.dataset.label = original;
      try {
        await copyText(button.dataset.copy || '');
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy failed';
      }
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        button.textContent = original;
      }, 1300);
    });
  }

  render();
})();
