import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      // Unix sockets (Cloud SQL proxy) and loopback use a local connection.
      // Require a verified TLS certificate on other network connections.
      ssl: !process.env.SQL_HOST || /^(?:\/|localhost$|127\.0\.0\.1$|::1$)/.test(process.env.SQL_HOST)
        ? false : { rejectUnauthorized: true, ca: process.env.SQL_CA_CERT?.replace(/\\n/g, '\n') },
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', () => {
      console.error('The database connection closed unexpectedly.');
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
