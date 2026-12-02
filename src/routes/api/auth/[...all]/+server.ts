import type { RequestHandler } from './$types';
import { getAuth } from '#lib/server/auth.ts';

const handler: RequestHandler = (event) => getAuth(event).handler(event.request);

export const GET = handler;
export const POST = handler;
