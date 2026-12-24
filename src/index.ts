import { createApp } from './app';
import { runScheduled } from './modules/checker';

const app = createApp();

export default {
  fetch: app.fetch,
  scheduled: runScheduled,
};
