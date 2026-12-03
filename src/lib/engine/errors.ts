/** Problems with an uploaded file that the user should read (engine 1.3.1: with a stable key). */
export type EngineErrorKey =
	| 'gpxEmpty'
	| 'gpxTooLarge'
	| 'gpxUnclosedComment'
	| 'gpxNotGpx'
	| 'gpxNoPoints'
	| 'gpxTooFewPoints'
	| 'trackTooShort';

/** An Error with an English message plus a key the UI translates (`#lib/i18n/engine-text.ts`). */
export class EngineError extends Error {
	readonly key: EngineErrorKey;
	constructor(message: string, key: EngineErrorKey) {
		super(message);
		this.name = 'EngineError';
		this.key = key;
	}
}
