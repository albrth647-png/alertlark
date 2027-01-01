import { Hono } from 'hono';
import type { AppEnv } from './modules/shared/env';
import {
  jsonError,
  csrfProtection,
  securityHeaders,
  safeLogPath,
  agentCors,
} from './modules/shared/http';
import { log } from './modules/shared/log';
import { cronStaleAfterSeconds, loadCronHealth } from './modules/shared/cron-heartbeat';
import { realGitHubClient, type GitHubClient } from './modules/auth/github';
import { beginGithubAuth, handleGithubCallback, handleLogout } from './modules/auth/routes';
import { APP_CSS, APP_JS, FAVICON_SVG } from './modules/web/assets';
import './modules/connectors/providers';
import { handleAppPage } from './modules/web/dashboard';
import {
  handleConnectionsPage,
  handleCreateConnectionWeb,
  handleOAuthCallback,
  handleRevokeConnectionWeb,
  handleStartConnectionWeb,
} from './modules/web/connections';
import { requireApiKey, requireSession } from './modules/api/middleware';
import { handleCreateApiKey, handleListApiKeys, handleRevokeApiKey } from './modules/api/api-keys';
import {
  handleCreateReportApi,
  handleListReportsApi,
  handleRegenerateReportApi,
  handleRevokeReportApi,
} from './modules/api/reports';
import {
  handleCreateMonitorApi,
  handleDeleteMonitorApi,
  handleGetMonitorApi,
  handleListEventsApi,
  handleCreateRuleApi,
  handleDeleteRuleApi,
  handleIgnoreChangeApi,
  handleListRulesApi,
  handlePreviewRulesApi,
  handleUpdateRuleApi,
  handleListMonitorsApi,
  handleListWebhookDeliveriesApi,
  handlePauseMonitorApi,
  handleRebaselineMonitorApi,
  handleReplayEventApi,
  handleSetEventFeedbackApi,
  handleReplayWebhookApi,
  handleResumeMonitorApi,
  handleRotateWebhookApi,
  handleTestWebhookApi,
  handleUpdateMonitorApi,
} from './modules/api/monitors';
import type { Fetcher } from './modules/checker/fetch';
import {
  handleCreateMonitor,
  handleCreateRule,
  handleDeleteMonitor,
  handleDeleteRule,
  handleIgnoreChange,
  handleMonitorDetail,
  handleNewMonitorPage,
  handlePauseMonitor,
  handleReviewQueuePage,
  handleAcknowledgeReview,
  handleApplyPack,
  handleDismissReview,
  handleSuppressCluster,
  handleUnsuppressCluster,
  handlePreviewIgnoreChange,
  handlePreviewPack,
  handlePreviewRule,
  handleCreateMaintenanceWindow,
  handleDeleteMaintenanceWindow,
  handleRebaselineMonitor,
  handleSetEventFeedback,
  handleReplayWebhook,
  handleResumeMonitor,
  handleRotateWebhook,
  handleTestWebhook,
  handleUpdateMonitor,
} from './modules/web/monitors';
import { renderLanding } from './modules/web/landing';
import { renderSampleReport } from './modules/web/sample-report';
import { handleWaitlist } from './modules/web/waitlist';
import {
  handleFeedsPage,
  handleCreateFeedTokenWeb,
  handleRevokeFeedTokenWeb,
  handlePublicFeed,
} from './modules/web/feeds';
import {
  handleReportsPage,
  handleCreateReport,
  handleRevokeReport,
  handleRegenerateReport,
  handlePublicReport,
} from './modules/web/reports';
import { handleReceiptJwks, handleVerifyReceipt } from './modules/web/receipts';
import {
  handleWebBotAuthWellKnown,
  handleWebBotAuthSignApi,
  requireWebBotAuthEnabled,
} from './modules/webbotauth/routes';
import { handleBillingPage, handleCreateOrder, handlePayGateCallback } from './modules/web/billing';
import { handlePlaybooksPage } from './modules/web/playbooks';
import { handleRecipesPage } from './modules/web/recipes';
import { handleCertificatesPage, handleCreateCertificate } from './modules/web/certificates';
import {
  handleExportsPage,
  handleCreateExportTokenWeb,
  handleRevokeExportTokenWeb,
  handlePublicExport,
} from './modules/web/exports';
import { handleClientsPage, handleSaveClientBrand } from './modules/web/clients';
import { renderRobotsTxt, renderSecurityTxt, renderSitemapXml } from './modules/web/meta';
import {
  handlePrivacyPage,
  handleRefundPolicyPage,
  handleTermsPage,
  supportEmail,
} from './modules/web/legal';
import {
  handleCreateApiKeyWeb,
  handleDeleteAccountWeb,
  handleRevokeApiKeyWeb,
  handleSettingsPage,
} from './modules/web/settings';
import {
  handleExportDataJson,
  handleExportEventsCsv,
  handleExportMonitorsCsv,
} from './modules/web/data-export';
import {
  handleAdminLogin,
  handleAdminLoginPage,
  handleAdminLogout,
  handleAdminPage,
} from './modules/web/admin';
import { handleListOrdersApi } from './modules/api/billing';
import {
  handleDeleteConnectionApi,
  handleGetConnectionApi,
  handleGetConnectionUsageApi,
  handleListConnectionResourcesApi,
  handleListConnectionsApi,
} from './modules/api/connections';
import {
  handleAgentCaptchaApi,
  handleAgentCompleteJobApi,
  handleAgentCreateApprovalApi,
  handleAgentHeartbeatApi,
  handleAgentJobsApi,
  handleAgentListApprovalsApi,
  handleAgentLeaseJobApi,
  handleAgentNtfySettingsApi,
  handleAgentPushSubscribeApi,
  handleAgentRegisterDeviceApi,
  handleAgentReleaseJobApi,
  handleAgentVaultBackupApi,
  handleAgentVaultMetadataApi,
  handleAgentVerifyApprovalApi,
  requireAgentReader,
} from './modules/agent/routes';
import { handleAgentUpdaterManifest } from './modules/agent/updater';

