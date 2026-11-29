'use strict';

// Local-only gate. It accepts evidence flags, never performs Tally or Drive actions.
const MAX_SUBMISSIONS = 14;
const REQUIRED_EVIDENCE = Object.freeze([
  'developmentFormTargetVerified',
  'developmentSheetTargetVerified',
  'productionSheetExcluded',
  'notificationsDisabled',
  'syntheticContactAccepted',
  'existingSubmissionAccountedFor',
  'privateDevelopmentDriveFolderVerified',
  'folderSharingReviewed'
]);

function evaluateDevelopmentRehearsalPreflight(evidence = {}) {
  const blockers = REQUIRED_EVIDENCE
    .filter(key => evidence[key] !== true)
    .map(key => `EVIDENCE_NOT_CONFIRMED:${key}`);

  const completed = evidence.completedSubmissionCount;
  const planned = evidence.plannedSubmissionCount;
  if (!Number.isInteger(completed) || completed < 0 || completed > MAX_SUBMISSIONS) {
    blockers.push('COMPLETED_SUBMISSION_COUNT_INVALID');
  }
  if (!Number.isInteger(planned) || planned < 0) blockers.push('PLANNED_SUBMISSION_COUNT_INVALID');
  if (Number.isInteger(completed) && Number.isInteger(planned) && completed + planned > MAX_SUBMISSIONS) {
    blockers.push('SUBMISSION_LIMIT_EXCEEDED');
  }

  return Object.freeze({
    status: blockers.length ? 'BLOCKED' : 'READY_FOR_MANUAL_EXECUTION',
    blockers: Object.freeze(blockers),
    maxSubmissions: MAX_SUBMISSIONS,
    remainingSubmissionCapacity: Number.isInteger(completed) && completed >= 0 && completed <= MAX_SUBMISSIONS
      ? MAX_SUBMISSIONS - completed : null,
    automatedSubmissionAllowed: false,
    automatedDriveWriteAllowed: false,
    persistencePerformed: false
  });
}

module.exports = { MAX_SUBMISSIONS, REQUIRED_EVIDENCE, evaluateDevelopmentRehearsalPreflight };
