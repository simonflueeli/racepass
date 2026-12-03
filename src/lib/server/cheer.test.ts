import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ENGINE_VERSION } from '#lib/engine/index.ts';
import * as t from './db/schema';
import { createTestDb, seedRace, seedUser } from './testing/db';
import {
	defaultDisplayName,
	firstName,
	loadPublicCheer,
	makeSlug,
	randomSuffix,
	setCheerLink,
	slugifyName
} from './cheer';

describe('slug generation', () => {
	it('folds to ASCII lowercase', () => {
		expect(slugifyName('Zoë')).toBe('zoe');
		expect(slugifyName('Søren')).toBe('soren');
		expect(slugifyName('Jürgen')).toBe('jurgen');
		expect(slugifyName('Łukasz')).toBe('lukasz');
		expect(slugifyName('李')).toBe('athlete');
	});
	it('caps the name part at 16 characters', () => {
		expect(slugifyName('Abcdefghijklmnopqrstuvwxyz')).toHaveLength(16);
	});
	it('is name-dash-8 random lowercase alphanumerics', () => {
		expect(makeSlug('Zoë', 'ab12')).toBe('zoe-ab12');
		for (let i = 0; i < 50; i++) expect(randomSuffix()).toMatch(/^[a-z0-9]{8}$/);
	});
	it('takes the first word, max 30 chars', () => {
		expect(firstName('  Simon  Meier ')).toBe('Simon');
		expect(firstName('x'.repeat(50))).toHaveLength(30);
		expect(defaultDisplayName({ name: '', email: 'anna.k@example.com' })).toBe('anna.k');
		expect(defaultDisplayName({ name: 'Anna Klein', email: 'a@b.c' })).toBe('Anna');
	});
});

const user = { id: 'u1', name: 'Zoë Smith', email: 'zoe@example.com' };

async function world() {
	const db = createTestDb();
	await seedUser(db, 'u1');
	await seedUser(db, 'u2');
	await seedRace(db, 'u1', 'r1');
	await seedRace(db, 'u2', 'r2');
	return db;
}

describe('setCheerLink', () => {
	it('creates once, reuses the slug on re-enable, keeps it when disabled', async () => {
		const db = await world();
		const a = await setCheerLink(db, user, 'r1', true, 'Zoë Smith');
		expect(a?.slug).toMatch(/^zoe-[a-z0-9]{8}$/);
		expect(a?.displayName).toBe('Zoë');
		const off = await setCheerLink(db, user, 'r1', false);
		expect(off).toMatchObject({ slug: a?.slug, enabled: false });
		const on = await setCheerLink(db, user, 'r1', true);
		expect(on).toMatchObject({ slug: a?.slug, enabled: true });
	});
	it('retries on slug collision', async () => {
		const db = await world();
		const seq = ['aaaa', 'aaaa', 'bbbb'];
		const next = () => seq.shift() ?? 'zzzz';
		const a = await setCheerLink(db, user, 'r1', true, 'Zoe', next);
		const b = await setCheerLink(db, { ...user, id: 'u2' }, 'r2', true, 'Zoe', next);
		expect(a?.slug).toBe('zoe-aaaa');
		expect(b?.slug).toBe('zoe-bbbb');
	});
	it('does not create a row when disabling a link that never existed', async () => {
		const db = await world();
		expect(await setCheerLink(db, user, 'r1', false)).toBeNull();
	});
});

async function publicWorld() {
	const db = await world();
	await db.insert(t.plan).values({
		id: 'p1',
		raceId: 'r1',
		version: 1,
		engineVersion: ENGINE_VERSION,
		inputsJson: JSON.stringify({
			setup: {
				swimM: 1900,
				bikeM: 90000,
				runM: 21097,
				startTime: '08:00',
				goal: { type: 'target' }
			},
			athlete: { weightKg: 74, ftpW: 280, email: 'zoe@example.com' }
		}),
		outputJson: JSON.stringify({
			engineVersion: ENGINE_VERSION,
			totalS: 18000,
			bike: { avgW: 205, npW: 210, sections: [] },
			run: { avgPaceSPerKm: 290, blocks: [] },
			fuel: { carbsGPerH: 80, items: [] },
			cheer: [
				{ label: 'Swim exit', note: 'By the lake', clockTime: '08:41', raceS: 2460 },
				{ label: 'Finish line', note: 'Be there by 12:50', clockTime: '13:02', raceS: 18000 }
			]
		}),
		createdAt: 1
	});
	await db
		.update(t.race)
		.set({ goalType: 'target', goalTimeS: 18000, date: '2099-06-14' })
		.where(eq(t.race.id, 'r1'));
	await db.insert(t.entitlement).values({
		id: 'e1',
		userId: 'u1',
		kind: 'race_pass',
		raceId: 'r1',
		status: 'active',
		createdAt: 1
	});
	const link = await setCheerLink(db, user, 'r1', true, 'Zoë');
	return { db, slug: link!.slug };
}

