// AlertLark Agent Android experimental UI. No inline scripts, no eval.
// Approval always requires a number-matching code; there is no simple approve button.
// The verify endpoint requires a Bearer API key, kept only in sessionStorage.

(() => {
  const API_BASE = 'https://alertlark.relvidra.workers.dev';
  const API_KEY_STORAGE = 'alertlark_agent_api_key';
  const form = document.getElementById('approval-form');
  const apiKeyInput = document.getElementById('approval-api-key');
  const input = document.getElementById('approval-code');
  const errorEl = document.getElementById('approval-error');
  const statusEl = document.getElementById('approval-status');

  if (!form || !apiKeyInput || !input || !errorEl || !statusEl) return;

  function showError(message) {
    errorEl.textContent = message;
    statusEl.textContent = '';
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }

  try {
    const saved = sessionStorage.getItem(API_KEY_STORAGE);
    if (saved) apiKeyInput.value = saved;
  } catch {
    // sessionStorage can be unavailable in some shells; the user can retype the key.
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    statusEl.textContent = '';
    input.removeAttribute('aria-invalid');
    const apiKey = apiKeyInput.value.trim();
    if (!apiKey) {
      showError('Enter your AlertLark API key.');
      return;
    }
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
    try {
      sessionStorage.setItem(API_KEY_STORAGE, apiKey);
    } catch {
      // Keep going without persistence.
    }
    statusEl.textContent = 'Verifying code…';
    try {
      const response = await fetch(
        `${API_BASE}/api/v1/agent/approvals/${encodeURIComponent(approvalId)}/verify`,
        {
          method: 'POST',
          credentials: 'omit',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({ code }),
        },
      );
      if (response.status === 401) {
        showError('The API key is not valid. Check it in AlertLark settings.');
        return;
      }
      if (!response.ok) {
        showError('The code is not valid or has expired. Request a new code.');
        return;
      }
      statusEl.textContent = 'Approved. You can close this screen.';
      input.value = '';
    } catch {
      showError('Could not reach AlertLark. Check your connection and try again.');
    }
  });
})();
