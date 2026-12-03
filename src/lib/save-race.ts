/** Uploads the anonymous draft to the signed-in user's account (POST /api/races). */
import type { Draft } from '#lib/draft/types.ts';
import { m } from '#lib/i18n/index.ts';

export type SaveResult =
	{ ok: true; id: string } | { ok: false; unauthenticated: boolean; message: string };

export const SAVE_NEXT = '/plan/new/prediction?save=1';

export async function saveDraft(draft: Draft): Promise<SaveResult> {
	if (!draft.bikeGpx || !draft.athlete) {
		return { ok: false, unauthenticated: false, message: m.save_incomplete() };
	}
	try {
		const res = await fetch('/api/races', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				race: draft.race,
				bikeGpx: draft.bikeGpx,
				runGpx: draft.runGpx,
				bikeLoops: draft.bikeLoops ?? null,
				aidStations: draft.aidStations,
				athlete: { goal: draft.athlete.goal, inputs: draft.athlete.inputs }
			})
		});
		if (res.status === 401) return { ok: false, unauthenticated: true, message: m.save_sign_in() };
		if (!res.ok) {
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			return {
				ok: false,
				unauthenticated: false,
				message: body.message || m.save_error()
			};
		}
		return { ok: true, id: (await res.json<{ id: string }>()).id };
	} catch {
		return { ok: false, unauthenticated: false, message: m.pass_err_server() };
	}
}
