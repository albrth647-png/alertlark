import { Hono } from 'hono';
import type { AppEnv } from './modules/shared/env';
import { jsonError, securityHeaders } from './modules/shared/http';
import { log } from './modules/shared/log';
import { realGitHubClient, type GitHubClient } from './modules/auth/github';
import { beginGithubAuth, handleGithubCallback, handleLogout } from './modules/auth/routes';
import { APP_CSS, APP_JS, FAVICON_SVG } from './modules/web/assets';
import { handleAppPage } from './modules/web/dashboard';
import { requireApiKey, requireSession } from './modules/api/middleware';
import { handleCreateApiKey, handleListApiKeys, handleRevokeApiKey } from './modules/api/api-keys';
import {
  handleCreateMonitorApi,
  handleDeleteMonitorApi,
  handleGetMonitorApi,
  handleListEventsApi,
  handleListMonitorsApi,
  handlePauseMonitorApi,
  handleResumeMonitorApi,
  handleUpdateMonitorApi,
} from './modules/api/monitors';
import {
  handleCreateMonitor,
  handleDeleteMonitor,
  handleMonitorDetail,
  handleNewMonitorPage,
  handlePauseMonitor,
  handleResumeMonitor,
  handleUpdateMonitor,
} from './modules/web/monitors';
import { renderLanding } from './modules/web/landing';
import { renderSampleReport } from './modules/web/sample-report';
import { handleWaitlist } from './modules/web/waitlist';

export interface AppDependencies {
  github?: GitHubClient;
}

function sanitizeSource(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function createApp(dependencies: AppDependencies = {}) {
  const github = dependencies.github ?? realGitHubClient;
  const app = new Hono<AppEnv>();

  app.use('*', securityHeaders);

  app.get('/', (c) => {
    const waitlistState = c.req.query('waitlist');
    const source = sanitizeSource(c.req.query('source'));
    c.header('Cache-Control', 'no-store');
    return c.html(renderLanding({ waitlistState, source }));
  });

  app.get('/sample-report', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.html(renderSampleReport());
  });

  app.get('/auth/github', beginGithubAuth);
  app.get('/auth/github/callback', (c) => handleGithubCallback(c, github));
  app.post('/auth/logout', handleLogout);
  app.get('/app', handleAppPage);
  app.get('/app/monitors/new', handleNewMonitorPage);
  app.post('/app/monitors', handleCreateMonitor);
  app.get('/app/monitors/:id', handleMonitorDetail);
  app.post('/app/monitors/:id', handleUpdateMonitor);
  app.post('/app/monitors/:id/pause', handlePauseMonitor);
  app.post('/app/monitors/:id/resume', handleResumeMonitor);
  app.post('/app/monitors/:id/delete', handleDeleteMonitor);

  app.post('/waitlist', handleWaitlist);

  app.get('/api/v1/api-keys', requireSession, handleListApiKeys);
  app.post('/api/v1/api-keys', requireSession, handleCreateApiKey);
  app.delete('/api/v1/api-keys/:id', requireSession, handleRevokeApiKey);

  app.get('/api/v1/monitors', requireApiKey, handleListMonitorsApi);
  app.post('/api/v1/monitors', requireApiKey, handleCreateMonitorApi);
  app.get('/api/v1/monitors/:id', requireApiKey, handleGetMonitorApi);
  app.patch('/api/v1/monitors/:id', requireApiKey, handleUpdateMonitorApi);
  app.post('/api/v1/monitors/:id/pause', requireApiKey, handlePauseMonitorApi);
  app.post('/api/v1/monitors/:id/resume', requireApiKey, handleResumeMonitorApi);
  app.delete('/api/v1/monitors/:id', requireApiKey, handleDeleteMonitorApi);
  app.get('/api/v1/events', requireApiKey, handleListEventsApi);

  app.get('/health', async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1 AS ok').first();
      c.header('Cache-Control', 'no-store');
      return c.json({ ok: true, app: 'AlertLark', db: 'ok' });
    } catch (error) {
      log('error', 'health.db_failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      c.header('Cache-Control', 'no-store');
      return c.json({ ok: false, app: 'AlertLark', db: 'error' }, 503);
    }
  });

  app.get('/assets/app.css', (c) => {
    c.header('Content-Type', 'text/css; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(APP_CSS);
  });

  app.get('/assets/app.js', (c) => {
    c.header('Content-Type', 'text/javascript; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(APP_JS);
  });

  app.get('/favicon.svg', (c) => {
    c.header('Content-Type', 'image/svg+xml; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=86400');
    return c.body(FAVICON_SVG);
  });

  app.notFound((c) => {
    if (c.req.path.startsWith('/api/')) {
      return jsonError(c, 404, 'not_found', 'Resource not found.');
    }
    c.header('Cache-Control', 'no-store');
    return c.html(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><main class="container section"><h1>Page not found</h1><p><a href="/">Back to AlertLark</a></p></main></body></html>',
      404,
    );
  });

  app.onError((error, c) => {
    log('error', 'http.unhandled_error', {
      error: error instanceof Error ? error.name : 'unknown',
      path: c.req.path,
    });
    if (c.req.path.startsWith('/api/')) {
      return jsonError(c, 500, 'internal_error', 'Something went wrong.');
    }
    c.header('Cache-Control', 'no-store');
    return c.html(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Error — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><main class="container section"><h1>Something went wrong</h1><p><a href="/">Back to AlertLark</a></p></main></body></html>',
      500,
    );
  });

  return app;
}