const noFiles = () => {
	throw new Error('the stored plan must be used without touching R2 or the engine');
};

async function status(p: Promise<unknown>) {
	try {
		await p;
	} catch (e) {
		return (e as { status: number }).status;
	}
	return 200;
}

describe('loadPublicCheer', () => {
	it('returns exactly the allowed keys, from the stored plan', async () => {
		const { db, slug } = await publicWorld();
		const c = await loadPublicCheer(db, noFiles, slug);
		expect(Object.keys(c).sort()).toEqual(
			[
				'date',
				'displayName',
				'distances',
				'locale',
				'raceName',
				'spots',
				'targetS',
				'timezone'
			].sort()
		);
		expect(Object.keys(c.distances).sort()).toEqual(['bikeM', 'runM', 'swimM']);
		const spotKeys = ['clockTime', 'label', 'labelKey', 'note', 'noteKey'];
		for (const s of c.spots) {
			expect(Object.keys(s).filter((k) => !spotKeys.includes(k))).toEqual([]);
			expect(Object.keys(s)).toEqual(expect.arrayContaining(['clockTime', 'label', 'note']));
		}
		expect(c.locale).toBe('en');
		expect(c).toMatchObject({
			displayName: 'Zoë',
			raceName: 'R',
			date: '2099-06-14',
			targetS: 18000,
			distances: { swimM: 1900, bikeM: 90000, runM: 21097 }
		});
		expect(c.spots).toHaveLength(2);
		const json = JSON.stringify(c);
		for (const bad of [
			'74',
			'280',
			'zoe@example.com',
			'u1',
			'r1',
			'205',
			'weight',
			'ftp',
			'userId'
		]) {
			expect(json).not.toContain(bad);
		}
	});
	it('backfills and persists the timezone from the course start', async () => {
		const { db, slug } = await publicWorld();
		// Rapperswil-Jona start; the seed course sits at 0,0.
		await db.update(t.course).set({ startLat: 47.2266, startLon: 8.8184 });
		expect((await loadPublicCheer(db, noFiles, slug)).timezone).toBe('Europe/Zurich');
		const row = await db.select().from(t.race).where(eq(t.race.id, 'r1')).get();
		expect(row?.timezone).toBe('Europe/Zurich');
	});
	it('keeps legacy 4-character slugs working', async () => {
		const { db } = await publicWorld();
		await db.update(t.cheerLink).set({ slug: 'zoe-ab12' }).where(eq(t.cheerLink.raceId, 'r1'));
		expect((await loadPublicCheer(db, noFiles, 'zoe-ab12')).displayName).toBe('Zoë');
	});
	it('omits the target when the athlete set none', async () => {
		const { db, slug } = await publicWorld();
		await db.update(t.race).set({ goalType: 'finish_strong', goalTimeS: null });
		expect((await loadPublicCheer(db, noFiles, slug)).targetS).toBeNull();
	});
	it('404s for unknown slug, disabled link and refunded owner', async () => {
		const { db, slug } = await publicWorld();
		expect(await status(loadPublicCheer(db, noFiles, 'nobody-0000'))).toBe(404);
		await setCheerLink(db, user, 'r1', false);
		expect(await status(loadPublicCheer(db, noFiles, slug))).toBe(404);
		await setCheerLink(db, user, 'r1', true);
		expect(await status(loadPublicCheer(db, noFiles, slug))).toBe(200);
		await db.update(t.entitlement).set({ status: 'refunded' });
		expect(await status(loadPublicCheer(db, noFiles, slug))).toBe(404);
	});
});

describe('deletion', () => {
	it('removes cheer links with their race', async () => {
		const { db } = await publicWorld();
		await db.delete(t.race).where(eq(t.race.id, 'r1'));
		expect(await db.select().from(t.cheerLink)).toHaveLength(0);
	});
	it('removes cheer links when the account is deleted', async () => {
		const { db } = await publicWorld();
		await db.delete(t.user).where(eq(t.user.id, 'u1'));
		expect(await db.select().from(t.cheerLink)).toHaveLength(0);
	});
});
