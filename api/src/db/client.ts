import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is not set');

export const pool = new Pool({ connectionString });

export const db = drizzle({ client: pool });

export type Database = typeof db;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Anything that can run a statement. Services take this rather than importing
 * `db` directly, so a caller can compose several of them into one transaction.
 */
export type Executor = Database | Transaction;
