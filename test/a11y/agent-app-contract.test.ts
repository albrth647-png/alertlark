import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it } from 'vitest';

type FetchResult = { status: number; body: unknown };
type Handler = (url: string, init?: RequestInit) => FetchResult | undefined;
type FetchCall = { url: string; init?: RequestInit };

function makeFetch(handlers: Handler[]): {
  calls: FetchCall[];
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
} {
  const calls: FetchCall[] = [];
  const fetchMock = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    for (const handler of handlers) {
      const result = handler(url, init);
      if (result) {
        return new Response(JSON.stringify(result.body), {
          status: result.status,
          headers: { 'content-type': 'application/json' },
        });
      }
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  return { calls, fetch: fetchMock };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const approval = {
  id: 'appr_1',
  job_id: 'job_1',
  device_id: 'dev_test',
  direction: 'desktop_to_mobile',
  expires_at: Date.now() + 300_000,
  created_at: Date.now(),
  monitor_id: 'mon_1',
  monitor_name: 'Shop cart',
  monitor_url: 'https://shop.example/cart',
};

function defaultHandlers(options: { verifyStatus?: number } = {}): Handler[] {
  const verifyStatus = options.verifyStatus ?? 200;
  return [
    (url, init) => {
      if (url.endsWith('/api/v1/agent/devices') && init?.method === 'POST') {
        return {
          status: 201,
          body: { data: { id: 'dev_test', platform: 'linux', label: 'AlertLark Agent' } },
        };
      }
      return undefined;
    },
    (url) => {
      if (url.endsWith('/api/v1/agent/heartbeat')) {
        return { status: 200, body: { ok: true, wrote: false, status: 'online' } };
      }
      return undefined;
    },
    (url, init) => {
      if (url.includes('/api/v1/agent/approvals?') || url.endsWith('/api/v1/agent/approvals')) {
        if (init?.method === 'GET') {
          return { status: 200, body: { data: { approvals: [approval], server_time: 1 } } };
        }
      }
      return undefined;
    },
    (url) => {
      if (url.includes('/api/v1/agent/approvals/appr_1/verify')) {
        return verifyStatus === 200
          ? {
              status: 200,
              body: { data: { approved: true, job_id: 'job_1', approved_at: 1 } },
            }
          : { status: verifyStatus, body: { error: { code: 'rate_limited', message: 'slow' } } };
      }
      return undefined;
    },
    (url, init) => {
      if (url.endsWith('/api/v1/agent/ntfy') && init?.method === 'PUT') {
        return {
          status: 200,
          body: {
            data: {
              enabled: true,
              topic: 'alertlark-generated-topic-000000',
              consent_at: 1,
              fallback_to_ntfy: true,
            },
          },
        };
      }
      return undefined;
    },
    (url, init) => {
      if (url.endsWith('/api/v1/agent/push-subscriptions') && init?.method === 'POST') {
        return { status: 201, body: { data: { id: 'push_1', active: true } } };
      }
      return undefined;
    },
  ];
}

type MountedApp = {
  dom: JSDOM;
  calls: FetchCall[];
  document: Document;
  window: JSDOM['window'] & { __TAURI__?: unknown };
};

function mountApp(kind: 'desktop' | 'mobile', options: { verifyStatus?: number } = {}): MountedApp {
  const htmlPath =
    kind === 'desktop' ? '../../agent-app/ui/index.html' : '../../agent-app/mobile/index.html';
  const scriptPath =
    kind === 'desktop' ? '../../agent-app/ui/app.js' : '../../agent-app/mobile/mobile.js';
  const html = readFileSync(new URL(htmlPath, import.meta.url), 'utf8');
  const script = readFileSync(new URL(scriptPath, import.meta.url), 'utf8');
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    url: 'https://alertlark.test/',
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { calls, fetch } = makeFetch(defaultHandlers(options));
  const window = dom.window as JSDOM['window'] & { __TAURI__?: unknown };
  window.fetch = fetch as unknown as typeof window.fetch;
  dom.window.eval(script);
  return { dom, calls, document: dom.window.document, window };
}

function bodyOf(call: FetchCall): Record<string, unknown> {
  return JSON.parse(String(call.init?.body ?? '{}')) as Record<string, unknown>;
}

function headerOf(call: FetchCall, name: string): string {
  const headers = (call.init?.headers ?? {}) as Record<string, string>;
  return headers[name] ?? '';
}

describe('WIR-01 agent app contract (JS ↔ API)', () => {
  for (const kind of ['desktop', 'mobile'] as const) {
    it(`${kind} app registers the device, loads pending approvals and verifies with context`, async () => {
      const { dom, calls, document } = mountApp(kind);
      const apiKeyInput = document.getElementById('approval-api-key') as HTMLInputElement;
      const refresh = document.getElementById('approval-refresh') as HTMLButtonElement;
      expect(apiKeyInput).not.toBeNull();
      expect(refresh).not.toBeNull();

      apiKeyInput.value = 'al_live_test_key';
      refresh.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
      await flush();

      const registerCall = calls.find((call) => call.url.endsWith('/api/v1/agent/devices'));
      expect(registerCall?.init?.method).toBe('POST');
      expect(headerOf(registerCall!, 'authorization')).toBe('Bearer al_live_test_key');
      expect(bodyOf(registerCall!)).toMatchObject({ label: 'AlertLark Agent' });
      expect(['windows', 'macos', 'linux', 'android']).toContain(bodyOf(registerCall!).platform);

      const heartbeatCall = calls.find((call) => call.url.endsWith('/api/v1/agent/heartbeat'));
      expect(heartbeatCall?.init?.method).toBe('POST');
      expect(bodyOf(heartbeatCall!)).toEqual({ device_id: 'dev_test' });

      const listCall = calls.find((call) => call.url.includes('/api/v1/agent/approvals'));
      expect(listCall?.init?.method).toBe('GET');
      expect(listCall?.url).toContain('device_id=dev_test');
      expect(headerOf(listCall!, 'authorization')).toBe('Bearer al_live_test_key');

      const form = document.getElementById('approval-form') as HTMLFormElement;
      expect(form.dataset.approvalId).toBe('appr_1');
      expect(document.getElementById('approval-origin')?.textContent).toBe('https://shop.example');
      expect(document.getElementById('approval-site')?.textContent).toBe('Shop cart');
      expect(document.getElementById('approval-list-status')?.textContent).toContain(
        '1 pending approval',
      );
      expect(document.getElementById('approval-list')?.hidden).toBe(false);

      const codeInput = document.getElementById('approval-code') as HTMLInputElement;
      codeInput.value = '123456';
      form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
      await flush();

      const verifyCall = calls.find((call) =>
        call.url.includes('/api/v1/agent/approvals/appr_1/verify'),
      );
      expect(verifyCall?.init?.method).toBe('POST');
      expect(headerOf(verifyCall!, 'authorization')).toBe('Bearer al_live_test_key');
      expect(bodyOf(verifyCall!)).toEqual({
        code: '123456',
        device_id: 'dev_test',
        direction: 'desktop_to_mobile',
      });
      expect(document.getElementById('approval-status')?.textContent).toContain('Approved');
      expect(document.getElementById('approval-error')?.textContent).toBe('');
      dom.window.close();
    });

    it(`${kind} app saves ntfy settings with explicit consent`, async () => {
      const { dom, calls, document, window } = mountApp(kind);
      (document.getElementById('approval-api-key') as HTMLInputElement).value = 'al_live_test_key';
      const form = document.getElementById('ntfy-form') as HTMLFormElement;
      (document.getElementById('ntfy-enabled') as HTMLInputElement).checked = true;
      (document.getElementById('ntfy-consent') as HTMLInputElement).checked = true;
      (document.getElementById('ntfy-fallback') as HTMLInputElement).checked = true;
      (document.getElementById('ntfy-topic') as HTMLInputElement).value = 'mytopic1234567890';
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await flush();

      const call = calls.find((entry) => entry.url.endsWith('/api/v1/agent/ntfy'));
      expect(call?.init?.method).toBe('PUT');
      expect(headerOf(call!, 'authorization')).toBe('Bearer al_live_test_key');
      expect(bodyOf(call!)).toEqual({
        enabled: true,
        consent: true,
        fallback_to_ntfy: true,
        topic: 'mytopic1234567890',
      });
      expect(document.getElementById('ntfy-message')?.textContent).toBe(
        'Notification settings saved.',
      );
      expect((document.getElementById('ntfy-topic') as HTMLInputElement).value).toBe(
        'alertlark-generated-topic-000000',
      );
      dom.window.close();
    });

    it(`${kind} app requires consent before enabling ntfy`, async () => {
      const { dom, calls, document, window } = mountApp(kind);
      (document.getElementById('approval-api-key') as HTMLInputElement).value = 'al_live_test_key';
      (document.getElementById('ntfy-enabled') as HTMLInputElement).checked = true;
      (document.getElementById('ntfy-consent') as HTMLInputElement).checked = false;
      const form = document.getElementById('ntfy-form') as HTMLFormElement;
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await flush();
      expect(calls.some((entry) => entry.url.endsWith('/api/v1/agent/ntfy'))).toBe(false);
      expect(document.getElementById('ntfy-message')?.textContent).toContain(
        'Confirm the ntfy notice',
      );
      dom.window.close();
    });

    it(`${kind} app maps a rate-limited verify response to a readable message`, async () => {
      const { dom, calls, document, window } = mountApp(kind, { verifyStatus: 429 });
      const form = document.getElementById('approval-form') as HTMLFormElement;
      form.dataset.approvalId = 'appr_1';
      (document.getElementById('approval-api-key') as HTMLInputElement).value = 'al_live_test_key';
      (document.getElementById('approval-code') as HTMLInputElement).value = '123456';
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await flush();

      expect(calls.some((call) => call.url.includes('/verify'))).toBe(true);
      expect(document.getElementById('approval-error')?.textContent).toContain('Too many attempts');
      dom.window.close();
    });
  }

  it('desktop app guards Tauri vault commands behind the invoke bridge', async () => {
    const { dom, document, window } = mountApp('desktop');
    const passphrase = document.getElementById('vault-passphrase') as HTMLInputElement;
    const create = document.getElementById('vault-create') as HTMLButtonElement;
    const unlock = document.getElementById('vault-unlock') as HTMLButtonElement;
    const message = document.getElementById('vault-message');
    expect(passphrase).not.toBeNull();
    expect(create).not.toBeNull();
    expect(unlock).not.toBeNull();

    passphrase.value = 'correct horse battery';
    create.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await flush();
    // Outside Tauri the action explains the limit instead of throwing.
    expect(message?.textContent).toContain('desktop app');

    const invocations: Array<{ command: string; args: Record<string, unknown> }> = [];
    window.__TAURI__ = {
      core: {
        invoke: async (command: string, args: Record<string, unknown>) => {
          invocations.push({ command, args });
          if (command === 'create_local_vault') {
            return { vault_json: '{"v":1}', recovery_code: 'ABCD-EFGH' };
          }
          if (command === 'seal_local_vault_keychain') {
            return '{"v":2}';
          }
          return '{"records":[]}';
        },
      },
    };
    create.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await flush();
    expect(invocations[0]).toEqual({
      command: 'create_local_vault',
      args: { account: 'alertlark-agent', passphrase: 'correct horse battery' },
    });
    expect(message?.textContent).toContain('Recovery code (shown once): ABCD-EFGH');
    expect(document.getElementById('vault-status')?.textContent).toBe('Unlocked');
    expect(window.localStorage.getItem('alertlark_vault_json')).toBe('{"v":1}');

    unlock.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await flush();
    expect(invocations[1]).toEqual({
      command: 'unlock_local_vault_with_keychain',
      args: { account: 'alertlark-agent', vaultJson: '{"v":1}' },
    });
    expect(message?.textContent).toBe('Vault unlocked.');

    const seal = document.getElementById('vault-seal') as HTMLButtonElement;
    seal.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await flush();
    expect(invocations[2]).toEqual({
      command: 'seal_local_vault_keychain',
      args: {
        account: 'alertlark-agent',
        vaultJson: '{"v":1}',
        recordsJson: '{"records":[]}',
      },
    });
    expect(message?.textContent).toBe('Vault sealed.');
    expect(window.localStorage.getItem('alertlark_vault_json')).toBe('{"v":2}');
    expect(document.getElementById('vault-status')?.textContent).toBe('Locked');
    dom.window.close();
  });

  it('desktop app subscribes to push notifications with the VAPID key and own device', async () => {
    const { dom, calls, document, window } = mountApp('desktop');
    (document.getElementById('approval-api-key') as HTMLInputElement).value = 'al_live_test_key';
    const pushButton = document.getElementById('push-enable') as HTMLButtonElement;
    const pushMessage = document.getElementById('push-message');

    // Without a configured VAPID key the app explains the limit.
    pushButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await flush();
    expect(pushMessage?.textContent).toContain('not configured in this build');

    document
      .querySelector('meta[name="alertlark-vapid-public-key"]')
      ?.setAttribute(
        'content',
        'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      );
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { requestPermission: async () => 'granted' },
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      value: function PushManager() {},
    });
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: async () => ({
          pushManager: {
            getSubscription: async () => null,
            subscribe: async () => ({
              toJSON: () => ({
                endpoint: 'https://push.example/abc',
                keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
              }),
            }),
          },
        }),
      },
    });

    pushButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await flush();
    const call = calls.find((entry) => entry.url.endsWith('/api/v1/agent/push-subscriptions'));
    expect(call?.init?.method).toBe('POST');
    expect(headerOf(call!, 'authorization')).toBe('Bearer al_live_test_key');
    expect(bodyOf(call!)).toEqual({
      endpoint: 'https://push.example/abc',
      p256dh: 'p256dh-key',
      auth_secret: 'auth-key',
      device_id: 'dev_test',
    });
    expect(pushMessage?.textContent).toBe('Push notifications enabled.');
    dom.window.close();
  });
});
