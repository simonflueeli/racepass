/** German formatting and copy at the UI edge (English is covered by the modules' own tests). */
import { describe, expect, it } from 'vitest';
import { withLocale } from './index.ts';
import {
	distanceTypeLabel,
	formatDate,
	formatDecimal,
	formatDuration,
	formatInt,
	formatKm,
	formatPlain
} from '#lib/format.ts';
import { formatMinor, formatPrice } from '#lib/currency.ts';
import { describeDistances, describeTarget, formatLongDate } from '#lib/cheer-format.ts';
import { magicLinkContent } from '#lib/server/email.ts';
import { weatherEmailContent } from '#lib/server/weather/email.ts';
import { nudgeEmailContent } from '#lib/server/review-nudge.ts';
import { checkMessages } from '../../../scripts/check-messages.mjs';

const de = <T>(fn: () => T) => withLocale('de', fn);

describe('numbers and dates in German', () => {
	it('uses comma decimals and dot grouping', () => {
		expect(de(() => formatDecimal(0.8, 2))).toBe('0,80');
		expect(de(() => formatKm(90200))).toBe('90,2');
		expect(de(() => formatInt(1082))).toBe('1.082');
		expect(de(() => formatPlain(21.1))).toBe('21,1');
		expect(de(() => formatPlain(1900))).toBe('1900');
		// English is unchanged.
		expect(formatKm(90200)).toBe('90.2');
		expect(formatInt(1082)).toBe('1,082');
	});
	it('keeps clock times the same in every locale', () => {
		expect(de(() => formatDuration(17760))).toBe('4:56:00');
	});
	it('formats dates the German way', () => {
		expect(de(() => formatDate('2099-06-14'))).toBe('14. Juni 2099');
		expect(de(() => formatDate('2099-03-01', false))).toBe('1. März');
		expect(formatDate('2099-06-14')).toBe('14 Jun 2099');
		expect(formatDate('2099-06-14', true, 'de')).toBe('14. Juni 2099');
		expect(de(() => formatLongDate('2027-06-14'))).toBe('Montag, 14. Juni');
		expect(formatLongDate('2027-06-14')).toBe('Monday 14 June');
	});
	it('formats prices and distance names', () => {
		expect(de(() => formatPrice('eur', 'race_pass'))).toBe('19 €');
		expect(de(() => formatPrice('chf', 'season_pass'))).toBe('CHF 49');
		expect(de(() => formatMinor(1900, 'chf'))).toBe('CHF 19,00');
		expect(formatPrice('eur', 'race_pass')).toBe('€19');
		expect(de(() => distanceTypeLabel('full'))).toBe('Langdistanz');
		expect(de(() => distanceTypeLabel('custom'))).toBe('eigene Distanz');
		expect(distanceTypeLabel('custom')).toBe('custom distance');
		expect(distanceTypeLabel('70.3')).toBe('70.3');
	});
	it('describes the race for the cheer page', () => {
		const d = { swimM: 1900, bikeM: 90000, runM: 21100 };
		expect(de(() => describeDistances(d))).toContain('1,9 km');
		expect(de(() => describeDistances(d))).toContain('21,1 km');
		expect(describeDistances(d)).toContain('1.9 km');
		expect(de(() => describeTarget(5 * 3600 + 3 * 60))).toContain('5:03');
	});
});

describe('emails in the recipient locale', () => {
	it('sends the magic link in German', () => {
		const mail = magicLinkContent('https://x/verify?token=a&b=1', 'de');
		expect(mail.subject).toBe('Dein Pacecard-Anmeldelink');
		expect(mail.text).toContain('Hallo,');
		expect(mail.text).toContain('https://x/verify?token=a&b=1');
		expect(mail.html).toContain('Bei Pacecard anmelden');
		expect(mail.html).toContain('href="https://x/verify?token=a&amp;b=1"');
		expect(magicLinkContent('https://x', 'en').subject).not.toBe(mail.subject);
	});
	it('sends the post-race nudge in German, escaped', () => {
		const mail = nudgeEmailContent({
			to: 'a@example.com',
			raceName: 'Ironman <Thun>',
			reviewUrl: 'https://x/r',
			unsubscribeUrl: 'https://x/u',
			locale: 'de'
		});
		expect(mail.subject).toBe('Wie lief Ironman <Thun>?');
		expect(mail.html).toContain('Renndatei hochladen');
		expect(mail.html).toContain('Ironman &lt;Thun&gt;');
	});
	it('sends the weather email in German', () => {
		const start = Date.UTC(2099, 5, 14, 6);
		const mail = weatherEmailContent({
			to: 'a@example.com',
			kind: 'forecast',
			raceName: 'Thun',
			weather: {
				startMs: start,
				finishMs: start + 5 * 3600_000,
				swim: { tempC: 18.5 },
				bike: { tempC: 24.5, windMS: 6, windFromDeg: 200 },
				run: { tempC: 28.5 },
				maxTempC: 29.5,
				precipMm: 1.5,
				precipProbability: 40,
				symbol: null,
				forecastUpdatedAt: null
			},
			delta: { finishS: 240, fluidMlPerH: 100, carbsGPerH: null },
			paid: true,
			raceUrl: 'https://x/races/1',
			unsubscribeUrl: 'https://x/u',
			locale: 'de'
		});
		expect(mail.subject).toMatch(/^Wetterprognose für Thun: /);
		expect(mail.text).toContain('22 km/h aus S');
		expect(mail.text).toContain('Flüssigkeit: +100 ml/h');
		expect(mail.text).toContain('Ziel: +4:00');
	});
});

describe('message catalogues', () => {
	it('have every key in every locale, the same placeholders, and no unused keys', () => {
		const r = checkMessages();
		expect(r.errors).toEqual([]);
		expect(r.locales).toEqual(['en', 'de']);
		expect(r.keys).toBeGreaterThan(800);
	});
});
