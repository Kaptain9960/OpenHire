# OpenHire Security Specification (Phase 0)

## 1. Data Invariants

1. **Identity Isolation (PII Boundary)**: Personal email addresses reside exclusively in `/userPrivate/{userId}` and are readable only by `request.auth.uid == userId`. `/userProfiles/{userId}` contains zero PII and is never listable across other users.
2. **Author & Ownership Integrity**: Every `Job` requires `recruiterId == request.auth.uid` on creation and keeps `recruiterId` immutable thereafter. Every `Application` requires `candidateId == request.auth.uid` on creation, `applicationId == jobId + '_' + candidateId`, and keeps `jobId`, `recruiterId`, and `candidateId` immutable.
3. **Referential & Atomic Consistency**: An `Application` can only be created when the target `Job` exists, has `status == 'open'`, `recruiterId != request.auth.uid`, and the same write batch atomically increments `jobs/{jobId}.applicationsCount` by exactly `1` (verified via `getAfter` in both rules).
4. **State Machine & Terminal Locking**:
   - `Job.status` starts as `'open'` or `'paused'`; once `'closed'`, the role is terminally locked against further updates.
   - `Application.stage` must start as `'submitted'` with empty `recruiterNotes`. Only the job's recruiter can transition between `submitted | reviewing | interview | offer | hired | rejected` and edit `recruiterNotes`. Only the candidate can transition to `'withdrawn'`. Once `stage` is `'hired'`, `'rejected'`, or `'withdrawn'`, the application is terminally locked.
5. **Bounded Payloads & Query Enforcer**: All string fields have explicit `.size()` bounds; arrays (`skills`, `requirements`) are bounded to `<= 12` elements with type checks. All `allow list` rules evaluate `resource.data` directly against `status == 'open'` or `request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Collection | Attack Vector | Expected Result |
| :--- | :--- | :--- | :--- |
| 1 | `/userPrivate/{otherUid}` | Non-owner attempts `get` or `list` to harvest user emails | `PERMISSION_DENIED` |
| 2 | `/userProfiles/{uid}` | Unverified email (`email_verified: false`) or mismatched `uid` attempts profile creation | `PERMISSION_DENIED` |
| 3 | `/userProfiles/{uid}` | Shadow update injecting extra ghost field `isAdmin: true` | `PERMISSION_DENIED` |
| 4 | `/jobs/{badId}` | Path variable poisoning with 200-char ID or invalid chars (`../admin`) | `PERMISSION_DENIED` |
| 5 | `/jobs/{jobId}` | Recruiter creates a job with `applicationsCount: 999` or `recruiterId` set to another user | `PERMISSION_DENIED` |
| 6 | `/jobs/{jobId}` | Non-owner attempts to update a job's title or close another company's job | `PERMISSION_DENIED` |
| 7 | `/jobs/{closedJobId}` | Owner attempts to reopen or modify a job whose status is already `'closed'` | `PERMISSION_DENIED` |
| 8 | `/jobs` | Client issues unscoped `list` query attempting to read another recruiter's `'paused'` jobs | `PERMISSION_DENIED` |
| 9 | `/applications/{appId}` | Candidate creates an application skipping directly to `stage: 'offer'` or with non-empty `recruiterNotes` | `PERMISSION_DENIED` |
| 10 | `/applications/{appId}` | Candidate creates an application without atomically incrementing `jobs/{jobId}.applicationsCount` | `PERMISSION_DENIED` |
| 11 | `/applications/{appId}` | Candidate attempts to update `stage` to `'hired'` or modify `recruiterNotes` | `PERMISSION_DENIED` |
| 12 | `/applications/{terminalAppId}` | Recruiter or candidate attempts to mutate an application already in `'hired'`, `'rejected'`, or `'withdrawn'` stage | `PERMISSION_DENIED` |
