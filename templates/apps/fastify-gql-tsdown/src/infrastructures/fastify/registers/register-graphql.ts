import { FastifyInstance } from 'fastify';
import mercurius, { MercuriusOptions } from 'mercurius';

/**
 * 註冊 GraphQL（mercurius），預設端點為 POST/GET /graphql
 */
export async function registerGraphql(app: FastifyInstance, options: MercuriusOptions) {
  await app.register(mercurius, options);
}
