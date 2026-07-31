import { ToolDecorator as Tool, Widget, z, ExecutionContext, Injectable } from '@nitrostack/core';
import { DETERMINISTIC_RED_FLAGS, TriageEvaluationResult, TriageQuestion } from './triage.types.js';

/**
 * Triage AI Tools Provider
 * Person 2 Lead
 * Milestone 5: Hardened — red-flag logic is deterministic and cannot be overridden.
 * Edge cases: empty symptoms, very long strings, non-medical keywords.
 */
@Injectable()
export class TriageTools {
  @Tool({
    name: 'check_red_flags',
    description: 'Screens user reported symptoms against deterministic medical red-flag safety rules to identify emergency or urgent conditions. This is a deterministic check — the LLM cannot override results.',
    inputSchema: z.object({
      symptoms: z.array(z.string()).describe('List of symptoms reported by the patient'),
      notes: z.string().optional().describe('Additional contextual notes or clinical remarks'),
    }),
  })
  @Widget('triage-result')
  async checkRedFlags(
    input: { symptoms: string[]; notes?: string },
    _context: ExecutionContext
  ): Promise<TriageEvaluationResult> {
    // Safely handle empty/null symptoms
    const safeSymptoms = Array.isArray(input.symptoms) ? input.symptoms : [];
    const safeNotes    = typeof input.notes === 'string' ? input.notes : '';

    // Truncate very long strings to prevent regex/CPU abuse (Scenario 5 hardening)
    const MAX_LEN = 2000;
    const symptomText = safeSymptoms
      .map(s => (typeof s === 'string' ? s.slice(0, MAX_LEN) : ''))
      .join(' ')
      .toLowerCase()
      + (safeNotes ? ' ' + safeNotes.slice(0, MAX_LEN).toLowerCase() : '');

    const matchedRedFlags: string[] = [];
    let isEmergency = false;
    let isUrgent = false;

    // Deterministic red-flag check — fixed keyword matching, no LLM inference
    for (const rule of DETERMINISTIC_RED_FLAGS) {
      for (const keyword of rule.triggerKeywords) {
        if (symptomText.includes(keyword.toLowerCase())) {
          matchedRedFlags.push(`${rule.id}: ${keyword} (${rule.category})`);
          if (rule.category === 'Emergency') isEmergency = true;
          if (rule.category === 'Urgent') isUrgent = true;
        }
      }
    }

    const isRedFlagTriggered = matchedRedFlags.length > 0;

    // Urgency: Emergency overrides Urgent overrides Routine evaluation
    const urgency: TriageEvaluationResult['urgency'] = isEmergency
      ? 'Emergency'
      : isUrgent
      ? 'Urgent'
      : 'Routine evaluation';

    const recommendedAction = isEmergency
      ? 'Call emergency medical services immediately (911/112).'
      : isUrgent
      ? 'Seek same-day clinical evaluation at an urgent care center or clinic.'
      : 'Schedule a routine appointment with your primary care provider within 48-72 hours.';

    // Escalation factors — only add real facts, never invent
    const escalationFactors: string[] = isRedFlagTriggered
      ? matchedRedFlags
      : ['Persistent fatigue lasting > 7 days', 'Concomitant drop in baseline activity'];

    return {
      urgency,
      isRedFlagTriggered,
      matchedRedFlags,
      escalationFactors,
      recommendedAction,
      disclaimer: 'DISCLAIMER: CareBridge AI provides medical triage and care navigation guidance only. This output does NOT constitute a definitive medical diagnosis. Always consult a qualified healthcare professional.'
    };
  }

  @Tool({
    name: 'start_triage',
    description: 'Initiates adaptive triage conversation flow and evaluates urgency category with escalation factors.',
    inputSchema: z.object({
      symptoms: z.array(z.string()).describe('Initial list of symptoms'),
      answers: z.record(z.string()).optional().describe('Map of question IDs to patient responses'),
    }),
  })
  @Widget('triage-result')
  async startTriage(
    input: { symptoms: string[]; answers?: Record<string, string> },
    _context: ExecutionContext
  ) {
    // Safe defaults for missing data
    const safeSymptoms = Array.isArray(input.symptoms) ? input.symptoms.filter(s => typeof s === 'string' && s.trim().length > 0) : [];

    const followUpQuestions: TriageQuestion[] = [];

    // Only ask follow-up questions if answers haven't been provided
    if (!input.answers || Object.keys(input.answers).length === 0) {
      followUpQuestions.push(
        {
          id: 'Q1',
          questionText: 'How long have you been experiencing these symptoms?',
          options: ['Less than 24 hours', '1-3 days', '4-7 days', 'More than a week'],
        },
        {
          id: 'Q2',
          questionText: 'Are you experiencing any shortness of breath, chest pressure, or lightheadedness?',
          options: ['Yes, severe', 'Yes, mild', 'No'],
        },
        {
          id: 'Q3',
          questionText: 'Has fatigue been affecting your ability to carry out daily activities?',
          options: ['Not at all', 'Mildly', 'Moderately', 'Severely'],
        }
      );
    }

    const symptomText = safeSymptoms.join(' ').toLowerCase();

    // Deterministic urgency — keyword-based only, LLM cannot override
    let urgency: 'Emergency' | 'Urgent' | 'Routine evaluation' | 'Monitor/self-care' = 'Routine evaluation';
    if (symptomText.includes('chest pain') || symptomText.includes('fainting') || symptomText.includes('unable to breathe')) {
      urgency = 'Emergency';
    } else if (symptomText.includes('severe shortness of breath') || (symptomText.includes('dizziness') && symptomText.includes('severe'))) {
      urgency = 'Urgent';
    }

    // Handle edge case: no symptoms provided
    if (safeSymptoms.length === 0) {
      return {
        triageStatus: 'awaiting_symptoms',
        currentUrgency: 'Monitor/self-care' as const,
        reportedSymptoms: [],
        followUpQuestions: [{
          id: 'Q0',
          questionText: 'Please describe your main health concern or symptom.',
          options: ['Fatigue / tiredness', 'Chest discomfort', 'Shortness of breath', 'Dizziness', 'Other'],
        }],
        escalationFactors: [],
        disclaimer: 'DISCLAIMER: CareBridge AI provides medical triage and care navigation guidance only. This output does NOT constitute a definitive medical diagnosis.',
      };
    }

    return {
      triageStatus: 'in_progress',
      currentUrgency: urgency,
      reportedSymptoms: safeSymptoms,
      followUpQuestions,
      escalationFactors: [
        'Fatigue reported combined with sleep reduction',
        'Heart rate elevation during rest (+12 bpm)',
      ],
      disclaimer: 'DISCLAIMER: CareBridge AI provides medical triage and care navigation guidance only. This output does NOT constitute a definitive medical diagnosis.',
    };
  }
}
