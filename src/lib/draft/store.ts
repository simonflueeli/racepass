/** Anonymous draft + athlete profile, kept in IndexedDB until the user signs in. */
import { del, get, set, update } from 'idb-keyval';
import { emptyDraft, type AthleteProfile, type Draft } from './types';

const DRAFT_KEY = 'racepass:draft';
const PROFILE_KEY = 'racepass:profile';

export async function loadDraft(): Promise<Draft | null> {
	try {
		const d = await get<Draft>(DRAFT_KEY);
		return d && d.v === 1 ? d : null;
	} catch {
		return null;
	}
}

/** Merge `patch` into the stored draft (creating one if needed) in a single transaction. */
export async function patchDraft(patch: Partial<Omit<Draft, 'v' | 'updatedAt'>>): Promise<void> {
	try {
		await update<Draft>(DRAFT_KEY, (old) => ({
			...(old && old.v === 1 ? old : emptyDraft()),
			...patch,
			updatedAt: Date.now()
		}));
	} catch {
		// Storage can be unavailable (private mode); the flow then just does not persist.
	}
}

export async function clearDraft(): Promise<void> {
	try {
		await del(DRAFT_KEY);
	} catch {
		// ignore
	}
}

export async function loadProfile(): Promise<AthleteProfile | null> {
	try {
		return (await get<AthleteProfile>(PROFILE_KEY)) ?? null;
	} catch {
		return null;
	}
}

export async function saveProfile(profile: AthleteProfile): Promise<void> {
	try {
		await set(PROFILE_KEY, profile);
	} catch {
		// ignore
	}
}
