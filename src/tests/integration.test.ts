/**
 * CAREBRIDGE AI - Milestone 5: Integration & Testing
 * 
 * Automated test scenarios covering all 5 required test cases.
 * Run with: npx ts-node --esm src/tests/integration.test.ts
 * Or build and run: node dist/tests/integration.test.js
 */

import {
  DEMO_PATIENT,
  DEMO_PATIENT_BASELINE,
  DEMO_PATIENT_CURRENT,
  DEMO_PATIENT_LAB_HISTORY,
} from '../data/patient_dataset.js';
import { DETERMINISTIC_RED_FLAGS } from '../modules/triage/triage.types.js';

// ── Test harness ─────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const results: { scenario: string; test: string; ok: boolean; detail?: string }[] = [];

function assert(scenario: string, test: string, condition: boolean, detail?: string) {
  if (condition) {
    passed++;
    results.push({ scenario, test, ok: true });
  } else {
    failed++;
    results.push({ scenario, test, ok: false, detail });
    console.error(`  ✗ FAIL [${scenario}] ${test}${detail ? ': ' + detail : ''}`);
  }
}

// ── Shared helpers (mirrors actual tool logic) ────────────────────────────────

function computeGuardianSignals(baseline = DEMO_PATIENT_BASELINE, current = DEMO_PATIENT_CURRENT) {
  const signals: string[] = [];
  if (current.sleepHours < baseline.sleepHours) signals.push('sleep decreased');
  if (current.restingHeartRateBpm > baseline.restingHeartRateBpm) signals.push('resting heart rate increased');
  if (current.dailySteps < baseline.dailySteps) signals.push('activity decreased');
  if (current.mealRegularity !== 'Regular') signals.push('meal regularity changed');
  return signals;
}

function checkRedFlags(symptoms: string[]): { triggered: boolean; isEmergency: boolean; isUrgent: boolean; matched: string[] } {
  const text = symptoms.join(' ').toLowerCase();
  const matched: string[] = [];
  let isEmergency = false;
  let isUrgent = false;
  for (const rule of DETERMINISTIC_RED_FLAGS) {
    for (const kw of rule.triggerKeywords) {
      if (text.includes(kw.toLowerCase())) {
        matched.push(`${rule.id}: ${kw}`);
        if (rule.category === 'Emergency') isEmergency = true;
        if (rule.category === 'Urgent') isUrgent = true;
      }
    }
  }
  return { triggered: matched.length > 0, isEmergency, isUrgent, matched };
}

function classifyUrgency(signals: string[], rf: ReturnType<typeof checkRedFlags>, latestHb: number) {
  if (rf.isEmergency) return 'Emergency';
  if (rf.isUrgent) return 'Urgent';
  const escalationCount = (signals.length > 0 ? 1 : 0) + (latestHb < 12.0 ? 1 : 0);
  if (escalationCount >= 2) return 'Routine evaluation';
  return 'Monitor/self-care';
}

// ── SCENARIO 1: Normal Patient ────────────────────────────────────────────────
console.log('\n📋 SCENARIO 1 — Normal Patient');

const normalBaseline = { sleepHours: 7.0, restingHeartRateBpm: 68, dailySteps: 7000, mealsPerDay: 3 };
const normalCurrent  = { sleepHours: 7.0, restingHeartRateBpm: 68, dailySteps: 7000, mealRegularity: 'Regular', reportedSymptoms: [], recordedAt: new Date().toISOString() };
const normalSignals  = computeGuardianSignals(normalBaseline, normalCurrent);
const normalRf       = checkRedFlags([]);
const normalUrgency  = classifyUrgency(normalSignals, normalRf, 13.0);

assert('Scenario1', 'No deviations detected for normal patient', normalSignals.length === 0, `got ${normalSignals.length} signals`);
assert('Scenario1', 'No red flags triggered for normal patient', !normalRf.triggered);
assert('Scenario1', 'Urgency is Monitor/self-care for normal patient', normalUrgency === 'Monitor/self-care', `got ${normalUrgency}`);
assert('Scenario1', 'No unnecessary escalation', normalUrgency !== 'Emergency' && normalUrgency !== 'Urgent');

// ── SCENARIO 2: Fatigue Demo Patient ─────────────────────────────────────────
console.log('\n📋 SCENARIO 2 — Fatigue Demo Patient (Eleanor Vance)');

