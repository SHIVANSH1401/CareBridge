import { ToolDecorator as Tool, Widget, z, ExecutionContext, Injectable } from '@nitrostack/core';
import {
  DEMO_PATIENT,
  DEMO_PATIENT_BASELINE,
  DEMO_PATIENT_CURRENT,
  DEMO_PATIENT_LAB_HISTORY,
  DEMO_PATIENT_TIMELINE
} from '../../data/patient_dataset.js';
import { HistoricalLabAnalysis } from './health.types.js';

/**
 * Health Intelligence Tools Provider
 * Person 3 Lead
 */
@Injectable()
export class HealthIntelligenceTools {
  @Tool({
    name: 'get_patient_context',
    description: 'Retrieves synthetic patient profile, baseline vitals, recent weekly health state, medical history, and timeline events.',
    inputSchema: z.object({
      patientId: z.string().optional().describe('ID of the patient context to retrieve. Defaults to demo patient.'),
    }),
  })
  @Widget('doctor-brief')
  async getPatientContext(
    input: { patientId?: string },
    _context: ExecutionContext
  ) {
    return {
      profile: DEMO_PATIENT,
      baselineVitals: DEMO_PATIENT_BASELINE,
      currentState: DEMO_PATIENT_CURRENT,
      labHistory: DEMO_PATIENT_LAB_HISTORY,
      timelineEvents: DEMO_PATIENT_TIMELINE
    };
  }

  @Tool({
    name: 'analyze_health_history',
    description: 'Analyzes longitudinal lab trends (e.g., 6-month Hemoglobin decline) and connects current symptoms with historical medical context.',
    inputSchema: z.object({
      patientId: z.string().optional().describe('Patient ID to analyze. Defaults to demo patient.'),
      query: z.string().optional().describe('Specific symptom or test query to correlate with historical lab data.'),
    }),
  })
  @Widget('health-timeline')
  async analyzeHealthHistory(
    input: { patientId?: string; query?: string },
    _context: ExecutionContext
  ): Promise<HistoricalLabAnalysis> {
    const labHistory = DEMO_PATIENT_LAB_HISTORY;
    const readings = labHistory.map(entry => ({
      date: entry.date,
      value: entry.value,
      unit: entry.unit
    }));

    const trajectory = labHistory.map(e => `${e.month}: ${e.value} ${e.unit}`).join(' -> ');

    return {
      testName: 'Hemoglobin (Hb)',
      trendDirection: 'declining',
      readings,
      observationSummary: `Hemoglobin longitudinal trend (Jan - Jul): ${trajectory}`,
      clinicalRelevance: 'Observation: Declining historical trend from 13.4 g/dL down to 10.8 g/dL over 6 months may be relevant to current complaints of persistent fatigue and dizziness. (Provided as clinical evidence without asserting definitive causation).'
    };
  }

  @Tool({
    name: 'generate_health_timeline',
    description: 'Generates a rich visual health timeline combining longitudinal lab results, guardian vitals events, and today\'s symptom report. Use to show Person 3 / Health Intelligence outputs in a presentation-ready format.',
    inputSchema: z.object({
      patientId: z.string().optional().describe('Patient ID. Defaults to demo patient.'),
    }),
  })
  @Widget('health-timeline')
  async generateHealthTimeline(
    input: { patientId?: string },
    _context: ExecutionContext
  ) {
    const labReadings = DEMO_PATIENT_LAB_HISTORY.map(e => ({
      month: e.month,
      date: e.date,
      value: e.value,
      unit: e.unit,
      flag: e.flag,
    }));

    const vitalEvents = [
      { date: '2026-07-25', label: 'Sleep ↓  Resting HR ↑  Activity ↓' },
    ];

    const trajectory = DEMO_PATIENT_LAB_HISTORY.map(e => `${e.month}: ${e.value} ${e.unit}`).join(' → ');

    return {
      testName: 'Hemoglobin (Hb)',
      trendDirection: 'declining',
      labReadings,
      vitalEvents,
      todaySymptom: 'Fatigue reported',
      observationSummary: `Hb longitudinal trend (Jan–Jul): ${trajectory}`,
      clinicalRelevance: 'Observation: A steady Hb decline from 13.4 g/dL to 10.8 g/dL over 6 months, combined with sleep reduction and resting HR elevation, provides contextual evidence for current fatigue. No causal claim is asserted.',
    };
  }

