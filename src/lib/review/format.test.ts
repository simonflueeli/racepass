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
});
