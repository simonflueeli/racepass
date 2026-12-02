import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getAuth } from '#lib/server/auth.ts';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { deleteAccountData } from '#lib/server/races.ts';

/** Permanently deletes the account: rows, sessions and stored files. */
export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	await deleteAccountData(getDb(), getFiles(), user.id);
	try {
		await getAuth(event).api.signOut({ headers: event.request.headers });
	} catch {
		// The session row is already gone.
	}
	for (const name of ['better-auth.session_token', '__Secure-better-auth.session_token']) {
		event.cookies.delete(name, { path: '/' });
	}
	return json({ ok: true });
};
