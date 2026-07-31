import { ToolDecorator as Tool, Widget, z, ExecutionContext, Injectable } from '@nitrostack/core';
import {
  DEMO_PATIENT,
  DEMO_PATIENT_BASELINE,
  DEMO_PATIENT_CURRENT,
  DEMO_PATIENT_LAB_HISTORY,
} from '../../data/patient_dataset.js';
import { DETERMINISTIC_RED_FLAGS } from '../triage/triage.types.js';
import { PipelineResult } from './pipeline.types.js';

/**
 * Pipeline Tools Provider - Person 4 Lead
 * Milestone 3: Intelligence Pipeline
 *
 * Connects all independent AI modules into one callable end-to-end workflow.
 * Safety Requirements:
 * - Never invent missing patient data
 * - Never claim detected patterns prove a disease
 * - Red-flag escalation uses deterministic rules only
 * - Always explain why an urgency category was selected
 */
@Injectable()
export class PipelineTools {
  @Tool({
    name: 'orchestrate_carebridge',
    description:
      'Runs the full CAREBRIDGE AI intelligence pipeline from a single user message. ' +
      'Chains: Guardian baseline analysis → patient context → health history intelligence → ' +
      'triage follow-up questions → deterministic red-flag check → urgency classification. ' +
      'Use this when a patient reports a health concern to trigger the complete care navigation workflow.',
    inputSchema: z.object({
      userMessage: z
        .string()
        .describe('The patient\'s health concern in their own words, e.g. "I\'ve been feeling tired lately."'),
      patientId: z.string().optional().describe('Patient ID. Defaults to demo patient.'),
      additionalSymptoms: z
        .array(z.string())
        .optional()
        .describe('Any additional specific symptoms to include in red-flag screening.'),
    }),
  })
  @Widget('carebridge-pipeline')
  async orchestrateCarebridge(
    input: { userMessage: string; patientId?: string; additionalSymptoms?: string[] },
    _context: ExecutionContext
  ): Promise<PipelineResult> {
    // ── STEP 1: Guardian AI ─ Baseline Deviation Analysis ────────────────
    const baseline = DEMO_PATIENT_BASELINE;
    const current = DEMO_PATIENT_CURRENT;

    const sleepDiffPct = Math.round(((current.sleepHours - baseline.sleepHours) / baseline.sleepHours) * 100);
    const hrDiffPct = Math.round(((current.restingHeartRateBpm - baseline.restingHeartRateBpm) / baseline.restingHeartRateBpm) * 100);
    const stepsDiffPct = Math.round(((current.dailySteps - baseline.dailySteps) / baseline.dailySteps) * 100);

    const guardianSignals: string[] = [];
    if (current.sleepHours < baseline.sleepHours) guardianSignals.push(`sleep decreased (${sleepDiffPct}%)`);
    if (current.restingHeartRateBpm > baseline.restingHeartRateBpm) guardianSignals.push(`resting heart rate increased (+${hrDiffPct}%)`);
    if (current.dailySteps < baseline.dailySteps) guardianSignals.push(`activity decreased (${stepsDiffPct}%)`);
    if (current.mealRegularity !== 'Regular') guardianSignals.push(`meal regularity changed (${current.mealRegularity})`);

    const guardianAnalysis = {
      deviationDetected: guardianSignals.length > 0,
      signals: guardianSignals,
      status: (guardianSignals.length > 0 ? 'changes_detected' : 'normal') as 'normal' | 'changes_detected' | 'significant_deviation',
      details: {
        sleepChange: `${baseline.sleepHours}h -> ${current.sleepHours}h (${sleepDiffPct}%)`,
        hrChange: `${baseline.restingHeartRateBpm} bpm -> ${current.restingHeartRateBpm} bpm (+${hrDiffPct}%)`,
        activityChange: `${baseline.dailySteps.toLocaleString()} steps -> ${current.dailySteps.toLocaleString()} steps (${stepsDiffPct}%)`,
        mealChange: `${baseline.mealsPerDay} meals/day -> ${current.mealRegularity}`,
      },
    };

    // ── STEP 2: Patient Context ───────────────────────────────────────────
    const patientSummary = {
      name: DEMO_PATIENT.name,
      age: DEMO_PATIENT.age,
      gender: DEMO_PATIENT.gender,
      primaryCondition: DEMO_PATIENT.primaryCondition,
      currentSymptoms: [...current.reportedSymptoms, ...(input.additionalSymptoms ?? [])],
    };

    // ── STEP 3: Health Intelligence ─ Longitudinal Lab Trend ─────────────
    const trajectory = DEMO_PATIENT_LAB_HISTORY.map(e => `${e.month}: ${e.value} ${e.unit}`).join(' → ');
    const latestHb = DEMO_PATIENT_LAB_HISTORY[DEMO_PATIENT_LAB_HISTORY.length - 1];

    const historicalIntelligence = {
      testName: 'Hemoglobin (Hb)',
      trendDirection: 'declining',
      observationSummary: `Hb longitudinal trend (Jan–Jul): ${trajectory}`,
      clinicalRelevance:
        `Observation: A steady decline from 13.4 g/dL to ${latestHb.value} g/dL over 6 months ` +
        `may be contextually relevant to the current report of fatigue. ` +
        `(Provided as clinical evidence only — no causal claim is asserted.)`,
    };

    // ── STEP 4: Triage ─ Adaptive Follow-up Questions ────────────────────
    const triageFollowUpQuestions = [
      {
        id: 'Q1',
        questionText: 'How long have you been feeling tired?',
        options: ['Less than 3 days', '4–7 days', '1–2 weeks', 'More than 2 weeks'],
      },
      {
        id: 'Q2',
        questionText: 'Is the fatigue affecting your ability to carry out daily tasks?',
        options: ['Not at all', 'Mildly', 'Moderately', 'Severely'],
      },
      {
        id: 'Q3',
        questionText: 'Are you experiencing any of the following alongside tiredness?',
        options: ['Shortness of breath', 'Chest discomfort', 'Dizziness or fainting', 'None of the above'],
      },
    ];

    // ── STEP 5: Deterministic Red-Flag Check ─────────────────────────────
    const allSymptomText = [
      input.userMessage,
      ...patientSummary.currentSymptoms,
    ].join(' ').toLowerCase();

    const matchedRedFlags: string[] = [];
    let isEmergency = false;
    let isUrgent = false;

    for (const rule of DETERMINISTIC_RED_FLAGS) {
      for (const keyword of rule.triggerKeywords) {
        if (allSymptomText.includes(keyword.toLowerCase())) {
          matchedRedFlags.push(`${rule.id}: "${keyword}" → ${rule.category}`);
          if (rule.category === 'Emergency') isEmergency = true;
          if (rule.category === 'Urgent') isUrgent = true;
        }
      }
    }

    const redFlagUrgency = isEmergency ? 'Emergency' : isUrgent ? 'Urgent' : null;

    // ── STEP 6: Urgency Classification (Guardian + History + Red Flags) ──
    const escalationFactors: string[] = [];

    if (guardianAnalysis.deviationDetected) {
      escalationFactors.push(`Guardian AI detected ${guardianSignals.length} baseline shift(s): ${guardianSignals.join(', ')}`);
    }
    if (latestHb.value < 12.0) {
      escalationFactors.push(`Haemoglobin is below normal reference (${latestHb.value} g/dL < 12.0 g/dL)`);
    }
    if (matchedRedFlags.length > 0) {
      escalationFactors.push(`Deterministic red-flag triggered: ${matchedRedFlags.join(', ')}`);
    }

    // Final urgency: red-flag overrides everything, otherwise use context
    let finalUrgency: 'Emergency' | 'Urgent' | 'Routine evaluation' | 'Monitor/self-care';
    let recommendedAction: string;

    if (redFlagUrgency === 'Emergency') {
      finalUrgency = 'Emergency';
      recommendedAction = 'Call emergency medical services (911/112) immediately.';
    } else if (redFlagUrgency === 'Urgent') {
      finalUrgency = 'Urgent';
      recommendedAction = 'Seek same-day clinical evaluation at an urgent care center.';
    } else if (escalationFactors.length >= 2) {
      finalUrgency = 'Routine evaluation';
      recommendedAction = 'Schedule a primary care appointment within 48–72 hours. Bring recent lab results.';
    } else {
      finalUrgency = 'Monitor/self-care';
      recommendedAction = 'Monitor symptoms closely. If fatigue persists beyond 7 days or worsens, contact your healthcare provider.';
    }

    return {
      pipelineVersion: '1.0.0',
      userMessage: input.userMessage,
      guardianAnalysis,
      patientSummary,
      historicalIntelligence,
      triageFollowUpQuestions,
      redFlagAssessment: {
        isRedFlagTriggered: matchedRedFlags.length > 0,
        matchedRedFlags,
        urgency: redFlagUrgency ?? 'None',
        recommendedAction,
      },
      finalUrgencyClassification: finalUrgency,
      escalationFactors,
      safetyDisclaimer:
        'DISCLAIMER: CareBridge AI provides medical triage and care navigation guidance only. ' +
        'This output does NOT constitute a definitive medical diagnosis. Always consult a qualified healthcare professional.',
    };
  }
}
