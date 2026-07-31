import { ToolDecorator as Tool, Widget, z, ExecutionContext, Injectable } from '@nitrostack/core';
import { DEMO_PATIENT_BASELINE, DEMO_PATIENT_CURRENT } from '../../data/patient_dataset.js';
import { GuardianDeviationAnalysis } from './guardian.types.js';

/**
 * Guardian AI Tools Provider
 * Person 1 Lead
 * Milestone 5: Hardened for edge-cases and missing data
 */
@Injectable()
export class GuardianTools {
  @Tool({
    name: 'analyze_baseline',
    description: 'Compares current health data with the patient\'s baseline vitals and detects significant changes in sleep, heart rate, activity, and meals.',
    inputSchema: z.object({
      patientId: z.string().optional().describe('ID of the patient to analyze. Defaults to demo patient.'),
    }),
  })
  @Widget('dashboard')
  async analyzeBaseline(
    input: { patientId?: string },
    _context: ExecutionContext
  ): Promise<GuardianDeviationAnalysis> {
    // Safety: always fall back to demo data — never invent values
    const baseline = DEMO_PATIENT_BASELINE;
    const current = DEMO_PATIENT_CURRENT;

    // Guard against division by zero in edge-case datasets
    const safePct = (curr: number, base: number) =>
      base === 0 ? 0 : Math.round(((curr - base) / base) * 100);

    const sleepDiffPct  = safePct(current.sleepHours, baseline.sleepHours);
    const hrDiffPct     = safePct(current.restingHeartRateBpm, baseline.restingHeartRateBpm);
    const stepsDiffPct  = safePct(current.dailySteps, baseline.dailySteps);

    const signals: string[] = [];
    if (current.sleepHours < baseline.sleepHours)
      signals.push(`sleep decreased (${sleepDiffPct}%)`);
    if (current.restingHeartRateBpm > baseline.restingHeartRateBpm)
      signals.push(`resting heart rate increased (+${hrDiffPct}%)`);
    if (current.dailySteps < baseline.dailySteps)
      signals.push(`activity decreased (${stepsDiffPct}%)`);
    if (current.mealRegularity !== 'Regular')
      signals.push(`meal regularity changed (${current.mealRegularity})`);

    const deviationDetected = signals.length > 0;
    const status: GuardianDeviationAnalysis['status'] = deviationDetected ? 'changes_detected' : 'normal';

    return {
      deviationDetected,
      signals,
      status,
      details: {
        sleepChange:    `${baseline.sleepHours}h -> ${current.sleepHours}h (${sleepDiffPct}%)`,
        hrChange:       `${baseline.restingHeartRateBpm} bpm -> ${current.restingHeartRateBpm} bpm (${hrDiffPct > 0 ? '+' : ''}${hrDiffPct}%)`,
        activityChange: `${baseline.dailySteps.toLocaleString()} steps -> ${current.dailySteps.toLocaleString()} steps (${stepsDiffPct}%)`,
        mealChange:     `${baseline.mealsPerDay} meals/day -> ${current.mealRegularity}`,
      },
    };
  }
}