export interface AppDependencies {
  github?: GitHubClient;
  fetcher?: Fetcher;
  paygateFetcher?: Fetcher;
}

function sanitizeSource(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function createApp(dependencies: AppDependencies = {}) {
  const github = dependencies.github ?? realGitHubClient;
  const webhookFetcher: Fetcher = dependencies.fetcher ?? ((url, init) => fetch(url, init));
  const paygateFetcher: Fetcher = dependencies.paygateFetcher ?? ((url, init) => fetch(url, init));
  const app = new Hono<AppEnv>();

  app.use('*', securityHeaders);
  app.use('*', csrfProtection);
  app.use('/api/v1/agent/*', agentCors);

  app.get('/', (c) => {
    const waitlistState = c.req.query('waitlist');
    const source = sanitizeSource(c.req.query('source'));
    c.header('Cache-Control', 'no-store');
    return c.html(renderLanding({ waitlistState, source, supportEmail: supportEmail(c) }));
  });

  app.get('/sample-report', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.html(renderSampleReport(supportEmail(c)));
  });

  app.get('/terms', handleTermsPage);
  app.get('/privacy', handlePrivacyPage);
  app.get('/refund-policy', handleRefundPolicyPage);
  app.get('/auth/github', beginGithubAuth);
  app.get('/auth/github/callback', (c) => handleGithubCallback(c, github));
  app.post('/auth/logout', handleLogout);
  app.get('/app', handleAppPage);
  app.get('/app/connections', handleConnectionsPage);
  app.post('/app/connections', handleCreateConnectionWeb);
  app.post('/app/connections/:provider/start', (c) => handleStartConnectionWeb(c));
  app.get('/oauth/connectors/:provider/callback', (c) => handleOAuthCallback(c, webhookFetcher));
  app.post('/app/connections/:id/revoke', handleRevokeConnectionWeb);
  app.get('/app/review', handleReviewQueuePage);
  app.post('/app/review/:id/acknowledge', handleAcknowledgeReview);
  app.post('/app/review/:id/dismiss', handleDismissReview);
  app.post('/app/monitors/:id/clusters/:clusterId/suppress', handleSuppressCluster);
  app.post('/app/monitors/:id/clusters/:clusterId/unsuppress', handleUnsuppressCluster);
  app.get('/app/monitors/new', handleNewMonitorPage);
  app.post('/app/monitors', handleCreateMonitor);
  app.get('/app/monitors/:id', handleMonitorDetail);
  app.post('/app/monitors/:id', handleUpdateMonitor);
  app.post('/app/monitors/:id/rules', handleCreateRule);
  app.post('/app/monitors/:id/rules/preview', handlePreviewRule);
  app.post('/app/monitors/:id/rules/:ruleId/delete', handleDeleteRule);
  app.post('/app/monitors/:id/ignore/preview', handlePreviewIgnoreChange);
  app.post('/app/monitors/:id/ignore', handleIgnoreChange);
  app.post('/app/monitors/:id/packs/preview', handlePreviewPack);
  app.post('/app/monitors/:id/packs/apply', handleApplyPack);
  app.post('/app/monitors/:id/maintenance', handleCreateMaintenanceWindow);
  app.post('/app/monitors/:id/maintenance/:windowId/delete', handleDeleteMaintenanceWindow);
  app.post('/app/monitors/:id/pause', handlePauseMonitor);
  app.post('/app/monitors/:id/resume', handleResumeMonitor);
  app.post('/app/monitors/:id/rebaseline', (c) => handleRebaselineMonitor(c, webhookFetcher));
  app.post('/app/monitors/:id/webhook/test', (c) => handleTestWebhook(c, webhookFetcher));
  app.post('/app/monitors/:id/webhook/rotate', handleRotateWebhook);
  app.post('/app/monitors/:id/events/:eventId/replay', (c) =>
    handleReplayWebhook(c, webhookFetcher),
  );
  app.post('/app/monitors/:id/events/:eventId/feedback', handleSetEventFeedback);
  app.post('/app/monitors/:id/delete', handleDeleteMonitor);
  app.get('/app/feeds', handleFeedsPage);
  app.post('/app/feeds', handleCreateFeedTokenWeb);
  app.post('/app/feeds/:id/revoke', handleRevokeFeedTokenWeb);
  app.get('/app/reports', handleReportsPage);
  app.post('/app/reports', handleCreateReport);
  app.post('/app/reports/:id/revoke', handleRevokeReport);
  app.post('/app/reports/:id/regenerate', handleRegenerateReport);
  app.get('/app/billing', handleBillingPage);
  app.post('/app/billing', (c) => handleCreateOrder(c, paygateFetcher));
  app.get('/app/playbooks', handlePlaybooksPage);
  app.get('/app/recipes', handleRecipesPage);
  app.get('/app/certificates', handleCertificatesPage);
  app.post('/app/certificates', handleCreateCertificate);
  app.get('/app/clients', handleClientsPage);
  app.post('/app/clients', handleSaveClientBrand);
  app.get('/app/exports', handleExportsPage);
  app.post('/app/exports', handleCreateExportTokenWeb);
  app.post('/app/exports/:id/revoke', handleRevokeExportTokenWeb);
  app.get('/app/settings', handleSettingsPage);
  app.get('/app/settings/export', handleExportDataJson);
  app.get('/app/settings/export/monitors.csv', handleExportMonitorsCsv);
  app.get('/app/settings/export/events.csv', handleExportEventsCsv);
  app.post('/app/settings/api-keys', handleCreateApiKeyWeb);
  app.post('/app/settings/api-keys/:id/revoke', handleRevokeApiKeyWeb);
  app.post('/app/settings/account/delete', handleDeleteAccountWeb);
  app.get('/r/:token', handlePublicReport);
  app.get('/exports/:token', handlePublicExport);
  app.get('/keys/receipts.json', handleReceiptJwks);
  app.get('/.well-known/http-message-signatures-directory', handleWebBotAuthWellKnown);
  app.post(
    '/api/v1/web-bot-auth/sign',
    requireWebBotAuthEnabled,
    requireApiKey,
    handleWebBotAuthSignApi,
  );
  app.post('/api/verify-receipt', handleVerifyReceipt);
  app.get('/feeds/:token', handlePublicFeed);
  app.get('/billing/paygate/callback', handlePayGateCallback);

  app.get('/admin', handleAdminPage);
  app.get('/admin/login', handleAdminLoginPage);
  app.post('/admin/login', handleAdminLogin);
  app.post('/admin/logout', handleAdminLogout);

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
  app.post('/api/v1/monitors/:id/rebaseline', requireApiKey, (c) =>
    handleRebaselineMonitorApi(c, webhookFetcher),
  );
  app.post('/api/v1/monitors/:id/webhook/test', requireApiKey, (c) =>
    handleTestWebhookApi(c, webhookFetcher),
  );
  app.post('/api/v1/monitors/:id/webhook/replay', requireApiKey, (c) =>
    handleReplayWebhookApi(c, webhookFetcher),
  );
  app.post('/api/v1/monitors/:id/webhook/rotate', requireApiKey, handleRotateWebhookApi);
  app.get('/api/v1/monitors/:id/webhook/deliveries', requireApiKey, handleListWebhookDeliveriesApi);
  app.get('/api/v1/monitors/:id/rules', requireApiKey, handleListRulesApi);
  app.post('/api/v1/monitors/:id/rules', requireApiKey, handleCreateRuleApi);
  app.patch('/api/v1/monitors/:id/rules/:ruleId', requireApiKey, handleUpdateRuleApi);
  app.delete('/api/v1/monitors/:id/rules/:ruleId', requireApiKey, handleDeleteRuleApi);
  app.post('/api/v1/monitors/:id/rules/preview', requireApiKey, handlePreviewRulesApi);
  app.post('/api/v1/monitors/:id/ignore', requireApiKey, handleIgnoreChangeApi);
  app.post('/api/v1/events/:id/replay', requireApiKey, (c) =>
    handleReplayEventApi(c, webhookFetcher),
  );
  app.post('/api/v1/events/:id/feedback', requireApiKey, handleSetEventFeedbackApi);
  app.delete('/api/v1/monitors/:id', requireApiKey, handleDeleteMonitorApi);
  app.get('/api/v1/connections', requireApiKey, handleListConnectionsApi);
  app.get('/api/v1/connections/:id', requireApiKey, handleGetConnectionApi);
  app.delete('/api/v1/connections/:id', requireApiKey, handleDeleteConnectionApi);
  app.get('/api/v1/connections/:id/resources', requireApiKey, handleListConnectionResourcesApi);
  app.get('/api/v1/connections/:id/usage', requireApiKey, handleGetConnectionUsageApi);
  app.get('/api/v1/events', requireApiKey, handleListEventsApi);
  app.get('/api/v1/orders', requireApiKey, handleListOrdersApi);
  app.get('/api/v1/export', requireApiKey, handleExportDataJson);
  app.get('/api/v1/export/monitors.csv', requireApiKey, handleExportMonitorsCsv);
  app.get('/api/v1/export/events.csv', requireApiKey, handleExportEventsCsv);
  app.post('/api/v1/agent/heartbeat', requireApiKey, requireAgentReader, handleAgentHeartbeatApi);
  app.get('/api/v1/agent/jobs', requireApiKey, requireAgentReader, handleAgentJobsApi);
  app.post(
    '/api/v1/agent/jobs/:id/lease',
    requireApiKey,
    requireAgentReader,
    handleAgentLeaseJobApi,
  );
  app.post(
    '/api/v1/agent/jobs/:id/release',
    requireApiKey,
    requireAgentReader,
    handleAgentReleaseJobApi,
  );
  app.post(
    '/api/v1/agent/jobs/:id/complete',
    requireApiKey,
    requireAgentReader,
    handleAgentCompleteJobApi,
  );
  app.post(
    '/api/v1/agent/devices',
    requireApiKey,
    requireAgentReader,
    handleAgentRegisterDeviceApi,
  );
  app.put('/api/v1/agent/vault', requireApiKey, requireAgentReader, handleAgentVaultMetadataApi);
  app.post(
    '/api/v1/agent/vault/backup',
    requireApiKey,
    requireAgentReader,
    handleAgentVaultBackupApi,
  );
  app.get(
    '/api/v1/agent/approvals',
    requireApiKey,
    requireAgentReader,
    handleAgentListApprovalsApi,
  );
  app.post(
    '/api/v1/agent/approvals',
    requireApiKey,
    requireAgentReader,
    handleAgentCreateApprovalApi,
  );
  app.post(
    '/api/v1/agent/approvals/:id/verify',
    requireApiKey,
    requireAgentReader,
    handleAgentVerifyApprovalApi,
  );
  app.post(
    '/api/v1/agent/push-subscriptions',
    requireApiKey,
    requireAgentReader,
    handleAgentPushSubscribeApi,
  );
  app.put('/api/v1/agent/ntfy', requireApiKey, requireAgentReader, handleAgentNtfySettingsApi);
  app.post(
    '/api/v1/agent/jobs/:id/captcha',
    requireApiKey,
    requireAgentReader,
    handleAgentCaptchaApi,
  );
  app.get('/agent-updater/:target/:arch/:current_version', handleAgentUpdaterManifest);
  app.get('/api/v1/reports', requireApiKey, handleListReportsApi);
  app.post('/api/v1/reports', requireApiKey, handleCreateReportApi);
  app.post('/api/v1/reports/:id/revoke', requireApiKey, handleRevokeReportApi);
  app.post('/api/v1/reports/:id/regenerate', requireApiKey, handleRegenerateReportApi);

  app.get('/health', async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1 AS ok').first();
      const cron = await loadCronHealth(c.env.DB, Date.now(), cronStaleAfterSeconds(c.env));
      c.header('Cache-Control', 'no-store');
      if (cron.stale) {
        log('warn', 'health.cron_stale', {
          request_id: c.get('requestId'),
          age_seconds: cron.age_seconds,
          consecutive_failures: cron.consecutive_failures,
        });
        return c.json({ ok: false, app: 'AlertLark', db: 'ok' }, 503);
      }
      return c.json({ ok: true, app: 'AlertLark', db: 'ok' });
    } catch (error) {
      log('error', 'health.db_failed', {
        request_id: c.get('requestId'),
        error: error instanceof Error ? error.name : 'unknown',
      });
      c.header('Cache-Control', 'no-store');
      return c.json({ ok: false, app: 'AlertLark', db: 'error' }, 503);
    }
  });

  app.get('/.well-known/security.txt', (c) => {
    c.header('Content-Type', 'text/plain; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(renderSecurityTxt(c.env.APP_URL, supportEmail(c)));
  });

  app.get('/robots.txt', (c) => {
    c.header('Content-Type', 'text/plain; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(renderRobotsTxt(c.env.APP_URL));
  });

  app.get('/sitemap.xml', (c) => {
    c.header('Content-Type', 'application/xml; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(renderSitemapXml(c.env.APP_URL));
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
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>Page not found</h1><p><a href="/">Back to AlertLark</a></p></main></body></html>',
      404,
    );
  });

  app.onError((error, c) => {
    log('error', 'http.unhandled_error', {
      request_id: c.get('requestId'),
      error: error instanceof Error ? error.name : 'unknown',
      path: safeLogPath(c.req.path),
    });
    if (c.req.path.startsWith('/api/')) {
      return jsonError(c, 500, 'internal_error', 'Something went wrong.');
    }
    c.header('Cache-Control', 'no-store');
    return c.html(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Error — AlertLark</title><link rel="stylesheet" href="/assets/app.css"></head><body><a class="skip-link" href="#main">Skip to content</a><main id="main" class="container section"><h1>Something went wrong</h1><p><a href="/">Back to AlertLark</a></p></main></body></html>',
      500,
    );
  });

  return app;
}
