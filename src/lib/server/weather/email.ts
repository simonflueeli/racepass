/**
 * Weather email content (M6). Free users get the finish change only, never paid targets.
 * Written in the recipient's language (`locale`, from `user.locale`).
 */
import type { EmailMessage } from '../email.ts';
import { m, withLocale, type Locale } from '#lib/i18n/index.ts';
import { formatPlain } from '#lib/format.ts';
import {
	conditionsLine,
	formatSigned,
	formatSignedDuration,
	formatTemp,
	type PlanDelta,
	type RaceWeather
} from '#lib/weather.ts';

export interface WeatherEmailInput {
	to: string;
	kind: 'forecast' | 'change';
	raceName: string;
	weather: RaceWeather;
	/** Against the plan without forecast ('forecast') or the last emailed plan ('change'). */
	delta: PlanDelta;
	paid: boolean;
	raceUrl: string;
	unsubscribeUrl: string;
	/** Recipient's language; English when omitted. */
	locale?: Locale;
}

const esc = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function weatherEmailContent(i: WeatherEmailInput): EmailMessage {
	return withLocale(i.locale ?? 'en', () => content(i));
}

function content(i: WeatherEmailInput): EmailMessage {
	const w = i.weather;
	const cond = conditionsLine(w);
	const subject =
		i.kind === 'forecast'
			? m.wmail_subject_forecast({ race: i.raceName, cond })
			: m.wmail_subject_change({ race: i.raceName });
	const temps = m.weather_legs({
		swim: formatTemp(w.swim.tempC),
		bike: formatTemp(w.bike.tempC),
		run: formatTemp(w.run.tempC)
	});
	const rain =
		w.precipProbability !== null
			? m.wmail_rain_pct({ pct: Math.round(w.precipProbability) })
			: w.precipMm !== null
				? m.wmail_rain_mm({ mm: formatPlain(w.precipMm, 1) })
				: null;
	const d = formatSignedDuration(i.delta.finishS);
	const changes = [
		i.kind === 'forecast' ? m.wmail_finish_vs_still({ d }) : m.wmail_finish_vs_last({ d })
	];
	if (i.paid && i.delta.fluidMlPerH !== null) {
		changes.push(m.wmail_fluid({ d: formatSigned(i.delta.fluidMlPerH, 'ml/h') }));
	}
	if (i.paid && i.delta.carbsGPerH !== null && i.delta.carbsGPerH !== 0) {
		changes.push(m.wmail_carbs({ d: formatSigned(i.delta.carbsGPerH, 'g/h') }));
	}
	const intro = i.paid ? m.wmail_intro_paid({ cond }) : m.wmail_intro_free({ cond });
	const upsell = i.paid ? null : m.wmail_upsell();
	const lines = [
		m.email_hi(),
		'',
		intro,
		'',
		temps,
		...(rain ? [rain] : []),
		'',
		...changes,
		'',
		...(upsell ? [upsell, ''] : []),
		`${m.wmail_open_plan()}: ${i.raceUrl}`,
		'',
		m.wmail_source(),
		`${m.wmail_stop()}: ${i.unsubscribeUrl}`,
		'',
		'Pacecard'
	];
	const p = (s: string, style = '') => `<p${style ? ` style="${style}"` : ''}>${esc(s)}</p>`;
	const html = [
		p(m.email_hi()),
		p(intro),
		p([temps, ...(rain ? [rain] : [])].join(' · ')),
		`<p><strong>${changes.map(esc).join('<br>')}</strong></p>`,
		...(upsell ? [p(upsell)] : []),
		`<p><a href="${esc(i.raceUrl)}" style="display:inline-block;background:#FF5A1F;color:#0E1116;font-weight:700;padding:14px 22px;border-radius:12px;text-decoration:none">${esc(m.wmail_open_plan())}</a></p>`,
		p(m.wmail_source(), 'color:#5C6170'),
		`<p style="color:#5C6170"><a href="${esc(i.unsubscribeUrl)}" style="color:#5C6170">${esc(m.wmail_stop())}</a></p>`
	].join('');
	return {
		to: i.to,
		subject,
		text: lines.join('\n'),
		html,
		headers: { 'List-Unsubscribe': `<${i.unsubscribeUrl}>` }
	};
}
