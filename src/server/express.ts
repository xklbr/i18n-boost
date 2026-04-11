import express, { Router } from 'express';
import type { I18nHandlerOptions } from './types.js';
import { handleSync, I18nHandlerError } from './handler.js';

const BLOCKED_ENVS = ['production', 'staging'];

export function createI18nRouter(options: I18nHandlerOptions): Router {
  const env = process.env['NODE_ENV'];
  if (BLOCKED_ENVS.includes(env ?? '')) {
    throw new Error(
      `[i18n-boost] createI18nRouter() is a development-only tool and must not run in '${env}'. ` +
      `Remove it from your production server setup.`,
    );
  }

  const router = Router();
  router.use(express.json({ limit: '1mb' }));
  router.post('/sync', async (req, res) => {
    try {
      const rawSecret = req.headers['x-i18n-secret'];
      const requestSecret = Array.isArray(rawSecret) ? rawSecret[0] : rawSecret;
      const result = await handleSync(req.body, {
        ...options,
        requestSecret,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof I18nHandlerError) {
        res.status(err.statusCode).json({ error: err.message });
      } else {
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  });
  return router;
}
