import type { RacePlan } from '#lib/engine-client.ts';
import type { PlanShape } from './fit-summary.ts';

/** Planned geometry for the .FIT summary: bike sections and run blocks by distance. */
export function planShapeOf(plan: Pick<RacePlan, 'bike' | 'run'>, runM: number): PlanShape {
	return {
		bikeSections: plan.bike.sections.map((s) => ({
			sectionIndex: s.sectionIndex,
			startM: s.startM,
			endM: s.endM
		})),
		runBlocks: plan.run.blocks.map((b) => ({ startM: b.startM, endM: b.endM })),
		runM
	};
}
