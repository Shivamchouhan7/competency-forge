# SPEC.md: CompetencyForge (Adaptive Learning & Skill Gap Engine)

Problem statement: SIH26101 (MoSPI), "AI-Enabled Skill Intelligence and Learning Platform for India's Official Statistical System".
This file is the single source of truth. If code and this file disagree, fix one of them immediately. Do not invent field names.
Status tags: [done] is built and tested. [planned] is specified but not yet built. Build [planned] items only when the current prompt asks for them.

## 1. What the system does

Admins upload learning material (PDF), which is chunked and tagged by topic. Questions come from a curated bank (`server/src/seed/questions.json`), and the LLM pipeline adds more to the same bank via a command-line step. Learners take a diagnostic test, get topic-wise mastery and gaps against a role target, receive recommendations in prerequisite order, take an adaptive re-test, and see before/after progress.

Additional features:
- [planned] Each learner has one coordinator (an admin). Admins see only their own learners.
- [planned] Learners can upload their own PDFs and generate questions for self-practice. Practice is private and never changes the official skill profile.
- [planned] Recommendations include mocked external programmes (iGOT Karmayogi, NSSTA/TPAC) behind a swappable adapter. These are labelled as mock data.

Users: `admin` (trainer and coordinator) and `learner` (officer). Domain: statistics for MoSPI officers.

## 2. Tech stack and rules

- Backend: Node.js 18+, Express, Mongoose, dotenv, cors, jsonwebtoken, bcryptjs, multer, pdf-parse. CommonJS (`require`).
- Frontend: React + Vite, Tailwind CSS, React Router, Axios, Recharts.
- DB: MongoDB Atlas. LLM: external API called only from the server.
- Do NOT add libraries, TypeScript, ORMs, or restructure folders unless asked.
- Never call the LLM during any learner test or practice attempt. Questions are generated and validated in advance, or through the rate-limited personal generation endpoint.
- Never send `correctIndex` or `explanation` to the learner before they answer.
- Personal (`scope: 'personal'`) content is visible only to its owner. Admins never see it, even for debugging.
- All responses are JSON. Errors: `{ "error": "message" }` with the correct HTTP status (400, 401, 403, 404, 409, 429, 500).
- Keep code simple and commented. No unnecessary abstraction.

## 3. Environment (`server/.env`)

```
PORT=5000
MONGO_URI=<atlas connection string>
JWT_SECRET=<long random string>
LLM_API_KEY=<key>
LLM_MODEL=gemini-3.1-flash-lite
LLM_MIN_INTERVAL_MS=13000
LLM_TAGGING_FALLBACK=false
```

`.env.example` holds placeholders only. The real `.env` is never committed.

## 4. Folder structure

```
competencyforge/
  SPEC.md
  server/
    server.js                    dns.setServers line is first (required on the demo network)
    samples/                     stats.pdf
    scripts/                     testMastery testFlow testLoop testChunker testLLM testQuestionsApi
                                 testAdmin testUpload testPractice generateQuestions resetLearner
                                 seedAttempts (npm scripts wrap these)
    src/
      config/                    db.js (dns line first) llm.js targets.js topicKeywords.js
      models/                    User Topic Material Chunk Question Attempt Mastery Module
      routes/                    auth materials questions tests me admin chunks practice
      services/                  pdfService chunker topicAssigner questionGen validator mastery
                                 recommend catalogueAdapter
      middleware/                auth.js
      seed/                      seedTopics seedUsers seedQuestions seedAttempts questions.json catalogue.json
  client/
    src/ pages/ components/ api.js App.jsx
```

## 5. Data model

All schemas have `timestamps: true` unless stated.

