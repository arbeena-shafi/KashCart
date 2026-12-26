// customer/javascript/email-lowercase.js
// Robust helper to encourage/force lowercase emails across pages and modals.
// - Works for inputs present at load, added later, or inside modals (focusin + MutationObserver).
// - Shows inline hint or writes to #error-msg if present.
// - Auto-normalizes to lowercase on blur and blocks form submit if uppercase remains.

(function () {
  const HINT_ID_PREFIX = 'kc-email-lint-';
  const LOWERCASE_MESSAGE = 'Please use lowercase letters for the email (recommended).';
  const LOWERCASE_MESSAGE_SHORT = 'Use lowercase letters for the email.';

  // Return array of inputs to consider
  function findEmailInputs(root = document) {
    const byData = Array.from(root.querySelectorAll('input[data-email-field]'));
    if (byData.length) return byData;

    const byType = Array.from(root.querySelectorAll('input[type="email"]'));
    if (byType.length) return byType;

    // fallback to common username/email fields
    const byId = Array.from(root.querySelectorAll('#username, input[name="username"], input[name="email"]'));
    return byId;
  }

  // Create hint element (or reuse) and wire aria-describedby
  function ensureHint(input) {
    const existingId = input.getAttribute('aria-describedby');
    if (existingId) {
      const el = document.getElementById(existingId);
      if (el) return el;
    }

    // create a small hint after the input
    const hint = document.createElement('div');
    const hintId = HINT_ID_PREFIX + (input.id || Math.random().toString(36).slice(2, 8));
    hint.id = hintId;
    hint.style.fontSize = '13px';
    hint.style.marginTop = '6px';
    hint.style.display = 'none';
    hint.setAttribute('aria-live', 'polite');

    // insert after input
    if (input.nextSibling) input.parentNode.insertBefore(hint, input.nextSibling);
    else input.parentNode.appendChild(hint);

    input.setAttribute('aria-describedby', hintId);
    return hint;
  }

  // Show/hide message preferring #error-msg if present
  function showInlineMessage(input, text) {
    const shared = document.getElementById('error-msg');
    if (shared && (shared.tagName.toLowerCase() === 'p' || shared.tagName.toLowerCase() === 'div')) {
      shared.textContent = text;
      shared.style.color = '#d23f3f';
      return;
    }
    const hint = ensureHint(input);
    hint.textContent = text;
    hint.style.color = '#d23f3f';
    hint.style.display = 'block';
  }

  function clearInlineMessage(input) {
    const shared = document.getElementById('error-msg');
    if (shared && (shared.textContent || '').toLowerCase().includes('lower')) {
      shared.textContent = '';
    }
    const hint = ensureHint(input);
    hint.textContent = '';
    hint.style.display = 'none';
  }

  // Attach behavior to a single input (idempotent)
  function attachToInput(input) {
    if (!input || input.__kcEmailLowercaseAttached) return;
    input.__kcEmailLowercaseAttached = true;

    input.addEventListener('input', () => {
      const v = input.value || '';
      if (/[A-Z]/.test(v)) {
        showInlineMessage(input, LOWERCASE_MESSAGE);
        try { input.setCustomValidity('Email must be lowercase'); } catch (e) {}
      } else {
        clearInlineMessage(input);
        try { input.setCustomValidity(''); } catch (e) {}
      }
    });

    input.addEventListener('blur', () => {
      const v = input.value || '';
      if (/[A-Z]/.test(v)) {
        input.value = v.toLowerCase();
        clearInlineMessage(input);
        try { input.setCustomValidity(''); } catch (e) {}
      }
    });

    // If inside a form, ensure form submit is blocked when uppercase exists
    const form = input.form;
    if (form && !form.__kcEmailLowercaseFormHooked) {
      form.__kcEmailLowercaseFormHooked = true;
      form.addEventListener('submit', (ev) => {
        // find any email-like input in this form containing uppercase chars
        const offending = Array.from(form.querySelectorAll('input')).filter(i => {
          const t = (i.type || '').toLowerCase();
          if (t === 'email' || i.hasAttribute('data-email-field') || i.id === 'username' || i.name === 'username' || i.name === 'email') {
            return /[A-Z]/.test(i.value || '');
          }
          return false;
        });
        if (offending.length) {
          showInlineMessage(offending[0], LOWERCASE_MESSAGE_SHORT);
          try { offending[0].focus(); } catch (e) {}
          ev.preventDefault();
          ev.stopImmediatePropagation();
          return false;
        }
        return true;
      }, { capture: true });
    }
  }

  // Attach to inputs found under a root
  function attachToRoot(root = document) {
    const inputs = findEmailInputs(root);
    if (!inputs || !inputs.length) return;
    inputs.forEach(attachToInput);
  }

  // init on DOM ready
  function init() {
    attachToRoot(document);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Also attach lazily when an email-like input is focused (covers modals opened after init)
  document.addEventListener('focusin', (e) => {
    const target = e.target;
    if (!target || target.tagName !== 'INPUT') return;
    const t = (target.type || '').toLowerCase();
    if (t === 'email' || target.hasAttribute('data-email-field') || target.id === 'username' || target.name === 'username' || target.name === 'email') {
      attachToInput(target);
    }
  });

  // MutationObserver to catch inputs injected into DOM later (extra safety)
  try {
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (!m.addedNodes || m.addedNodes.length === 0) continue;
        m.addedNodes.forEach(node => {
          if (!(node instanceof HTMLElement)) return;
          // if the added node *is* an input or contains inputs, attach to them
          if (node.tagName === 'INPUT') {
            const t = (node.type || '').toLowerCase();
            if (t === 'email' || node.hasAttribute('data-email-field') || node.id === 'username' || node.name === 'username' || node.name === 'email') {
              attachToInput(node);
            }
          }
          // also scan descendants quickly
          attachToRoot(node);
        });
      }
    });
    mo.observe(document.documentElement || document.body, { childList: true, subtree: true });
  } catch (e) {
    // ignore if MutationObserver not supported
  }
})();