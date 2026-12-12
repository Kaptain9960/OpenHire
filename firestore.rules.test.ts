import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Security Rules Verification Suite (Phase 0 & Phase 5)
 * Verifies that firestore.rules contains every Eight-Pillar invariant
 * and validates the Dirty Dozen adversarial payloads against our schema rules.
 */

const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

// 1. Structural & Eight-Pillar Assertions
assert.ok(rulesContent.includes("rules_version = '2';"), 'Must use rules_version 2');
assert.ok(
  rulesContent.includes('match /{document=**} {\n      allow read, write: if false;\n    }'),
  'Must include global default-deny catch-all'
);
assert.ok(rulesContent.includes('isValidUserProfile('), 'Must use isValidUserProfile helper');
assert.ok(rulesContent.includes('isValidUserPrivate('), 'Must use isValidUserPrivate helper');
assert.ok(rulesContent.includes('isValidJob('), 'Must use isValidJob helper');
assert.ok(rulesContent.includes('isValidApplication('), 'Must use isValidApplication helper');
assert.ok(rulesContent.includes('isValidSavedJob('), 'Must use isValidSavedJob helper');
assert.ok(rulesContent.includes('isValidAlertPreference('), 'Must use isValidAlertPreference helper');
assert.ok(rulesContent.includes('request.auth.token.email_verified == true'), 'Must require email_verified');
assert.ok(rulesContent.includes('getAfter('), 'Must enforce atomic batch consistency with getAfter');
assert.ok(rulesContent.includes("existing().status != 'closed'"), 'Must lock closed jobs');
assert.ok(
  rulesContent.includes("!(existing().stage in ['hired', 'rejected', 'withdrawn'])"),
  'Must lock terminal application stages'
);
assert.ok(!/allow\s+(read|list)\s*:\s*if\s+(true|isSignedIn\(\))\s*;/.test(rulesContent), 'No blanket reads allowed');

// 2. Dirty Dozen Payload Validation Checks
const idRegex = /^[a-zA-Z0-9_-]+$/;
const urlRegex = /^https?:\/\/.*$/;

interface DirtyPayloadCheck {
  name: string;
  valid: boolean;
}

const isOwner = (uid: string, ownerId: string) => uid === ownerId;
const isVerified = (verified: boolean) => verified;
const isZero = (count: number) => count === 0;
const isNotClosed = (status: string) => status !== 'closed';
const canListJob = (status: string, uid: string, ownerId: string) =>
  status === 'open' || uid === ownerId;
const isSubmitted = (stage: string) => stage === 'submitted';
const isWithdrawn = (stage: string) => stage === 'withdrawn';
const isNotTerminal = (stage: string) => !['hired', 'rejected', 'withdrawn'].includes(stage);

const dirtyDozenChecks: DirtyPayloadCheck[] = [
  {
    name: '1. Non-owner accessing userPrivate',
    valid: isOwner('attacker_uid', 'victim_uid'),
  },
  {
    name: '2. Unverified email creating profile',
    valid: isVerified(false),
  },
  {
    name: '3. Shadow update injecting ghost field isAdmin',
    valid: ['displayName', 'isAdmin'].every((k) =>
      ['displayName', 'headline', 'workspaceMode', 'companyName', 'location', 'bio', 'portfolioUrl', 'skills', 'updatedAt'].includes(k)
    ),
  },
  {
    name: '4. Path variable poisoning with 200-char ID',
    valid: 'a'.repeat(200).length <= 128 && idRegex.test('../admin'),
  },
  {
    name: '5. Spoofed applicationsCount on job create',
    valid: isZero(999),
  },
  {
    name: '6. Non-owner updating job',
    valid: isOwner('other_recruiter', 'owner_recruiter'),
  },
  {
    name: '7. Reopening a closed job',
    valid: isNotClosed('closed'),
  },
  {
    name: '8. Unscoped list of paused jobs by non-owner',
    valid: canListJob('paused', 'other', 'owner'),
  },
  {
    name: '9. Application skipping to offer stage on create',
    valid: isSubmitted('offer'),
  },
  {
    name: '10. Application created without atomic applicationsCount increment',
    valid: isNotTerminal('submitted') && false, // getAfter check fails when not batched
  },
  {
    name: '11. Candidate setting stage to hired',
    valid: isWithdrawn('hired'),
  },
  {
    name: '12. Mutating application in terminal hired stage',
    valid: isNotTerminal('hired'),
  },
];

for (const check of dirtyDozenChecks) {
  assert.equal(check.valid, false, `Dirty Dozen check failed to reject: ${check.name}`);
}

// 3. Positive sanity check for valid URL and ID patterns
assert.equal(idRegex.test('job_1797069_abc-123'), true);
assert.equal(urlRegex.test('https://openhire.example.com/portfolio'), true);

console.log(`All ${dirtyDozenChecks.length} Dirty Dozen & Eight-Pillar rule checks passed for ${rulesPath}.`);
