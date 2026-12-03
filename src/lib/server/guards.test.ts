import { describe, expect, it } from 'vitest';
import { getOwnedRace, requireUser, requireUserOrLogin } from './guards';
import { createTestDb, seedRace, seedUser } from './testing/db';

const user = { id: 'u1', email: 'a@example.com', name: 'A', isAdmin: false, locale: null };
const locals = (u: typeof user | null) => ({ user: u, session: null, locale: 'en' as const });

function thrown(fn: () => unknown): { status: number; location?: string } {
	try {
		fn();
	} catch (e) {
		return e as { status: number; location?: string };
	}
	throw new Error('did not throw');
}

describe('requireUser', () => {
	it('returns the signed-in user', () => {
		expect(requireUser({ locals: locals(user) })).toBe(user);
	});
	it('throws 401 when signed out', () => {
		expect(thrown(() => requireUser({ locals: locals(null) })).status).toBe(401);
	});
});

describe('requireUserOrLogin', () => {
	it('redirects to login and remembers where to come back to', () => {
		const e = thrown(() =>
			requireUserOrLogin({ locals: locals(null), url: new URL('http://x/races/1?a=b') })
		);
		expect(e.status).toBe(303);
		expect(e.location).toBe('/login?next=%2Fraces%2F1%3Fa%3Db');
	});
});

describe('getOwnedRace', () => {
	it('returns the owner’s race', async () => {
		const db = createTestDb();
		await seedUser(db, 'u1');
		await seedRace(db, 'u1', 'r1');
		expect((await getOwnedRace(db, 'u1', 'r1')).id).toBe('r1');
	});

	it('answers 404, not 403, for another user’s race and for unknown ids', async () => {
		const db = createTestDb();
		await seedUser(db, 'u1');
		await seedUser(db, 'u2');
		await seedRace(db, 'u1', 'r1');
		for (const [uid, rid] of [
			['u2', 'r1'],
			['u1', 'missing']
		]) {
			await expect(getOwnedRace(db, uid, rid)).rejects.toMatchObject({ status: 404 });
		}
	});
});
