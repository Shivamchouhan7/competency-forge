# Competency Forge Progress

Updated: 2026-11-30

## Summary

The application has a CommonJS Express/Mongoose backend and a Vite/React learner and admin client. Completed work covers authentication, CLI-based admin provisioning, admin-issued learner accounts, learner assessments and progress, recommendations, admin review and cohort reporting, profile management, question generation support, and PDF material ingestion.

## Work completed

### Backend foundation and authentication

- Added the Express server, MongoDB connection configuration, environment loading, CORS and JSON middleware, and the health endpoint.
- Added the SPEC-defined Mongoose models and seed scripts for topics, users, and questions.
- Implemented login/token handling and role-protected routes for learner and admin workflows.
- Added a learner reset utility that removes that learner's attempts and mastery records.

### Learner assessments and learning flows

- Implemented diagnostic and retest lifecycle endpoints for starting a test, submitting answers, and finishing a test.
- Added mastery calculations, topic gaps, recommendations, learner progress, and test history.
- Added scripts to exercise the assessment flow and test-loop behavior.
- Built client routes and pages for login, dashboard, taking a test, results, recommendations, and progress. The test flow displays one question at a time and reveals answer feedback only after submission.

### Admin workflows and analytics

- Added admin question listing, editing, approval/rejection, and deletion safeguards.
- Added cohort mastery and approved-question statistics endpoints, plus scripts that validate admin API behavior.
- Added coordinator-to-learner ownership. The seeded learners belong to the demo admin, cohort statistics are scoped to that admin, and the admin learner list exposes learner mastery summaries.
- Built the admin upload, review queue, and dashboard pages to use the API.
- Added the admin Learners page for issuing learner accounts, showing a temporary password once with a copy action, and listing the admin's learners.
- Added the forced password-change flow for newly issued learner accounts and removed public sign-up access.
- Added CLI-only admin provisioning with a one-time temporary password; no admin-creation HTTP route was added.

### Profile management

- Added authenticated profile retrieval and updates for a user's name and email, with role-change protection and duplicate-email validation.
- Added the Profile page and navigation entry for both learner and admin users.
- Added `scripts/testProfile.js` and the `test:profile` npm script. The script was not run during the latest merge validation because it requires a running API and temporarily updates a demo learner's profile.

### LLM question-generation support

- Added the LLM request helper and question-generation script, including retry and validation behavior requested in earlier tasks.
- The PDF-ingestion hardening task explicitly prohibited LLM calls and generation runs; none were run during that task.

### PDF material ingestion

- Added PDF extraction, chunking, topic assignment, material upload, admin chunk listing, and admin chunk topic assignment.
- Generalized section detection beyond `Chapter N:` headings and added keyword-based assignment for the five seeded topics.
- Added nullable chunk topics and an assigned/unassigned status so unassigned content can be represented.
- Added an upload test script and the `test:upload` npm script. An earlier run verified the demo `samples/stats.pdf` produced 16 chunks with the expected topic distribution.

## Previously reported verification

- `npm run seed:users` was run twice to verify idempotence.
- The PDF upload test passed in an earlier ingestion task using `samples/stats.pdf`.
- The PDF-specific results below are historical. The account and assessment-flow tests were rerun during the admin-provisioning task described in the latest update.

## Previously completed task: PDF ingestion hardening

That task required CommonJS, no new dependencies, no client changes, no LLM or generation calls, and no models or collections beyond the SPEC. The requested SPEC sections were read.

### Inspection completed

- Reviewed the current chunker, topic keyword configuration, topic assigner, Chunk model, material and chunk routes, recommendation service, test routes, question-generation script, and upload test.
- Confirmed that the existing `stats.pdf` behavior is the key compatibility check: 16 chunks, expected headings, all five topics, and topic counts of 4/3/3/3/3.
- Confirmed that the PDF extraction service previously raised a generic short-text error; it now raises the exact requested client error and the route returns it with HTTP 400.

### Implemented

- Topic assignment now prioritizes an exact case-insensitive chapter/topic match, then applies the existing keyword score threshold. LLM tagging remains behind `LLM_TAGGING_FALLBACK=true`.
- Each of the five lowercase keyword lists has 15 topic-specific entries; standalone generic terms such as `data` and `statistics` are excluded.
- Null-topic and `unassigned` chunks are filtered out of recommendations, diagnostic/retest question pools, and both question seed/generation candidate paths.
- Short/no-usable-text PDFs now return HTTP 400 with `This PDF has no usable text. Scanned PDFs are not supported.`
- `testUpload.js` now checks 16 chunks, assigned status, topic counts 4/3/3/3/3, the first heading, and duplicate-upload HTTP 409. The optional second PDF still uses a fresh name and reports headings without making content a pass/fail condition.

### Verification completed

- `npm run test:chunker -- samples/stats.pdf`: 16 chunks; expected headings and 4/3/3/3/3 topic distribution.
- `npm run test:upload`: all assertions passed, including duplicate HTTP 409.
- `npm run test:flow`: all diagnostic assessment assertions passed.
- `npm run test:loop`: all diagnostic-to-retest assertions passed.
- Targeted checks passed for keyword count/casing, chapter priority, keyword assignment, unassigned fallback, heading detection, no-heading chunk bounds, and the exact short-PDF error.
- `GET /api/health` returned `{"status":"ok","db":"connected"}` after restarting the API with LLM tagging disabled.
- No question generator or LLM call was run during this task.

## Latest update: upstream profile merge

- Merged upstream commit `b3a8c7d` into local `main` and committed the merge as `37ebe3e` (`Merge upstream profile changes`).
- Preserved the local Admin Learners route and password-change behavior alongside the incoming Profile route and profile API.
- Repaired `server/package.json` as valid JSON, retaining `test:upload` and `test:accounts` and adding `test:profile`.
- Validation: client `npm run build` passed, with a bundle-size warning; server syntax checks, package JSON parsing, and `git diff --check` passed.
- The merge completed with a clean working tree. The profile API test was not run.

## Latest update: CLI admin provisioning

- Added `scripts/createAdmin.js` and the `create:admin` npm script. It uses the shared `src/config/db.js` connection, validates the requested name and email, refuses existing emails, and creates an admin with `jobRole: 'default'` and `mustChangePassword: true`.
- Temporary passwords are generated from `crypto.randomBytes`, hashed with bcryptjs, printed once by the CLI, and never written to logs or files. No route, middleware, client, model, or dependency was added or changed for admin creation.
- Added `scripts/testCreateAdmin.js` and `test:create-admin`. It parses the CLI output, verifies the created admin can log in and is required to change the temporary password, and verifies that sending `role: 'admin'` to learner creation still creates a learner. Test accounts were removed afterward.
- The requested standalone CLI run succeeded; its displayed password was masked. Invalid-input and duplicate-email refusal checks passed.
- `npm run test:create-admin`, `npm run test:accounts`, and `npm run test:flow` all passed. Node syntax and `git diff --check` validations passed.
- No LLM call or generation script was run. The standalone CLI test admin was deleted after verification.

## Working constraints

- Keep the backend CommonJS and avoid adding dependencies unless specifically requested.
- Keep secrets and API keys out of commands, files, and logs.
- Preserve the SPEC-defined models, field names, and API behavior.
- Preserve unrelated work and avoid reverting user changes.