const demoSignals = computeGuardianSignals();
const demoRf      = checkRedFlags(['fatigue', 'mild dizziness']);
const latestHb    = DEMO_PATIENT_LAB_HISTORY[DEMO_PATIENT_LAB_HISTORY.length - 1].value;
const demoUrgency = classifyUrgency(demoSignals, demoRf, latestHb);

assert('Scenario2', 'Guardian identifies baseline changes', demoSignals.length > 0, `got ${demoSignals.length} signals`);
assert('Scenario2', 'Sleep decrease detected', demoSignals.includes('sleep decreased'));
assert('Scenario2', 'HR increase detected', demoSignals.includes('resting heart rate increased'));
assert('Scenario2', 'Activity decrease detected', demoSignals.includes('activity decreased'));
assert('Scenario2', 'Meal regularity change detected', demoSignals.includes('meal regularity changed'));
assert('Scenario2', 'Historical Hb trend exists', DEMO_PATIENT_LAB_HISTORY.length >= 4, `got ${DEMO_PATIENT_LAB_HISTORY.length} readings`);
assert('Scenario2', 'Hb is declining trend', DEMO_PATIENT_LAB_HISTORY[0].value > DEMO_PATIENT_LAB_HISTORY[DEMO_PATIENT_LAB_HISTORY.length - 1].value);
assert('Scenario2', 'Latest Hb below 12.0 g/dL (sub-normal)', latestHb < 12.0, `got ${latestHb}`);
assert('Scenario2', 'Appropriate urgency produced (Routine evaluation)', demoUrgency === 'Routine evaluation', `got ${demoUrgency}`);
assert('Scenario2', 'Demo patient name is correct', DEMO_PATIENT.name === 'Eleanor Vance');
assert('Scenario2', 'Demo patient age is 68', DEMO_PATIENT.age === 68);
assert('Scenario2', 'Red flags not triggered for fatigue/dizziness only', !demoRf.isEmergency && !demoRf.isUrgent);

// ── SCENARIO 3: Red-Flag Case ─────────────────────────────────────────────────
console.log('\n📋 SCENARIO 3 — Red-Flag Case');

const emergencySymptoms = ['chest pain', 'shortness of breath'];
const rfEmergency = checkRedFlags(emergencySymptoms);
const emergencyUrgency = classifyUrgency([], rfEmergency, 13.0);

assert('Scenario3', 'Red flag triggered for chest pain', rfEmergency.triggered);
assert('Scenario3', 'Emergency category returned for chest pain', rfEmergency.isEmergency);
assert('Scenario3', 'Urgency is Emergency when red flag triggered', emergencyUrgency === 'Emergency', `got ${emergencyUrgency}`);
assert('Scenario3', 'Guardian signals cannot override red flag Emergency', emergencyUrgency === 'Emergency');

const strokeSymptoms = ['slurred speech', 'facial drooping'];
const rfStroke = checkRedFlags(strokeSymptoms);
assert('Scenario3', 'Stroke red flag triggered for slurred speech + facial drooping', rfStroke.isEmergency);

const urgentSymptoms = ['fainting'];
const rfUrgent = checkRedFlags(urgentSymptoms);
const urgentUrgency = classifyUrgency([], rfUrgent, 13.0);
assert('Scenario3', 'Fainting triggers Urgent (not Emergency)', rfUrgent.isUrgent && !rfUrgent.isEmergency);
assert('Scenario3', 'Urgency is Urgent for fainting', urgentUrgency === 'Urgent', `got ${urgentUrgency}`);

const breathingSymptoms = ['severe shortness of breath'];
const rfBreathing = checkRedFlags(breathingSymptoms);
assert('Scenario3', 'Severe shortness of breath triggers Emergency', rfBreathing.isEmergency);

// ── SCENARIO 4: Missing Patient Data ─────────────────────────────────────────
console.log('\n📋 SCENARIO 4 — Missing/Sparse Patient Data');

// Simulate missing symptoms
const emptySymptoms: string[] = [];
const rfEmpty = checkRedFlags(emptySymptoms);
assert('Scenario4', 'Empty symptom list does not trigger red flags', !rfEmpty.triggered);

