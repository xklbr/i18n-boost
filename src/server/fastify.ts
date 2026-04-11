import type { FastifyInstance } from 'fastify';
import type { I18nHandlerOptions } from './types.js';
import { handleSync, I18nHandlerError } from './handler.js';

const BLOCKED_ENVS = ['production', 'staging'];

export function createI18nPlugin(options: I18nHandlerOptions) {
  const env = process.env['NODE_ENV'];
  if (BLOCKED_ENVS.includes(env ?? '')) {
    throw new Error(
      `[i18n-boost] createI18nPlugin() is a development-only tool and must not run in '${env}'. ` +
      `Remove it from your production server setup.`,
    );
  }

  return async function plugin(fastify: FastifyInstance) {
    fastify.post('/sync', { bodyLimit: 1_048_576 }, async (request, reply) => {
      try {
        const result = await handleSync(request.body, {
          ...options,
          requestSecret: request.headers['x-i18n-secret'] as string | undefined,
        });
        return result;
      } catch (err) {
        if (err instanceof I18nHandlerError) {
          return reply.status(err.statusCode).send({ error: err.message });
        }
        return reply.status(500).send({ error: 'Internal server error' });
      }
    });
  };
}