```
User      { name: String, email: String (unique), passwordHash: String,
            role: 'learner' | 'admin', jobRole: String (default 'default'),
            coordinatorId: ObjectId -> User (learners only, optional) }   // [planned]

Topic     { name: String (unique), prerequisites: [ObjectId -> Topic], order: Number,
            domain: String (optional) }   // domain grouping pending confirmation of the official "four domains"

Material  { title: String, fileName: String, uploadedBy: ObjectId -> User,
            scope: 'shared' | 'personal' (default 'shared'),          // [planned] scope
            ownerId: ObjectId -> User (required when scope is 'personal'),
            status: 'processing' | 'ready' | 'failed', chunkCount: Number }

Chunk     { materialId: ObjectId, topicId: ObjectId (nullable), heading: String, text: String,
            wordCount: Number, status: 'assigned' | 'unassigned' }    // status [planned]

Question  { chunkId: ObjectId, topicId: ObjectId (nullable), stem: String, options: [String] (exactly 4),
            correctIndex: Number (0-3), explanation: String, difficulty: 1 | 2 | 3,
            status: 'draft' | 'approved' | 'flagged' | 'rejected',
            scope: 'shared' | 'personal' (default 'shared'),           // [planned]
            ownerId: ObjectId -> User (personal only) }                // [planned]

Attempt   { userId: ObjectId, questionId: ObjectId, topicId: ObjectId, testId: String,
            phase: 'diagnostic' | 'retest' | 'practice', chosenIndex: Number, correct: Boolean, timeMs: Number }
            // unique index on (userId, testId, questionId)
            // 'practice' attempts never update Mastery

Mastery   { userId: ObjectId, topicId: ObjectId, score: Number (0..1), attempts: Number }
            // unique index on (userId, topicId)

Module    { topicId: ObjectId, title: String, type: 'chunk' | 'link' | 'programme',
            chunkId: ObjectId (if chunk), url: String (if link),
            source: 'mock-igot' | 'mock-nsstа-tpac' (if programme),   // [planned]
            programmeId: String (if programme), minutes: Number }
```

`testId` is a string of the form `<phase>-<uuid>`, for example `diagnostic-3f2a...`, `retest-9b1c...` or `practice-...`, built with `crypto.randomUUID()` when a test starts. The phase of an Attempt is taken from this prefix. A plain UUID from older data counts as `diagnostic`. There is no Test collection.

## 6. Seed data

Topics (name -> prerequisites):

| Topic | Prerequisites |
|---|---|
| Data Collection | none |
| Sampling | Data Collection |
| Descriptive Statistics | none |
| Probability | Descriptive Statistics |
| Estimation | Sampling, Probability |

Users: 1 admin (`admin@demo.com`), 3 learners (`learner1@demo.com`, `learner2@demo.com`, `learner3@demo.com`).
Password for all: `demo123` (hashed with bcrypt). Learner jobRoles: `field-officer`, `analyst`, `field-officer`.
[planned] All three learners have `coordinatorId` set to `admin@demo.com`.

Modules of type `link`: one hand-picked external resource per topic. [planned] Only add URLs that have been verified by a human. Never let the agent invent URLs.

[planned] `seed/catalogue.json`: mock programmes for each topic, labelled as mock iGOT Karmayogi or mock NSSTA/TPAC, with invented programme IDs. Each entry is clearly marked `"mock": true`.

## 7. Config: targets (`src/config/targets.js`)

```js
const TARGETS = {
  default: 0.75,
  'field-officer': { 'Data Collection': 0.85, 'Sampling': 0.8 },
  'analyst': { 'Estimation': 0.85, 'Probability': 0.8 }
};
const MASTERY_DECAY = 0.6;

// target for a topic: the role override if present, else the default
function getTarget(jobRole, topicName) {
  const o = TARGETS[jobRole];
  if (o && typeof o === 'object' && o[topicName] !== undefined) return o[topicName];
  return TARGETS.default;
}

module.exports = { TARGETS, MASTERY_DECAY, getTarget };
```

## 8. Formulas

Difficulty weight: `w(1)=1.0, w(2)=1.5, w(3)=2.0`
Recency decay: `r = 0.6` (exported as `MASTERY_DECAY` from `src/config/targets.js`)

```
mastery(user, topic) = sum(correct_i * w_i * r^i) / sum(w_i * r^i)
   over the LAST 10 attempts in that topic with phase 'diagnostic' or 'retest',
   newest first (i = 0 is the newest attempt)
gap(topic)           = max(0, target - mastery)
topic never attempted -> mastery = 0
```