  @Tool({
    name: 'generate_doctor_brief',
    description: 'Generates a complete, presentation-ready clinician handoff brief including chief complaint, duration, recent baseline changes, relevant lab trends, medications, triage category, escalation reasons, and recommended actions.',
    inputSchema: z.object({
      patientId: z.string().optional().describe('Patient ID. Defaults to demo patient.'),
      triageUrgency: z.enum(['Emergency', 'Urgent', 'Routine evaluation', 'Monitor/self-care']).optional().describe('Override triage urgency. Defaults to Routine evaluation.'),
    }),
  })
  @Widget('doctor-brief')
  async generateDoctorBrief(
    input: { patientId?: string; triageUrgency?: string },
    _context: ExecutionContext
  ) {
    const urgency = (input.triageUrgency ?? 'Routine evaluation') as 'Emergency' | 'Urgent' | 'Routine evaluation' | 'Monitor/self-care';

    const labTrajectory = DEMO_PATIENT_LAB_HISTORY.map(e => `${e.value} ${e.unit}`).join(' → ');
    const latestHb = DEMO_PATIENT_LAB_HISTORY[DEMO_PATIENT_LAB_HISTORY.length - 1];

    return {
      patientId: DEMO_PATIENT.id,
      generatedAt: new Date().toISOString(),
      patientName: DEMO_PATIENT.name,
      patientAge: DEMO_PATIENT.age,
      patientGender: DEMO_PATIENT.gender,
      primaryCondition: DEMO_PATIENT.primaryCondition,
      medications: DEMO_PATIENT.medications,
      chiefComplaint: 'Progressive fatigue combined with sleep reduction and resting heart rate elevation',
      duration: '> 7 days',
      baselineChanges: [
        `Sleep: ${DEMO_PATIENT_BASELINE.sleepHours}h → ${DEMO_PATIENT_CURRENT.sleepHours}h (-30%)`,
        `Resting HR: ${DEMO_PATIENT_BASELINE.restingHeartRateBpm} bpm → ${DEMO_PATIENT_CURRENT.restingHeartRateBpm} bpm (+17%)`,
        `Activity: ${DEMO_PATIENT_BASELINE.dailySteps.toLocaleString()} → ${DEMO_PATIENT_CURRENT.dailySteps.toLocaleString()} steps (-47%)`,
        `Meal pattern: ${DEMO_PATIENT_BASELINE.mealsPerDay} meals/day → ${DEMO_PATIENT_CURRENT.mealRegularity}`,
      ],
      labObservations: [
        `Hb trajectory (Jan–Jul): ${labTrajectory}`,
        `Latest Hb: ${latestHb.value} g/dL (${latestHb.flag === 'low' ? 'BELOW' : 'within'} reference range ${latestHb.referenceRange})`,
        'Observation: Continuous 6-month downward trend may correlate with current fatigue complaint. No causal claim is asserted.',
      ],
      triageUrgency: urgency,
      escalationReasons: [
        'Multiple concurrent baseline deviations (sleep, HR, activity, meals)',
        'Haemoglobin below normal lower bound (10.8 g/dL < 12.0 g/dL)',
        'Progressive downward Hb trend across 6 months',
      ],
      recommendedActions: [
        'Schedule primary care visit within 48–72 hours',
        'Request CBC, Iron, Ferritin, and B12 panel',
        'Review Lisinopril tolerability and blood pressure trend',
        'Continue Guardian AI passive vitals monitoring',
      ],
      clinicianNotes: 'Patient is alert and ambulatory. No acute respiratory distress or chest pain reported. Bring current medication list. Please review Hb trend chart prior to consultation.',
      disclaimer: 'DISCLAIMER: CareBridge AI provides medical triage and care navigation guidance only. This output does NOT constitute a definitive medical diagnosis.',
    };
  }
}
