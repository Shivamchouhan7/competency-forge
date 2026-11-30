# Competency Forge Progress

Updated: 2026-11-30

## Summary

The application has a CommonJS Express/Mongoose backend and a Vite/React learner and admin client. The work completed so far covers authentication, learner assessments and progress, recommendations, admin review and cohort reporting, question generation support, and PDF material ingestion. The current PDF-ingestion hardening pass is implemented and its requested tests have passed.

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

### LLM question-generation support

- Added the LLM request helper and question-generation script, including retry and validation behavior requested in earlier tasks.
- The current PDF-ingestion task explicitly prohibits LLM calls and generation runs. No such calls or runs are planned for this task.

### PDF material ingestion

- Added PDF extraction, chunking, topic assignment, material upload, admin chunk listing, and admin chunk topic assignment.
- Generalized section detection beyond `Chapter N:` headings and added keyword-based assignment for the five seeded topics.
- Added nullable chunk topics and an assigned/unassigned status so unassigned content can be represented.
- Added an upload test script and the `test:upload` npm script. An earlier run verified the demo `samples/stats.pdf` produced 16 chunks with the expected topic distribution.

## Previously reported verification

- `npm run seed:users` was run twice to verify idempotence.
- The admin test and assessment flow test passed in the prior admin-learner task. That test also checked that a temporary second admin saw no learners and that its test account was removed afterward.
- The PDF upload test passed in an earlier ingestion task using `samples/stats.pdf`.
- These are results from earlier task runs; the active ingestion changes still require their own requested test run.

## Current task: PDF ingestion hardening

The current request required CommonJS, no new dependencies, no client changes, no LLM or generation calls, and no models or collections beyond the SPEC. The SPEC sections requested by the user were read.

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

## Working constraints

- Use CommonJS and existing dependencies only.
- Do not modify `/client` for the active task.
- Keep secrets and API keys out of commands, files, and logs.
- Preserve existing unrelated work and the existing SPEC file.
