/**
 * Stripe client for Workers: fetch-based HTTP client and Web Crypto signature checks (no Node
 * APIs). Payments are configured when STRIPE_SECRET_KEY is set; business logic is in payments.ts.
 */
import Stripe from 'stripe';

export type StripeEnv = Pick<
	Env,
	| 'STRIPE_SECRET_KEY'
	| 'STRIPE_WEBHOOK_SECRET'
	| 'STRIPE_PRICE_RACE_PASS'
	| 'STRIPE_PRICE_SEASON_PASS'
	| 'STRIPE_PRICE_RACE_PASS_CHF'
	| 'STRIPE_PRICE_SEASON_PASS_CHF'
	| 'ENABLE_DEV_OUTBOX'
	| 'BETTER_AUTH_URL'
>;

/** The subset of the Stripe API the app uses (lets unit tests pass a fake). */
export interface StripeApi {
	checkout: {
		sessions: {
			create(
				params: Stripe.Checkout.SessionCreateParams
			): Promise<{ id: string; url: string | null }>;
			retrieve(id: string): Promise<Stripe.Checkout.Session>;
			list(params: Stripe.Checkout.SessionListParams): Promise<{ data: { id: string }[] }>;
		};
	};
}

export const cryptoProvider = Stripe.createSubtleCryptoProvider();

export function isStripeConfigured(env: Partial<StripeEnv> | undefined): boolean {
	return Boolean(env?.STRIPE_SECRET_KEY);
}

/** A Stripe client, or null when STRIPE_SECRET_KEY is not set. */
export function createStripe(env: Partial<StripeEnv> | undefined): Stripe | null {
	if (!env?.STRIPE_SECRET_KEY) return null;
	return new Stripe(env.STRIPE_SECRET_KEY, {
		httpClient: Stripe.createFetchHttpClient(),
		maxNetworkRetries: 2,
		appInfo: { name: 'Pacecard' }
	});
}

/** Verifies the Stripe-Signature header over the raw body. Throws when it does not match. */
export function verifyWebhookEvent(
	payload: string,
	signature: string,
	secret: string
): Promise<Stripe.Event> {
	return Stripe.webhooks.constructEventAsync(payload, signature, secret, undefined, cryptoProvider);
}

export type { Stripe };
