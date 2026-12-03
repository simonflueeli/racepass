<script lang="ts">
	import {
		conditionsLine,
		formatSigned,
		formatSignedDuration,
		formatTemp,
		type WeatherView
	} from '#lib/weather.ts';

	let { view, class: klass = '' }: { view: WeatherView; class?: string } = $props();

	const w = $derived(view.weather);
	const line = $derived(conditionsLine(w));
	const rain = $derived(
		w.precipProbability !== null
			? `${Math.round(w.precipProbability)}% rain`
			: w.precipMm !== null && w.precipMm >= 0.1
				? `${w.precipMm} mm rain`
				: 'dry'
	);
	const changes = $derived.by(() => {
		const d = view.delta;
		if (!d) return [];
		const out = [`Finish ${formatSignedDuration(d.finishS)}`];
		if (view.paid && d.fluidMlPerH !== null)
			out.push(`fluid ${formatSigned(d.fluidMlPerH, 'ml/h')}`);
		if (view.paid && d.carbsGPerH !== null) out.push(`carbs ${formatSigned(d.carbsGPerH, 'g/h')}`);
		return out;
	});
</script>

<section
	class="rounded-[20px] border border-line bg-card p-4 {klass}"
	aria-label="Race-week weather"
	data-testid="weather-card"
>
	<div class="flex items-baseline justify-between gap-3">
		<h2 class="text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Race-week weather</h2>
		<span class="text-[11px] text-muted">Forecast: MET Norway</span>
	</div>

	{#if view.applied && view.paid}
		<p class="mt-1.5 text-[15px] font-bold" data-testid="weather-line">
			Updated for forecast: {line}
		</p>
	{:else if view.applied}
		<p class="mt-1.5 text-[15px] font-bold" data-testid="weather-line">Forecast: {line}</p>
	{:else}
		<p class="mt-1.5 text-[15px] font-bold" data-testid="weather-line">Early outlook: {line}</p>
		<p class="mt-0.5 text-xs text-muted">Your plan updates for the forecast from 7 days out.</p>
	{/if}

	<p class="mt-1 text-xs text-muted">
		Swim {formatTemp(w.swim.tempC)} · bike {formatTemp(w.bike.tempC)} · run {formatTemp(
			w.run.tempC
		)}
		· {rain}
	</p>

	{#if changes.length}
		<p class="mt-2.5 text-sm" data-testid="weather-delta">
			<span class="num text-base font-extrabold">{changes.join(' · ')}</span>
			<span class="block text-xs text-muted">compared with still air at 20 °C</span>
		</p>
		{#if !view.paid}
			<p class="mt-1.5 text-xs text-muted">
				Your predicted finish includes the forecast. With a Race Pass, bike power, run pacing and
				fuel adapt to it too.
			</p>
		{/if}
	{/if}
</section>
