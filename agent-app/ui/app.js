// AlertLark Agent desktop UI (renderer). No inline scripts, no eval.
// The approval endpoint requires the number-matching code; there is no
// single-click approve action.

(() => {
  const API_BASE = 'https://alertlark.relvidra.workers.dev';
  const form = document.getElementById('approval-form');
  const input = document.getElementById('approval-code');
  const errorEl = document.getElementById('approval-error');
  const statusEl = document.getElementById('approval-status');

  if (!form || !input || !errorEl || !statusEl) return;

  function showError(message) {
    errorEl.textContent = message;
    statusEl.textContent = '';
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    statusEl.textContent = '';
    input.removeAttribute('aria-invalid');
    const code = input.value.trim();
    if (!/^[0-9]{6,8}$/.test(code)) {
      showError('Enter a 6 to 8 digit code.');
      return;
    }
    const approvalId = form.dataset.approvalId || '';
    if (!approvalId) {
      showError('Open the pending approval first.');
      return;
    }
    statusEl.textContent = 'Verifying code…';
    try {
      const response = await fetch(
        `${API_BASE}/api/v1/agent/approvals/${encodeURIComponent(approvalId)}/verify`,
        {
          method: 'POST',
          credentials: 'omit',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code }),
        },
      );
      if (!response.ok) {
        showError('The code is not valid or has expired. Request a new code.');
        return;
      }
      statusEl.textContent = 'Approved. You can close this window.';
      input.value = '';
    } catch {
      showError('Could not reach AlertLark. Check your connection and try again.');
    }
  });
})();
