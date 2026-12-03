import { error } from '@sveltejs/kit';

/** Reads at most `maxBytes` of the request body (413 above), as bytes. */
export async function readBodyBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
	const declared = Number(request.headers.get('content-length') ?? NaN);
	if (Number.isFinite(declared) && declared > maxBytes) error(413, 'Request is too large');
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > maxBytes) {
			await reader.cancel().catch(() => {});
			error(413, 'Request is too large');
		}
		chunks.push(value);
	}
	const out = new Uint8Array(size);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.byteLength;
	}
	return out;
}

/** JSON body of at most `maxBytes` (413 above, 400 when not JSON). */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
	const bytes = await readBodyBytes(request, maxBytes);
	try {
		return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
	} catch {
		error(400, 'Invalid JSON');
	}
}