Practice attempts (`phase: 'practice'`) are excluded from mastery, gaps, progress and the cohort.

Unit tests (both must pass):
- (a) difficulties 1, 2, 3 answered correct, wrong, correct with r = 1 gives `(1 + 0 + 2) / (1 + 1.5 + 2) = 0.667`.
- (b) newest first, 4 correct then 2 wrong, all difficulty 2, with r = 0.6 gives about `0.913`.

Why recency: a learner who fixes a weak topic in a short retest must see the gap close.

Status badge: gap = 0 -> `Strong`; 0 < gap <= 0.3 -> `Needs work`; gap > 0.3 -> `Critical`.

Recommendation:
```
weak topics     = topics with gap > 0.05
priority(topic) = gap * 100 + 15 * (number of weak topics that list this topic as a prerequisite)
sort by priority descending, then enforce order: a weak prerequisite always appears before its dependent
```

Module reading time: `minutes = ceil(wordCount / 200)`.

## 9. API contract

Auth header for protected routes: `Authorization: Bearer <token>`.

### Auth and users
| Route | Role | Request | Response | Status |
|---|---|---|---|---|
| `GET /api/health` | public | none | `{ status, db }` | [done] |
| `POST /api/auth/login` | public | `{ email, password }` | `{ token, user: { id, name, role, jobRole } }` | [done] |
| `GET /api/me` | any | none | `{ id, name, email, role, jobRole }` | [done] |

### Materials (admin)
| Route | Request | Response | Status |
|---|---|---|---|
| `POST /api/materials` | multipart `file` (PDF, 15 MB max) | `{ materialId, chunkCount, chunksPerTopic, unassigned: [{ chunkId, heading }] }` | [done] for chapter-heading PDFs. [planned] general PDFs |
| `POST /api/materials` (duplicate) | same fileName, already ready | 409 `{ error }`, unless `?replace=true`, which deletes that Material and its Chunks first | [done] |
| `POST /api/materials` (no text) | scanned or empty PDF | 400 `{ error }` | [planned] |
| `GET /api/materials/:id/chunks` | none | `[ { id, heading, wordCount, topicName, status } ]` | [planned] |
| `PATCH /api/chunks/:id` | `{ topicId }` | updated chunk, 404 if missing | [planned] |
| `GET /api/chunks/:id` | none (any logged-in user) | `{ id, heading, text, wordCount, topicName }` | [done] |
| `POST /api/materials/:id/generate` | Admin; material id in path | Generates from up to 3 eligible assigned chunks belonging to that ready material. Returns `{ chunksCompleted, generated, validated, drafts, flagged, limit, chunks: [{ heading, generated, validated, drafts, flagged }] }`. HTTP 429 may include partial counts | [done] |

### Questions (admin)
| Route | Request | Response | Status |
|---|---|---|---|
| `GET /api/questions?status=&topicId=` | query. 400 on an unknown status | `[ { ...question, topicName, chunkHeading, chunkText } ]`, shared scope only | [done] |
| `PATCH /api/questions/:id` | any of `status, stem, options, correctIndex, explanation, difficulty` | updated question. 400 if options is not exactly 4 distinct non-empty strings, correctIndex is outside 0-3 or difficulty is outside 1-3. 404 if missing | [done] |
| `DELETE /api/questions/:id` | none | `{ deleted: true }`. 409 if the question has Attempts (reject it instead) | [done] |

### Tests (learner)
| Route | Request | Response | Status |
|---|---|---|---|
| `POST /api/tests/start` | `{ phase: 'diagnostic' \| 'retest' }` | `{ testId, phase, questions: [ { id, topicId, topicName, stem, options, difficulty } ] }` | [done] |
| `POST /api/tests/answer` | `{ testId, questionId, chosenIndex, timeMs }` | `{ correct, correctIndex, explanation }`. Duplicate answer returns 400 | [done] |
| `POST /api/tests/finish` | `{ testId }` | `{ testId, summary: [ { topicName, correct, total, mastery } ] }`. 404 if no attempts | [done] |

