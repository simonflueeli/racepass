import { describe, expect, it, vi } from 'vitest';
import { errorRecord, handleCaught, logError, newErrorId, scrub } from './error-log.ts';

describe('handleCaught', () => {
	it('logs unknown and 5xx errors, not 404s, and always returns an id', () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const id = handleCaught('server', '/x', { kind: 'unknown', error: new Error('x') }).errorId;
		expect(id).toMatch(/^[0-9a-f]{10}$/);
		expect(spy).toHaveBeenCalledTimes(1);
		const r = handleCaught('server', null, { kind: 'framework', error: { status: 404 } });
		expect(r.errorId).toMatch(/^[0-9a-f]{10}$/);
		expect(spy).toHaveBeenCalledTimes(1);
		handleCaught('server', null, { kind: 'app', error: { status: 502, message: 'bad' } });
		expect(spy).toHaveBeenCalledTimes(2);
		spy.mockRestore();
	});
});

describe('error log', () => {
	it('makes distinct 10-char hex ids', () => {
		const a = newErrorId();
		expect(a).toMatch(/^[0-9a-f]{10}$/);
		expect(newErrorId()).not.toBe(a);
	});

	it('scrubs emails, query strings and tokens', () => {
		const s = scrub(
			'failed for jane.doe+x@example.com at /login/check-email?email=a@b.co&token=abc cs_live_a1B2c3D4e5 ' +
				'0123456789abcdef0123456789abcdef0123'
		);
		expect(s).not.toContain('example.com');
		expect(s).not.toContain('token=abc');
		expect(s).not.toContain('cs_live');
		expect(s).not.toContain('0123456789abcdef');
	});

	it('builds a record without user data', () => {
		const err = new Error('boom for me@example.com');
		const r = errorRecord({
			scope: 'server',
			errorId: 'abc',
			routeId: '/races/[id]',
			status: 500,
			error: err
		});
		expect(r).toMatchObject({ errorId: 'abc', routeId: '/races/[id]', status: 500, name: 'Error' });
		expect(JSON.stringify(r)).not.toContain('me@example.com');
	});

	it('logs one JSON line and returns the id', () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const id = logError({ scope: 'client', routeId: null, status: 500, error: 'x' });
		expect(spy).toHaveBeenCalledOnce();
		expect((JSON.parse(String(spy.mock.calls[0][0])) as { errorId: string }).errorId).toBe(id);
		spy.mockRestore();
	});
});
