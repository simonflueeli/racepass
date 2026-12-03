#!/usr/bin/env node
/**
 * Message catalogue check (part of `npm run check` and the unit tests):
 * - every key exists in every locale, no locale has extra keys, no message is empty;
 * - every key is used in the code (`m.key(`, or `i18n.key(` where `m` is taken, in src/, outside
 *   the generated src/lib/paraglide);
 * - every `m.key(` used in the code exists (svelte-check catches this too);
 * - the same {placeholders} in every locale.
 * Run: node scripts/check-messages.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** @param {string} dir @param {string[]} out @returns {string[]} */
function walk(dir, out = []) {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) {
			if (name === 'paraglide' || name === 'node_modules') continue;
			walk(p, out);
		} else if (/\.(ts|js|svelte)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p);
	}
	return out;
}

/**
 * Text of a message (plain string or variants), for placeholder comparison.
 * @param {unknown} v
 * @returns {string[]}
 */
function texts(v) {
	if (typeof v === 'string') return [v];
	if (Array.isArray(v))
		return v.flatMap((/** @type {{ match?: Record<string, unknown> }} */ x) =>
			Object.values(x?.match ?? {}).map(String)
		);
	return [];
}

/** @param {unknown} v */
const placeholders = (v) =>
	[...new Set(texts(v).flatMap((t) => [...t.matchAll(/\{(\w+)\}/g)].map((x) => x[1])))].sort();

/** @typedef {Record<string, unknown>} Catalogue */

/** @param {string} path @returns {unknown} */
function readJson(path) {
	/** @type {unknown} */
	const v = JSON.parse(readFileSync(path, 'utf8'));
	return v;
}

export function checkMessages(root = ROOT) {
	const settings = /** @type {{ baseLocale: string; locales: string[] }} */ (
		readJson(join(root, 'project.inlang/settings.json'))
	);
	/** @type {Record<string, Catalogue>} */
	const catalogues = Object.fromEntries(
		settings.locales.map((l) => {
			const json = /** @type {Catalogue} */ (readJson(join(root, 'messages', `${l}.json`)));
			delete json.$schema;
			return [l, json];
		})
	);
	const base = catalogues[settings.baseLocale];
	const keys = Object.keys(base);
	const errors = [];

	for (const [locale, cat] of Object.entries(catalogues)) {
		for (const k of keys) {
			if (!(k in cat)) errors.push(`${locale}: missing key ${k}`);
			else if (texts(cat[k]).some((t) => !t.trim())) errors.push(`${locale}: empty message ${k}`);
			else if (placeholders(cat[k]).join() !== placeholders(base[k]).join())
				errors.push(`${locale}: placeholders of ${k} differ from ${settings.baseLocale}`);
		}
		for (const k of Object.keys(cat)) {
			if (!(k in base)) errors.push(`${locale}: extra key ${k} (not in ${settings.baseLocale})`);
		}
	}

	const used = new Map();
	for (const file of walk(join(root, 'src'))) {
		const src = readFileSync(file, 'utf8');
		for (const x of src.matchAll(/\b(?:m|i18n)\.(\w+)\s*\(/g)) {
			if (!used.has(x[1])) used.set(x[1], relative(root, file));
		}
	}
	for (const k of keys) if (!used.has(k)) errors.push(`unused key ${k}`);
	for (const [k, file] of used) if (!(k in base)) errors.push(`unknown key ${k} (${file})`);

	return { keys: keys.length, locales: Object.keys(catalogues), errors };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const { keys, locales, errors } = checkMessages();
	if (errors.length) {
		for (const e of errors) console.error(e);
		console.error(`\n${errors.length} message problem(s).`);
		process.exit(1);
	}
	console.log(`messages: ${keys} keys × ${locales.join(', ')}, all present and used.`);
}
