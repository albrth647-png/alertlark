// AlertLark Agent Android experimental UI. No inline scripts, no eval.
// Approval always requires a number-matching code; there is no simple approve button.
// The verify endpoint requires a Bearer API key, kept only in sessionStorage, and
// carries the device context (device_id and direction) so the server can reject a
// mismatched approval.

(() => {
  const metaBase = document
    .querySelector('meta[name="alertlark-api-base"]')
    ?.getAttribute('content');
  const API_BASE = (
    window.ALERTLARK_API_BASE ||
    metaBase ||
    'https://alertlark.relvidra.workers.dev'
  ).replace(/\/+$/, '');
  const API_KEY_STORAGE = 'alertlark_agent_api_key';
  const DEVICE_ID_STORAGE = 'alertlark_device_id';
  const PENDING_APPROVAL_STORAGE = 'alertlark_pending_approval_id';
  const PENDING_DETAILS_STORAGE = 'alertlark_pending_approval_details';
  const VAULT_STORAGE = 'alertlark_vault_json';
  const form = document.getElementById('approval-form');
  const apiKeyInput = document.getElementById('approval-api-key');
  const input = document.getElementById('approval-code');
  const errorEl = document.getElementById('approval-error');
  const statusEl = document.getElementById('approval-status');
  const refreshButton = document.getElementById('approval-refresh');
  const listEl = document.getElementById('approval-list');
  const listStatusEl = document.getElementById('approval-list-status');
  const emptyEl = document.getElementById('pending-empty');
  const originEl = document.getElementById('approval-origin');
  const siteEl = document.getElementById('approval-site');
  const fieldsEl = document.getElementById('approval-fields');
  const deviceStatusEl = document.getElementById('device-status');
  const lastHeartbeatEl = document.getElementById('last-heartbeat');
  const vaultStatusEl = document.getElementById('vault-status');
  const vaultPassphraseInput = document.getElementById('vault-passphrase');
  const vaultCreateButton = document.getElementById('vault-create');
  const vaultUnlockButton = document.getElementById('vault-unlock');
  const vaultSealButton = document.getElementById('vault-seal');
  const vaultMessageEl = document.getElementById('vault-message');
  const pushButton = document.getElementById('push-enable');
  const pushMessageEl = document.getElementById('push-message');
  const ntfyForm = document.getElementById('ntfy-form');
  const ntfyEnabledInput = document.getElementById('ntfy-enabled');
  const ntfyConsentInput = document.getElementById('ntfy-consent');
  const ntfyTopicInput = document.getElementById('ntfy-topic');
  const ntfyFallbackInput = document.getElementById('ntfy-fallback');
  const ntfyMessageEl = document.getElementById('ntfy-message');
  let unlockedRecords = '';

  if (!form || !apiKeyInput || !input || !errorEl || !statusEl) return;

  function storageGet(store, key) {
    try {
      return window[store].getItem(key) || '';
    } catch {
      return '';
    }
  }

  function storageSet(store, key, value) {
    try {
      window[store].setItem(key, value);
    } catch {
      // Storage can be unavailable in some shells; keep going in memory.
    }
  }

  function storageRemove(store, key) {
    try {
      window[store].removeItem(key);
    } catch {
      // Ignore storage failures.
    }
  }

  function showError(message) {
    errorEl.textContent = message;
    statusEl.textContent = '';
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }

  function messageForStatus(status) {
    if (status === 401) return 'The API key is not valid. Check it in AlertLark settings.';
    if (status === 403) return 'Agent reader access is required for this account.';
    if (status === 404) return 'This approval was not found or has expired. Request a new code.';
    if (status === 429) return 'Too many attempts. Wait a moment and try again.';
    return 'The code is not valid or has expired. Request a new code.';
  }

  function detectPlatform() {
    const userAgent = navigator.userAgent || '';
    if (/Android/i.test(userAgent)) return 'android';
    if (/Windows/i.test(userAgent)) return 'windows';
    if (/Mac/i.test(userAgent)) return 'macos';
    return 'linux';
  }

  async function requestJson(path, options) {
    const response = await fetch(`${API_BASE}${path}`, options);
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { ok: response.ok, status: response.status, body };
  }

  async function ensureDeviceId(apiKey) {
    const saved = storageGet('localStorage', DEVICE_ID_STORAGE);
    if (saved) return saved;
    try {
      const result = await requestJson('/api/v1/agent/devices', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ platform: detectPlatform(), label: 'AlertLark Agent' }),
      });
      const id = result.ok && result.body?.data?.id ? String(result.body.data.id) : '';
      if (id) storageSet('localStorage', DEVICE_ID_STORAGE, id);
      return id;
    } catch {
      return '';
    }
  }

  let pendingById = new Map();
  let selectedApproval = null;

  function approvalOrigin(approval) {
    const raw = approval.monitor_url || '';
    try {
      return raw ? new URL(raw).origin : 'Unknown';
    } catch {
      return raw || 'Unknown';
    }
  }

  function approvalFieldsText(approval) {
    const direction =
      approval.direction === 'desktop_to_mobile'
        ? 'Code shown on the desktop app'
        : 'Code shown on the mobile app';
    const expires = approval.expires_at
      ? `, expires ${new Date(approval.expires_at).toLocaleTimeString()}`
      : '';
    return `${direction}${expires}`;
  }

  function selectApproval(approval) {
    selectedApproval = approval;
    form.dataset.approvalId = approval.id;
    storageSet('sessionStorage', PENDING_APPROVAL_STORAGE, approval.id);
    storageSet(
      'sessionStorage',
      PENDING_DETAILS_STORAGE,
      JSON.stringify({
        id: approval.id,
        direction: approval.direction || '',
      }),
    );
    if (emptyEl) emptyEl.textContent = 'A pending approval is ready for verification.';
    if (originEl) originEl.textContent = approvalOrigin(approval);
    if (siteEl) siteEl.textContent = approval.monitor_name || approval.monitor_url || 'Unknown';
    if (fieldsEl) fieldsEl.textContent = approvalFieldsText(approval);
  }

  function renderApprovalList() {
    if (!listEl) return;
    listEl.textContent = '';
    const approvals = [...pendingById.values()];
    if (approvals.length === 0) {
      listEl.hidden = true;
      return;
    }
    listEl.hidden = false;
    for (const approval of approvals) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'approval-item';
      button.textContent = `${approval.monitor_name || approval.monitor_url || approval.id} — ${approvalFieldsText(approval)}`;
      button.addEventListener('click', () => selectApproval(approval));
      item.appendChild(button);
      listEl.appendChild(item);
    }
  }

  async function loadApprovals(apiKey) {
    const deviceId = await ensureDeviceId(apiKey);
    const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
    try {
      const result = await requestJson(`/api/v1/agent/approvals${query}`, {
        method: 'GET',
        credentials: 'omit',
        headers: { authorization: `Bearer ${apiKey}` },
      });
      if (!result.ok) {
        if (listStatusEl) listStatusEl.textContent = messageForStatus(result.status);
        return;
      }
      const approvals = Array.isArray(result.body?.data?.approvals)
        ? result.body.data.approvals
        : [];
      pendingById = new Map(approvals.map((approval) => [approval.id, approval]));
      renderApprovalList();
      if (listStatusEl) {
        listStatusEl.textContent =
          approvals.length === 0
            ? 'No pending approvals.'
            : `${approvals.length} pending approval(s). Select one to verify.`;
      }
      const currentId = form.dataset.approvalId || resolveApprovalId();
      const current = currentId ? pendingById.get(currentId) : null;
      if (current) {
        selectApproval(current);
      } else if (approvals.length > 0) {
        selectApproval(approvals[0]);
      } else if (emptyEl) {
        emptyEl.textContent =
          'There is no pending approval. When a monitor needs your review, the origin, page section and changed fields appear here.';
      }
    } catch {
      if (listStatusEl)
        listStatusEl.textContent = 'Could not reach AlertLark. Check your connection.';
    }
  }

  async function tryHeartbeat(apiKey) {
    const deviceId = await ensureDeviceId(apiKey);
    if (!deviceId) return;
    try {
      const result = await requestJson('/api/v1/agent/heartbeat', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ device_id: deviceId }),
      });
      if (result.ok) {
        if (deviceStatusEl) deviceStatusEl.textContent = 'Online';
        if (lastHeartbeatEl) lastHeartbeatEl.textContent = new Date().toLocaleTimeString();
      }
    } catch {
      // Network errors are surfaced only when the user acts.
    }
  }

  async function refresh(apiKey) {
    await tryHeartbeat(apiKey);
    await loadApprovals(apiKey);
  }

  try {
    const saved = sessionStorage.getItem(API_KEY_STORAGE);
    if (saved) apiKeyInput.value = saved;
  } catch {
    // sessionStorage can be unavailable in some shells; the user can retype the key.
  }

  function resolveApprovalId() {
    let id = '';
    try {
      const params = new URLSearchParams(window.location.search);
      id = params.get('approval_id') || params.get('approval') || '';
      if (!id && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        id = hashParams.get('approval_id') || hashParams.get('approval') || '';
      }
      if (!id) {
        id = sessionStorage.getItem(PENDING_APPROVAL_STORAGE) || '';
      }
    } catch {
      id = '';
    }
    if (id) {
      form.dataset.approvalId = id;
      if (emptyEl) emptyEl.textContent = 'A pending approval is ready for verification.';
    }
    return id;
  }

  resolveApprovalId();

  try {
    const storedDetails = sessionStorage.getItem(PENDING_DETAILS_STORAGE);
    if (storedDetails) {
      const parsed = JSON.parse(storedDetails);
      if (parsed && typeof parsed.id === 'string') {
        selectedApproval = {
          id: parsed.id,
          direction: typeof parsed.direction === 'string' ? parsed.direction : '',
        };
      }
    }
  } catch {
    selectedApproval = null;
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Push wake-up is optional; the approval flow still works without it.
      });
    });
  }

  try {
    const savedKey = sessionStorage.getItem(API_KEY_STORAGE);
    if (savedKey) refresh(savedKey);
  } catch {
    // Ignore storage failures.
  }

  if (refreshButton) {
    refreshButton.addEventListener('click', async () => {
      const apiKey = apiKeyInput.value.trim();
      if (!apiKey) {
        if (listStatusEl) listStatusEl.textContent = 'Enter your AlertLark API key first.';
        return;
      }
      storageSet('sessionStorage', API_KEY_STORAGE, apiKey);
      if (listStatusEl) listStatusEl.textContent = 'Loading pending approvals…';
      await refresh(apiKey);
    });
  }

  // Vault controls only work when the Tauri runtime exposes its invoke bridge.
  function tauriInvoke() {
    const tauri = window.__TAURI__;
    if (tauri && tauri.core && typeof tauri.core.invoke === 'function') {
      return tauri.core.invoke.bind(tauri.core);
    }
    return null;
  }

  function vaultAccount() {
    return storageGet('localStorage', DEVICE_ID_STORAGE) || 'alertlark-agent';
  }

  if (vaultCreateButton) {
    vaultCreateButton.addEventListener('click', async () => {
      if (!vaultPassphraseInput || !vaultMessageEl) return;
      const invoke = tauriInvoke();
      if (!invoke) {
        vaultMessageEl.textContent = 'The local vault works only in the desktop app.';
        return;
      }
      const passphrase = vaultPassphraseInput.value;
      if (passphrase.length < 8) {
        vaultMessageEl.textContent = 'Use a passphrase of at least 12 characters.';
        return;
      }
      try {
        const created = await invoke('create_local_vault', {
          account: vaultAccount(),
          passphrase,
        });
        if (created && created.vault_json) {
          storageSet('localStorage', VAULT_STORAGE, String(created.vault_json));
        }
        vaultPassphraseInput.value = '';
        vaultMessageEl.textContent =
          created && created.recovery_code
            ? `Vault created. Recovery code (shown once): ${created.recovery_code}`
            : 'Vault created.';
        if (vaultStatusEl) vaultStatusEl.textContent = 'Unlocked';
      } catch {
        vaultMessageEl.textContent = 'Could not create the local vault on this device.';
      }
    });
  }

  if (vaultUnlockButton) {
    vaultUnlockButton.addEventListener('click', async () => {
      if (!vaultMessageEl) return;
      const invoke = tauriInvoke();
      if (!invoke) {
        vaultMessageEl.textContent = 'The local vault works only in the desktop app.';
        return;
      }
      const vaultJson = storageGet('localStorage', VAULT_STORAGE);
      if (!vaultJson) {
        vaultMessageEl.textContent = 'Create the local vault first.';
        return;
      }
      try {
        const recordsJson = await invoke('unlock_local_vault_with_keychain', {
          account: vaultAccount(),
          vaultJson,
        });
        unlockedRecords =
          typeof recordsJson === 'string' ? recordsJson : JSON.stringify(recordsJson);
        vaultMessageEl.textContent = 'Vault unlocked.';
        if (vaultStatusEl) vaultStatusEl.textContent = 'Unlocked';
      } catch {
        vaultMessageEl.textContent = 'Could not unlock the local vault on this device.';
      }
    });
  }

  if (vaultSealButton) {
    vaultSealButton.addEventListener('click', async () => {
      if (!vaultMessageEl) return;
      const invoke = tauriInvoke();
      if (!invoke) {
        vaultMessageEl.textContent = 'The local vault works only in the desktop app.';
        return;
      }
      const vaultJson = storageGet('localStorage', VAULT_STORAGE);
      if (!vaultJson) {
        vaultMessageEl.textContent = 'Create the local vault first.';
        return;
      }
      if (!unlockedRecords) {
        vaultMessageEl.textContent = 'Unlock the local vault first.';
        return;
      }
      try {
        const sealed = await invoke('seal_local_vault_keychain', {
          account: vaultAccount(),
          vaultJson,
          recordsJson: unlockedRecords,
        });
        if (typeof sealed === 'string' && sealed) {
          storageSet('localStorage', VAULT_STORAGE, sealed);
        }
        unlockedRecords = '';
        vaultMessageEl.textContent = 'Vault sealed.';
        if (vaultStatusEl) vaultStatusEl.textContent = 'Locked';
      } catch {
        vaultMessageEl.textContent = 'Could not seal the local vault on this device.';
      }
    });
  }

  function urlBase64ToUint8Array(value) {
    const padding = '='.repeat((4 - (value.length % 4)) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  if (pushButton) {
    pushButton.addEventListener('click', async () => {
      if (!pushMessageEl) return;
      const vapidKey =
        document
          .querySelector('meta[name="alertlark-vapid-public-key"]')
          ?.getAttribute('content') || '';
      if (!vapidKey) {
        pushMessageEl.textContent = 'Push notifications are not configured in this build.';
        return;
      }
      const apiKey = apiKeyInput.value.trim();
      if (!apiKey) {
        pushMessageEl.textContent = 'Enter your AlertLark API key first.';
        return;
      }
      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        pushMessageEl.textContent = 'Push notifications are not supported on this device.';
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          pushMessageEl.textContent = 'Push permission was not granted.';
          return;
        }
        const registration = await navigator.serviceWorker.register('./sw.js');
        const existing = await registration.pushManager.getSubscription();
        const subscription =
          existing ||
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          }));
        const json = subscription.toJSON();
        const deviceId = await ensureDeviceId(apiKey);
        storageSet('sessionStorage', API_KEY_STORAGE, apiKey);
        const payload = {
          endpoint: json.endpoint || '',
          p256dh: json.keys?.p256dh || '',
          auth_secret: json.keys?.auth || '',
        };
        if (deviceId) payload.device_id = deviceId;
        const result = await requestJson('/api/v1/agent/push-subscriptions', {
          method: 'POST',
          credentials: 'omit',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
        });
        pushMessageEl.textContent = result.ok
          ? 'Push notifications enabled.'
          : messageForStatus(result.status);
      } catch {
        pushMessageEl.textContent = 'Could not enable push notifications on this device.';
      }
    });
  }

  if (ntfyForm) {
    ntfyForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!ntfyMessageEl) return;
      const apiKey = apiKeyInput.value.trim();
      if (!apiKey) {
        ntfyMessageEl.textContent = 'Enter your AlertLark API key first.';
        return;
      }
      const enabled = Boolean(ntfyEnabledInput?.checked);
      const consent = Boolean(ntfyConsentInput?.checked);
      if (enabled && !consent) {
        ntfyMessageEl.textContent = 'Confirm the ntfy notice before enabling it.';
        return;
      }
      const topic = ntfyTopicInput?.value.trim() || '';
      storageSet('sessionStorage', API_KEY_STORAGE, apiKey);
      ntfyMessageEl.textContent = 'Saving notification settings…';
      try {
        const result = await requestJson('/api/v1/agent/ntfy', {
          method: 'PUT',
          credentials: 'omit',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            enabled,
            consent,
            fallback_to_ntfy: Boolean(ntfyFallbackInput?.checked),
            ...(topic ? { topic } : {}),
          }),
        });
        if (!result.ok) {
          ntfyMessageEl.textContent = messageForStatus(result.status);
          return;
        }
        const savedTopic = result.body?.data?.topic;
        if (typeof savedTopic === 'string' && ntfyTopicInput) {
          ntfyTopicInput.value = savedTopic;
        }
        ntfyMessageEl.textContent = 'Notification settings saved.';
      } catch {
        ntfyMessageEl.textContent = 'Could not reach AlertLark. Check your connection.';
      }
    });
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
    const approvalId = form.dataset.approvalId || resolveApprovalId();
    if (!approvalId) {
      showError('Open the pending approval first.');
      return;
    }
    const approval = pendingById.get(approvalId) || selectedApproval || null;
    const direction =
      approval && approval.id === approvalId && typeof approval.direction === 'string'
        ? approval.direction
        : '';
    try {
      sessionStorage.setItem(API_KEY_STORAGE, apiKey);
      sessionStorage.setItem(PENDING_APPROVAL_STORAGE, approvalId);
    } catch {
      // Keep going without persistence.
    }
    statusEl.textContent = 'Verifying code…';
    // The device sends its own identity, never the device echoed by the API.
    const ownDeviceId = await ensureDeviceId(apiKey);
    const payload = { code };
    if (ownDeviceId) payload.device_id = ownDeviceId;
    if (direction) payload.direction = direction;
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
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        showError(messageForStatus(response.status));
        return;
      }
      statusEl.textContent = 'Approved. You can close this screen.';
      input.value = '';
      pendingById.delete(approvalId);
      selectedApproval = null;
      renderApprovalList();
      storageRemove('sessionStorage', PENDING_APPROVAL_STORAGE);
      storageRemove('sessionStorage', PENDING_DETAILS_STORAGE);
    } catch {
      showError('Could not reach AlertLark. Check your connection and try again.');
    }
  });
})();
