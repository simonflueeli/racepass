/** POST /api/races + createRace: body limit on streamed bodies, aid-station validation, per-user cap. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { MAX_BODY_BYTES, type CreateRaceInput } from '#lib/race-schema.ts';
import type { D1Db } from './db/index';
import * as t from './db/schema';
import { createTestDb, seedRace, seedUser } from './testing/db';
import { createRace, MAX_RACES_PER_USER } from './races';

const h = vi.hoisted((): { db: unknown; files: unknown } => ({ db: null, files: null }));
vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/bindings.ts', () => ({ getEnv: () => ({}) }));
vi.mock('#lib/server/db/index.ts', () => ({ getDb: () => h.db, getFiles: () => h.files }));

const route = await import('../../routes/api/races/+server');

const gpx = readFileSync(
	new URL('../../../tests/fixtures/bike-70.3-2loops.gpx', import.meta.url),
	'utf8'
);
const files = {
	put: () => Promise.resolve(),
	delete: () => Promise.resolve()
} as unknown as R2Bucket;
const user = { id: 'u1', email: 'u1@example.com', name: 'U', isAdmin: false };

const input = (over: Partial<CreateRaceInput> = {}): CreateRaceInput => ({
	race: {
		name: 'Test',
		distanceType: '70.3',
		customSwimM: null,
		customBikeKm: null,
		customRunKm: null,
		date: '',
		startTime: '08:00'
	},
	bikeGpx: { fileName: 'bike.gpx', text: gpx },
	runGpx: null,
	bikeLoops: null,
	aidStations: null,
	athlete: {
		goal: { type: 'finish_strong' },
		inputs: {
			swimPaceSPer100m: 110,
			ftpW: 280,
			position: 'tt',
			runThresholdSPerKm: 265,
			weightKg: 74,
			sweatLPerH: 0.9,
			salty: false
		}
	},
	...over
});

async function status(p: unknown): Promise<number> {
	try {
		const r = (await p) as Response;
		return r.status;
	} catch (e) {
		return (e as { status: number }).status;
	}
}

let db: D1Db;
beforeEach(async () => {
	// The test db has no D1 batch: awaiting each statement in order is equivalent here.
	db = Object.assign(createTestDb(), {
		batch: async (ops: PromiseLike<unknown>[]) => {
			for (const op of ops) await op;
		}
	}) as unknown as D1Db;
	h.db = db;
	h.files = files;
	await seedUser(db, 'u1');
});

describe('createRace', () => {
	it('creates a race', async () => {
		expect(await createRace(db, files, 'u1', input())).toBeTruthy();
	});

	it('rejects invalid aid stations on create (as patchRace does)', async () => {
		const unsorted = input({
			aidStations: [
				{ atM: 5000, label: 'B', source: 'user' },
				{ atM: 1000, label: 'A', source: 'user' }
			]
		});
		await expect(createRace(db, files, 'u1', unsorted)).rejects.toMatchObject({ status: 400 });
		const beyond = input({ aidStations: [{ atM: 900_000, label: 'X', source: 'user' }] });
		await expect(createRace(db, files, 'u1', beyond)).rejects.toMatchObject({ status: 400 });
		expect(await db.select().from(t.race)).toHaveLength(0);
	});

	it('caps saved races per user with a friendly 409; other users and deletions are unaffected', async () => {
		for (let i = 0; i < MAX_RACES_PER_USER; i++) await seedRace(db, 'u1', `r${i}`);
		await expect(createRace(db, files, 'u1', input())).rejects.toMatchObject({
			status: 409,
			body: { message: expect.stringContaining('limit of 25') as unknown }
		});
		await seedUser(db, 'u2');
		expect(await createRace(db, files, 'u2', input())).toBeTruthy();
		await db.delete(t.race).where(eq(t.race.id, 'r0'));
		expect(await createRace(db, files, 'u1', input())).toBeTruthy();
	});
});

describe('POST /api/races body limit', () => {
	const ev = (request: Request) =>
		({ request, url: new URL(request.url), locals: { user, session: null } }) as never;
	const url = 'http://localhost/api/races';

	it('413 for a chunked body without content-length above the limit', async () => {
		const chunk = new TextEncoder().encode('x'.repeat(1024 * 1024));
		let sent = 0;
		const stream = new ReadableStream<Uint8Array>({
			pull(c) {
				if (sent > MAX_BODY_BYTES) return c.close();
				sent += chunk.byteLength;
				c.enqueue(chunk);
			}
		});
		const req = new Request(url, {
			method: 'POST',
			body: stream,
			headers: { 'content-type': 'application/json' },
			// @ts-expect-error Node fetch requires duplex for streamed bodies
			duplex: 'half'
		});
		expect(req.headers.get('content-length')).toBeNull();
		expect(await status(route.POST(ev(req)))).toBe(413);
	});

	it('400 for invalid JSON and 201 for a valid body', async () => {
		const post = (body: string) =>
			new Request(url, { method: 'POST', body, headers: { 'content-type': 'application/json' } });
		expect(await status(route.POST(ev(post('{nope'))))).toBe(400);
		expect(await status(route.POST(ev(post(JSON.stringify(input())))))).toBe(201);
	});
});
