import type { HandleClientError } from '@sveltejs/kit/hooks';
import { handleCaught } from '#lib/error-log.ts';

/** Unexpected client errors: same structured log line as the server (browser console) and an id. */
export const handleError: HandleClientError = ({ kind, error, event }) =>
	handleCaught('client', event.route.id, { kind, error });
