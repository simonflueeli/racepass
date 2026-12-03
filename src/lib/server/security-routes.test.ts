/** Route-level security checks: login rate limit + fail-closed email, race API paywall, config gate. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { missingAuthConfig } from './devtools';
import { EmailNotConfiguredError } from './email';
import * as t from './db/schema';
import { createTestDb, seedRace, seedUser } from './testing/db';
import type { Db } from './db/index';

const h = vi.hoisted(
	(): {
		env: Record<string, string>;
		db: unknown;
		signIn: (...args: unknown[]) => Promise<unknown>;
	} => ({ env: {}, db: null, signIn: () => Promise.resolve(null) })
);
vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/bindings.ts', () => ({ getEnv: () => h.env }));
vi.mock('#lib/server/db/index.ts', () => ({
	getDb: () => h.db,
	getFiles: () => ({ get: () => Promise.resolve(null) })
}));
vi.mock('#lib/server/auth.ts', () => ({
	getAuth: () => ({ api: { signInMagicLink: (...a: unknown[]) => h.signIn(...a) } }),
	isGoogleEnabled: () => false
}));

const login = await import('../../routes/login/+page.server');
const raceRoute = await import('../../routes/api/races/[id]/+server');

let db: Db;
let logs: string[];

beforeEach(async () => {
	db = createTestDb();
	h.db = db;
	h.env = {};
	h.signIn = vi.fn().mockResolvedValue({ status: true });
	logs = [];
	for (const level of ['log', 'warn', 'error'] as const) {
		vi.spyOn(console, level).mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
	}
	await seedUser(db, 'u1');
	await seedRace(db, 'u1', 'r1');
});

function loginEvent(email: string, ip = '203.0.113.7') {
	const body = new URLSearchParams({ email, next: '/races' });
	const request = new Request('http://localhost/login?/email', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip },
		body
	});
	return { request, url: new URL(request.url), locals: { user: null, session: null } } as never;
}

/** Runs the action: the redirect (303) is thrown, fail() is returned. */
async function submit(email: string, ip?: string): Promise<{ status: number; data?: unknown }> {
	try {
		const r = (await login.actions.email(loginEvent(email, ip))) as {
			status: number;
			data: unknown;
		};
		return { status: r.status, data: r.data };
	} catch (e) {
		const x = e as { status: number; location?: string };
		return { status: x.status, data: x.location };
	}
}

describe('/login email action', () => {
	it('redirects to check-email without the address in the URL', async () => {
		const r = await submit('Ana@Example.com');
		expect(r).toEqual({ status: 303, data: '/login/check-email' });
		const [arg] = vi.mocked(h.signIn).mock.calls[0] as [{ body: { email: string } }];
		expect(arg.body.email).toBe('ana@example.com');
	});

	it('rate limits per email (3 / 10 min) with the "Too many attempts" message', async () => {
		for (let i = 0; i < 3; i++)
			expect((await submit('a@example.com', `10.0.0.${i}`)).status).toBe(303);
		const blocked = await submit('A@example.com', '10.0.0.99');
		expect(blocked.status).toBe(429);
		expect(blocked.data).toMatchObject({
			error: 'Too many attempts. Please try again in 10 minutes.'
		});
		expect(h.signIn).toHaveBeenCalledTimes(3);
		expect(logs.join('\n')).not.toContain('example.com');
	});

	it('rate limits per IP (10 / 10 min)', async () => {
		for (let i = 0; i < 10; i++) expect((await submit(`u${i}@example.com`)).status).toBe(303);
		expect((await submit('other@example.com')).status).toBe(429);
		expect((await submit('other@example.com', '198.51.100.1')).status).toBe(303);
	});

	it('is off with the dev gate open (e2e: all workers share one IP)', async () => {
		h.env = { ENABLE_DEV_OUTBOX: '1' };
		for (let i = 0; i < 5; i++) expect((await submit('a@example.com')).status).toBe(303);
		expect(await db.select().from(t.rateLimit).all()).toHaveLength(0);
	});

	it('shows a generic error and logs no address when email is not configured', async () => {
		h.signIn = vi.fn().mockRejectedValue(new EmailNotConfiguredError());
		const r = await submit('secret.person@example.com');
		expect(r.status).toBe(500);
		expect(r.data).toMatchObject({
			error: 'We could not send the email. Please try again in a minute.'
		});
		const all = logs.join('\n');
		expect(all).toContain('magic_link_failed');
		expect(all).not.toContain('secret.person');
	});
});

describe('GET /api/races/[id]', () => {
	const full = {
		engineVersion: 'x',
		totalS: 18000,
		rangeS: [17000, 19000],
		swimS: 1,
		t1S: 2,
		bikeS: 3,
		t2S: 4,
		runS: 5,
		bike: { sections: [{ targetW: 250 }] },
		run: { blocks: [] },
		fuel: { items: [] },
		cheer: []
	};
	const get = () =>
		raceRoute.GET({
			request: new Request('http://localhost/api/races/r1'),
			url: new URL('http://localhost/api/races/r1'),
			locals: { user: { id: 'u1', email: 'u1@example.com', name: 'U', isAdmin: false } },
			params: { id: 'r1' }
		} as never);

	beforeEach(async () => {
		await db.insert(t.plan).values({
			id: 'p1',
			raceId: 'r1',
			version: 1,
			engineVersion: 'x',
			inputsJson: '{}',
			outputJson: JSON.stringify(full),
			createdAt: 1
		});
	});

	it('returns only the free prediction fields without access, even if a full plan is stored', async () => {
		const body = await (await get()).json<{ plan: { prediction: Record<string, unknown> } }>();
		expect(Object.keys(body.plan.prediction).sort()).toEqual(
			['bikeS', 'engineVersion', 'rangeS', 'runS', 'swimS', 't1S', 't2S', 'totalS'].sort()
		);
		expect(JSON.stringify(body)).not.toContain('targetW');
	});

	it('returns the stored plan with access', async () => {
		await db.insert(t.entitlement).values({
			id: 'e1',
			userId: 'u1',
			kind: 'race_pass',
			raceId: 'r1',
			status: 'active',
			createdAt: 1
		});
		const body = await (await get()).json<{ plan: { prediction: Record<string, unknown> } }>();
		expect(body.plan.prediction).toHaveProperty('bike');
	});
});

describe('missingAuthConfig (production fail-closed)', () => {
	it('names missing secrets in production only', () => {
		expect(missingAuthConfig({}, false)).toEqual(['BETTER_AUTH_SECRET', 'BETTER_AUTH_URL']);
		expect(
			missingAuthConfig({ BETTER_AUTH_SECRET: 's', BETTER_AUTH_URL: 'https://x' }, false)
		).toEqual([]);
		expect(missingAuthConfig({}, true)).toEqual([]);
		expect(missingAuthConfig({ ENABLE_DEV_OUTBOX: '1' }, false)).toEqual([]);
	});
});
