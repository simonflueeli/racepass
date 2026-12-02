import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export function getDb(platform: App.Platform | undefined) {
	const d1 = platform?.env?.DB;
	if (!d1) throw new Error('D1 binding "DB" is not available on this platform');
	return drizzle(d1, { schema });
}