- Diagnostic: 10 approved shared questions, 2 per topic, random.
- Retest: 8 approved shared questions. Weak topics (gap > 0.05) get questions in proportion to gap, at least 1 each. Exclude questions from the learner's most recent test. Fill leftover slots from the lowest-mastery topics, then allow repeats from the last test. Difficulty 1-2 if topic mastery < 0.4, else 2-3, falling back to any difficulty. Return 400 if there are no weak topics.
- Official tests draw only `scope: 'shared'` and `status: 'approved'`.

### Learner insights
| Route | Response | Status |
|---|---|---|
| `GET /api/me/gaps` | `[ { topicId, topicName, mastery, target, gap, attempts, status } ]` | [done] |
| `GET /api/me/recommendations` | `[ { step, topicId, topicName, gap, reason, modules: [ { title, type, minutes, chunkId?, url?, source?, programmeId? } ] } ]`. Modules include mock programmes when present | [done] for chunks and links. [planned] programmes |
| `GET /api/me/progress` | `[ { topicName, diagnosticScore, latestScore, change } ]` | [done] |
| `GET /api/me/history` | `[ { testId, phase, date, correct, total, scorePct } ]` (official phases only) | [done] |
| `GET /api/me/profile` | `{ domains: [ { domain, mastery, target, gap } ], topics: [...], nextSteps: [...] }` | [planned] |
- `diagnosticScore` = plain weighted accuracy (r = 1) of the learner's FIRST diagnostic test that includes the topic.
- `latestScore` = plain weighted accuracy (r = 1) of the learner's MOST RECENT test that includes the topic.
- `reason` example: `"Weak in Sampling; required before Estimation"`.

### Admin analytics and learners
| Route | Response | Status |
|---|---|---|
| `GET /api/admin/cohort` | `[ { topicName, averageMastery, averageTarget, averageGap, learnersBelowTarget, learnersAttempted } ]`. Averages use only the logged-in admin's learners (`coordinatorId`) and role `learner`. Untouched topics return zeros | [done] |
| `GET /api/admin/question-stats` | `[ { questionId, stem, topicName, attempts, accuracy, avgTimeMs, mostChosenWrongIndex } ]`. Global, since the bank is shared | [done] |
| `GET /api/admin/learners` | `[ { id, name, jobRole, masterySummary } ]` for the admin's own learners only | [done] |
| `DELETE /api/admin/users/:id` | Admin may permanently delete only their own learner. Deletes the learner, their attempts, and mastery records. Returns `{ deleted: true }`; returns 404 if the learner is missing or belongs to another admin | [done] |

### Personal materials and practice (learner, own content only)
| Route | Request | Response | Status |
|---|---|---|---|
| `POST /api/me/materials` | multipart `file` (PDF, 15 MB) | `{ materialId, chunkCount }`, scope `personal`, ownerId = the learner | [planned] |
| `GET /api/me/materials` | none | the learner's own materials with chunk counts | [planned] |
| `DELETE /api/me/materials/:id` | none | `{ deleted: true }`. 404 for another learner's material | [planned] |
| `POST /api/me/materials/:id/generate` | none | `{ generated, validated, flagged }`. At most 2 chunks per request. 429 if this learner already generated for this material in the last 24 hours | [planned] |
| `GET /api/me/practice/questions?materialId=` | query | the learner's own personal questions, without `correctIndex` or `explanation` | [planned] |
| `POST /api/me/practice/start` | `{ materialId }` | `{ testId, questions }` with testId prefix `practice-` | [planned] |
| `POST /api/me/practice/answer` | `{ testId, questionId, chosenIndex, timeMs }` | `{ correct, correctIndex, explanation }`. Attempt phase `practice` | [planned] |

### Programmes (catalogue adapter)
| Route | Response | Status |
|---|---|---|
| `GET /api/me/programmes?topicId=` | `[ { programmeId, title, source, mock: true } ]`, served by `catalogueAdapter.getProgrammes(topicName)` | [planned] |

