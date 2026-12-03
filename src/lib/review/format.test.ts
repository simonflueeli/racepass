import { describe, expect, it } from 'vitest';
import { formatDelta, formatLeg, nextPlanLine, suggestionText } from './format.ts';

describe('review formatting', () => {
	it('leg times and signed deltas', () => {
		expect(formatLeg(2052)).toBe('34:12');
		expect(formatLeg(9005)).toBe('2:30:05');
		expect(formatLeg(null)).toBe('–');
		expect(formatDelta(41)).toBe('+0:41');
		expect(formatDelta(-125)).toBe('−2:05');
		expect(formatDelta(0.3)).toBe('0:00');
	});

	it('suggestions', () => {
		expect(
			suggestionText({
				key: 'swim',
				field: 'swimPaceSPer100m',
				from: 110,
				to: 106,
				implied: 101,
				reason: ''
			})
		).toEqual({ label: 'Swim pace', from: '1:50', to: '1:46 /100 m' });
		const bike = {
			key: 'bike' as const,
			field: 'cdaFactor' as const,
			from: 1,
			to: 1.05,
			implied: 1.1,
			reason: ''
		};
		expect(suggestionText(bike).to).toBe('×1.05 (+5% vs. default)');
		expect(nextPlanLine([bike])).toBe("Next time we'll start from bike aero drag ×1.05.");
		expect(nextPlanLine([])).toMatch(/no change needed/);
	});

	it('fuel, run hold back and FTP estimate suggestions', () => {
		const base = { implied: 0, reason: '' };
		const carbs = {
			...base,
			key: 'carbs' as const,
			field: 'carbsFactor' as const,
			from: 1,
			to: 0.9
		};
		expect(suggestionText(carbs)).toEqual({
			label: 'Carbs per hour',
			from: 'default',
			to: '−10% (vs. default)'
		});
		const back = { ...carbs, from: 0.9, to: 1 };
		expect(suggestionText(back).to).toBe('default');
		const fluid = {
			...base,
			key: 'fluid' as const,
			field: 'fluidFactor' as const,
			from: 1,
			to: 1.1
		};
		expect(suggestionText(fluid).to).toBe('+10% (vs. default)');
		const run = {
			...base,
			key: 'runSplit' as const,
			field: 'runHoldBack' as const,
			from: 0,
			to: 0.01
		};
		expect(suggestionText(run)).toEqual({
			label: 'Run hold back',
			from: 'default',
			to: '+1.0% (easier, longer first block)'
		});
		const ftp = { ...base, key: 'ftp' as const, field: 'ftpW' as const, from: null, to: 255 };
		expect(suggestionText(ftp)).toEqual({ label: 'FTP (estimate)', from: 'none', to: '255 W' });
		expect(nextPlanLine([carbs, run, ftp])).toBe(
			"Next time we'll start from carbs per hour −10%, run hold back +1.0%, FTP (estimate) 255 W."
		);
	});
});
