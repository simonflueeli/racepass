import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { exportUserData } from '#lib/server/races.ts';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await exportUserData(getDb(), getFiles(), user.id);
	return new Response(JSON.stringify(data, null, 2), {
		headers: {
			'content-type': 'application/json',
			'content-disposition': 'attachment; filename="pacecard-data.json"',
			'cache-control': 'no-store'
		}
	});
};