The adapter is the only place that knows where programmes come from. Replacing the mock with the real iGOT Karmayogi API means changing that one file.

## 10. LLM usage

Helper `callLLMJson(system, user)` in `src/config/llm.js`: JSON output mode, strips markdown fences, JSON.parse.
- Retries up to 2 times on invalid JSON, HTTP 5xx or timeout, with a 5 second delay. Never retries HTTP 429: it throws immediately with the status and the first 300 characters of the body.
- Each fetch has a 30 second timeout (`AbortSignal.timeout(30000)`). Every attempt logs one line: attempt number, HTTP status or "timeout", elapsed ms.
- Calls are at least `LLM_MIN_INTERVAL_MS` apart, except the first call of a process.
- The API key is read only from process.env and sent only in the `x-goog-api-key` header. Never logged.
- Model is set only by `LLM_MODEL` in `.env`. No model name appears in code.

**Shared question pipeline:** The CLI command `npm run generate:questions -- --limit N` selects chunks round-robin across topics. The admin Upload page can also generate from the just-uploaded material through `POST /api/materials/:id/generate`, up to 3 eligible chunks per click. Both paths skip chunks that already have `draft` or `flagged` questions and use one generation call plus one validation call per chunk. Validated questions are saved as `draft`, and failed ones as `flagged`. An admin moves them to `approved` in the Review Queue. Nothing generated reaches learners until it is approved. The CLI stops cleanly on 429; the HTTP action returns 429 with any partial counts.

**Personal pipeline (planned):** the same two calls, capped at 2 chunks per request and one request per material per learner per 24 hours. Output is saved as `approved` with `scope: 'personal'`, which is visible only to its owner.

**Topic tagging:** the chunk's `Chapter` heading or keyword score assigns the topic with no LLM call. The LLM tagger runs only when `LLM_TAGGING_FALLBACK=true`, and only for chunks left unassigned.

**Generation prompt:**
```
SYSTEM: You write exam questions for government statistics officers. Use ONLY the given text.
        Never use outside facts. Reply with JSON only.
USER:   Text: <chunk text>
        Write 4 multiple-choice questions testing understanding, not word recall.
        Rules: exactly 4 options; exactly 1 correct; distractors plausible and based on common
        misconceptions; no "all of the above"; difficulty 1 easy, 2 medium, 3 hard.
        Each question must stand alone: never write "the text", "the passage", "the rules provided",
        "as described" or "according to". Every option must use terms that appear in the passage.
        Write the explanation without referring to "the text".
        Return: {"questions":[{"stem":"","options":["","","",""],"correctIndex":0,
                 "explanation":"","difficulty":2}]}
```

**Validation prompt** (the model sees the chunk, stem and options, but NOT the correct answer):
For each answer: if `answerIndex === correctIndex` and `supported` is true, the question is saved as `draft`. Otherwise it is saved as `flagged`.

**Chunking (general):** lines starting with `Chapter N:` set the chapter name and are not chunk starts. Other heading lines are under 80 characters, have no final period, and are numbered, all caps or Title Case. Sections of 150 to 650 words are kept whole, and longer ones are split at sentence boundaries. Leftovers under 150 words merge into the previous chunk. If no headings are found, split every 500 words at a sentence end and label chunks `Section N`.

**Topic assignment:** keyword score from `topicKeywords.js`, counting hits in the heading and text. Assign the top topic when it scores at least 3 and at least twice the second-best score. Otherwise `topicId` is null and status is `unassigned`, for the admin to assign by hand.

## 11. Frontend pages

