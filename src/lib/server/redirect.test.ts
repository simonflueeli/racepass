import { describe, expect, it } from 'vitest';
import { safeNext } from './redirect';

describe('safeNext', () => {
	it('keeps same-origin paths with query and hash', () => {
		expect(safeNext('/races')).toBe('/races');
		expect(safeNext('/plan/new/prediction?save=1')).toBe('/plan/new/prediction?save=1');
		expect(safeNext('/a?b=c#d')).toBe('/a?b=c#d');
	});

	it.each([
		'//evil.com',
		'///evil.com',
		'https://evil.com',
		'http://evil.com/races',
		'/\\evil.com',
		'\\\\evil.com',
		'/%5Cevil.com/../..//',
		'javascript:alert(1)',
		'races',
		'/\t/evil.com',
		'/\n/evil.com'
	])('rejects %j', (bad) => {
		const out = safeNext(bad);
		// Never an absolute/protocol-relative target; the percent-encoded one stays a harmless path.
		expect(out === '/races' || out.startsWith('/%5C')).toBe(true);
	});

	it('falls back when missing', () => {
		expect(safeNext(null)).toBe('/races');
		expect(safeNext('', '/x')).toBe('/x');
	});
});
