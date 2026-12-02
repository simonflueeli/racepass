import { drizzle } from 'drizzle-orm/d1';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { getEnv } from '../bindings';
import * as schema from './schema';

/** Any async SQLite Drizzle database over the app schema (D1 in production, a test double in unit tests). */
export type Db = BaseSQLiteDatabase<'async', unknown, typeof schema>;

export function getDb() {
	const d1 = getEnv().DB;
	if (!d1) throw new Error('D1 binding "DB" is not available');
	return drizzle(d1, { schema });
}

export type D1Db = ReturnType<typeof getDb>;

export function getFiles(): R2Bucket {
	const files = getEnv().FILES;
	if (!files) throw new Error('R2 binding "FILES" is not available');
	return files;
}