| Page | Role | Content | Status |
|---|---|---|---|
| Login | public | Email/password, demo fill buttons, redirect by role | [done] |
| Upload | admin | PDF upload, chunks-per-topic table, 409 message with "Replace existing", unassigned list, Generate questions action for this PDF (up to 3 eligible chunks per click), generation counts and LLM quota notice | [done], unassigned list [planned] |
| ReviewQueue | admin | Tabs draft/flagged/approved/rejected; Approve, Reject, inline Edit; collapsible source chunk | [done] |
| AdminDashboard | admin | Cohort bar chart (mastery vs target), "Biggest cohort gaps" sorted by averageGap, sortable question stats table with accuracy under 30% highlighted | [done] |
| AdminLearners | admin | List of the admin's own learners | [planned] |
| Test | learner | One question per screen, progress bar, timer, feedback after answer | [done] |
| Results | learner | Grouped bar chart mastery vs target, table with gap and status badge | [done] |
| Recommendations | learner | Ordered path, "Read module" modal, mock programme cards, "Take re-test" | [done], programmes [planned] |
| Progress | learner | Diagnostic vs latest bar chart, sentence per topic, history table | [done] |
| Dashboard | learner | Two sections. **Official assessment**: radar chart, weak topics, next module, last 3 tests. **My practice**: upload PDF, my materials, generate questions, practice quiz, labelled "Self-practice. Does not change your official skill profile." | Official [done]. My practice [planned] |
| Profile | learner | Mastery by domain, topics, next steps | [planned] |

## 12. Priority tiers and status

1. **Tier 1, core loop [done]:** auth, PDF upload for chapter-heading PDFs, curated question bank, diagnostic test, mastery and gap, recommendations, retest, before/after, learner dashboard.
2. **Tier 2, [done] except where marked:** LLM generation and validation pipeline (CLI, limited run completed), review queue, admin dashboard, per-role targets, seeded demo attempts, admin question API, cohort and question stats.
3. **Tier 3, [planned], in this order:**
   1. Admin-learner link (`coordinatorId`, scoped cohort, `GET /api/admin/learners`).
   2. General PDF ingestion (chunker, topic assignment, unassigned chunks, `PATCH /api/chunks/:id`).
   3. Mocked catalogue adapter and programmes in recommendations.
   4. Learner self-practice (personal materials, personal generation, practice attempts, two-section dashboard).
   5. Learner profile page.
   6. Four-domain grouping, once the official wording is confirmed.
   7. DOCX/PPTX upload, taxonomy editor, wrong-answer insight, embeddings.

Do not start an item until the previous one is tested and committed. Item 2 must pass before item 4, because learner uploads depend on general PDF ingestion.

## 13. Definition of done (acceptance tests)

1. A learner calling an admin route gets 403.
2. Uploading the demo PDF creates 16 chunks, and every chunk is assigned to a topic.
3. At least 30 approved shared questions exist, at least 6 per topic, all read by a human.
4. `/api/tests/start` never includes `correctIndex` or `explanation`.
5. Both mastery unit tests from Section 8 pass (0.667 and about 0.913).
6. After failing Sampling on purpose, `/api/me/recommendations` lists Sampling before Estimation.
7. A retest draws more questions from weak topics than from strong ones.
8. After answering Sampling correctly in the retest, `/api/me/progress` shows a positive `change` for Sampling.
9. `/api/admin/cohort` returns numbers for all 5 topics.
10. [planned] An admin sees only their own learners in the cohort and learner list. A second admin sees zero learners.
11. [planned] A personal question never appears in `/api/tests/start`, and a practice attempt leaves Mastery unchanged.
12. [planned] A learner gets 404 for another learner's material and personal question.
13. [planned] Recommendations show mock programmes, labelled as mock.
14. A fresh clone with `npm install` and a valid `.env` runs both apps.

## 14. Instructions to the coding agent

- Read this whole file before writing code, and follow names and shapes exactly.
- Work only on the task in the current prompt. Do not touch unrelated files.
- Only build items marked [planned] when the current prompt asks for them.
- After coding, start the server and test every new endpoint with curl or the matching test script, and show the output.
- If something in this spec is ambiguous or conflicting, ask before guessing.
- Never write the API key literally in any command, file or log. Read it only from process.env. Do not call the LLM unless the task says so.
- Do not create new collections or models that are not in Section 5.
- Never invent URLs, programme IDs presented as real, or official statistics. Mock data must be labelled `mock: true`.