<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import {
		conditionsLine,
		formatSigned,
		formatSignedDuration,
		formatTemp,
		type WeatherView
	} from '#lib/weather.ts';
	import { formatPlain } from '#lib/format.ts';

	let { view, class: klass = '' }: { view: WeatherView; class?: string } = $props();

	const w = $derived(view.weather);
	const line = $derived(conditionsLine(w));
	const rain = $derived(
		w.precipProbability !== null
			? m.weather_rain_pct({ pct: Math.round(w.precipProbability) })
			: w.precipMm !== null && w.precipMm >= 0.1
				? m.weather_rain_mm({ mm: formatPlain(w.precipMm, 1) })
				: m.weather_dry()
	);
	const changes = $derived.by(() => {
		const d = view.delta;
		if (!d) return [];
		const out = [m.weather_delta_finish({ d: formatSignedDuration(d.finishS) })];
		if (view.paid && d.fluidMlPerH !== null)
			out.push(m.weather_delta_fluid({ d: formatSigned(d.fluidMlPerH, 'ml/h') }));
		if (view.paid && d.carbsGPerH !== null)
			out.push(m.weather_delta_carbs({ d: formatSigned(d.carbsGPerH, 'g/h') }));
		return out;
	});
</script>

<section
	class="rounded-[20px] border border-line bg-card p-4 {klass}"
	aria-label={m.weather_title()}
	data-testid="weather-card"
>
	<div class="flex items-baseline justify-between gap-3">
		<h2 class="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">
			{m.weather_title()}
		</h2>
		<span class="text-[11px] text-muted">{m.weather_source()}</span>
	</div>

	{#if view.applied && view.paid}
		<p class="mt-1.5 text-[15px] font-bold" data-testid="weather-line">
			{m.weather_updated({ line })}
		</p>
	{:else if view.applied}
		<p class="mt-1.5 text-[15px] font-bold" data-testid="weather-line">
			{m.weather_forecast({ line })}
		</p>
	{:else}
		<p class="mt-1.5 text-[15px] font-bold" data-testid="weather-line">
			{m.weather_outlook({ line })}
		</p>
		<p class="mt-0.5 text-xs text-muted">{m.weather_from_7_days()}</p>
	{/if}

	<p class="mt-1 text-xs text-muted">
		{m.weather_legs({
			swim: formatTemp(w.swim.tempC),
			bike: formatTemp(w.bike.tempC),
			run: formatTemp(w.run.tempC)
		})}
		· {rain}
	</p>

	{#if changes.length}
		<p class="mt-2.5 text-sm" data-testid="weather-delta">
			<span class="num text-base font-extrabold">{changes.join(' · ')}</span>
			<span class="block text-xs text-muted">{m.weather_compared()}</span>
		</p>
		{#if !view.paid}
			<p class="mt-1.5 text-xs text-muted">
				{m.weather_free_note()}
			</p>
		{/if}
	{/if}
</section>