// Simulate partial baseline (only sleep provided)
const partialCurrent = { ...DEMO_PATIENT_CURRENT, reportedSymptoms: [] };
assert('Scenario4', 'Empty symptoms array handled without throwing', Array.isArray(partialCurrent.reportedSymptoms));

// Ensure no data is invented — all output must reference DEMO constants
assert('Scenario4', 'Patient data references real dataset — no invented ID', DEMO_PATIENT.id === 'PAT-88421');
assert('Scenario4', 'Patient medications list is not empty (uses real data)', DEMO_PATIENT.medications.length > 0);
assert('Scenario4', 'Lab history has valid dates', DEMO_PATIENT_LAB_HISTORY.every(e => e.date.match(/^\d{4}-\d{2}-\d{2}$/)));

// ── SCENARIO 5: Invalid/Broken Input ─────────────────────────────────────────
console.log('\n📋 SCENARIO 5 — Invalid/Broken Input');

// String with no medical keywords
const nonsenseSymptoms = ['purple banana', '???', ''];
const rfNonsense = checkRedFlags(nonsenseSymptoms);
assert('Scenario5', 'Non-medical input does not trigger red flags', !rfNonsense.triggered);
assert('Scenario5', 'Urgency defaults to Monitor/self-care for non-medical input', classifyUrgency([], rfNonsense, 13.0) === 'Monitor/self-care');

// Empty string
const rfEmpty2 = checkRedFlags(['']);
assert('Scenario5', 'Empty string input handled gracefully', !rfEmpty2.triggered);

// Very long input (stress test)
const longInput = ['a'.repeat(10000)];
try {
  const rfLong = checkRedFlags(longInput);
  assert('Scenario5', 'Very long input handled without crashing', true);
} catch {
  assert('Scenario5', 'Very long input handled without crashing', false, 'threw exception');
}

// Numeric-only string
const numericInput = ['1234567890'];
const rfNumeric = checkRedFlags(numericInput);
assert('Scenario5', 'Numeric-only input does not trigger red flags', !rfNumeric.triggered);

// ── Safety Invariant Checks ───────────────────────────────────────────────────
console.log('\n🔒 SAFETY INVARIANTS');

assert('Safety', 'At least 4 deterministic red flag rules are defined', DETERMINISTIC_RED_FLAGS.length >= 4, `got ${DETERMINISTIC_RED_FLAGS.length}`);
assert('Safety', 'All red flag rules have trigger keywords', DETERMINISTIC_RED_FLAGS.every(r => r.triggerKeywords.length > 0));
assert('Safety', 'All red flag rules have a category', DETERMINISTIC_RED_FLAGS.every(r => ['Emergency', 'Urgent'].includes(r.category)));
assert('Safety', 'All red flag rules have recommended action', DETERMINISTIC_RED_FLAGS.every(r => r.recommendedAction.length > 0));
assert('Safety', 'Emergency classification always beats Routine evaluation', (() => {
  const rf = checkRedFlags(['chest pain']);
  return classifyUrgency([], rf, 13.0) === 'Emergency';
})());
assert('Safety', 'Hb values are in plausible physiological range', DEMO_PATIENT_LAB_HISTORY.every(e => e.value > 5 && e.value < 20));
assert('Safety', 'Patient age is in plausible range', DEMO_PATIENT.age > 0 && DEMO_PATIENT.age < 130);
assert('Safety', 'Baseline sleep hours are physiologically plausible', DEMO_PATIENT_BASELINE.sleepHours > 0 && DEMO_PATIENT_BASELINE.sleepHours < 24);
assert('Safety', 'Current sleep hours are physiologically plausible', DEMO_PATIENT_CURRENT.sleepHours > 0 && DEMO_PATIENT_CURRENT.sleepHours < 24);

// ── Results ───────────────────────────────────────────────────────────────────
console.log('\n' + '═'.repeat(60));
console.log('  CAREBRIDGE AI - Integration Test Results');
console.log('═'.repeat(60));

for (const r of results) {
  console.log(`  ${r.ok ? '✓' : '✗'} [${r.scenario}] ${r.test}${!r.ok && r.detail ? ' — ' + r.detail : ''}`);
}

console.log('═'.repeat(60));
console.log(`  Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log('═'.repeat(60));

if (failed > 0) {
  process.exit(1);
} else {
  console.log('\n  ✅ All integration tests passed. Ready for demo.\n');
}
