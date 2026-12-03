/** Weather email content (M6). Free users get the finish change only, never paid targets. */
import type { EmailMessage } from '../email.ts';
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
}

const esc = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function weatherEmailContent(i: WeatherEmailInput): EmailMessage {
	const w = i.weather;
	const cond = conditionsLine(w);
	const subject =
		i.kind === 'forecast'
			? `Race-week forecast for ${i.raceName}: ${cond}`
			: `Your ${i.raceName} plan changed with the forecast`;
	const temps = `Swim ${formatTemp(w.swim.tempC)} · bike ${formatTemp(w.bike.tempC)} · run ${formatTemp(w.run.tempC)}`;
	const rain =
		w.precipProbability !== null
			? `Rain: ${Math.round(w.precipProbability)}% chance`
			: w.precipMm !== null
				? `Rain: ${w.precipMm} mm during the race`
				: null;
	const vs = i.kind === 'forecast' ? 'than in still air at 20 °C' : 'since our last email';
	const changes = [`Finish: ${formatSignedDuration(i.delta.finishS)} ${vs}`];
	if (i.paid && i.delta.fluidMlPerH !== null) {
		changes.push(`Fluid: ${formatSigned(i.delta.fluidMlPerH, 'ml/h')}`);
	}
	if (i.paid && i.delta.carbsGPerH !== null && i.delta.carbsGPerH !== 0) {
		changes.push(`Carbs: ${formatSigned(i.delta.carbsGPerH, 'g/h')}`);
	}
	const intro = i.paid
		? `We updated your race plan for the forecast: ${cond}.`
		: `The forecast for your race: ${cond}. Your predicted finish includes it.`;
	const upsell = i.paid
		? null
		: 'With a Race Pass, bike power, run pacing and fuel adapt to the forecast too.';
	const lines = [
		'Hi,',
		'',
		intro,
		'',
		temps,
		...(rain ? [rain] : []),
		'',
		...changes,
		'',
		...(upsell ? [upsell, ''] : []),
		`Open your plan: ${i.raceUrl}`,
		'',
		'Forecast: MET Norway (CC BY 4.0). Forecasts change; check again on race morning.',
		`Stop weather emails: ${i.unsubscribeUrl}`,
		'',
		'Pacecard'
	];
	const p = (s: string, style = '') => `<p${style ? ` style="${style}"` : ''}>${esc(s)}</p>`;
	const html = [
		p('Hi,'),
		p(intro),
		p([temps, ...(rain ? [rain] : [])].join(' · ')),
		`<p><strong>${changes.map(esc).join('<br>')}</strong></p>`,
		...(upsell ? [p(upsell)] : []),
		`<p><a href="${esc(i.raceUrl)}" style="display:inline-block;background:#FF5A1F;color:#0E1116;font-weight:700;padding:14px 22px;border-radius:12px;text-decoration:none">Open your plan</a></p>`,
		p(
			'Forecast: MET Norway (CC BY 4.0). Forecasts change; check again on race morning.',
			'color:#5C6170'
		),
		`<p style="color:#5C6170"><a href="${esc(i.unsubscribeUrl)}" style="color:#5C6170">Stop weather emails</a></p>`
	].join('');
	return {
		to: i.to,
		subject,
		text: lines.join('\n'),
		html,
		headers: { 'List-Unsubscribe': `<${i.unsubscribeUrl}>` }
	};
}
