# SPEC.md — CompetencyForge (Adaptive Learning & Skill Gap Engine)

Problem statement: SIH26101 (MoSPI). This file is the single source of truth.
If code and this file disagree, fix one of them immediately. Do not invent field names.

## 1. What the system does

Upload learning material (PDF) -> chunk and tag by topic -> generate MCQs with an LLM -> validate and approve
-> learner takes a diagnostic test -> topic-wise mastery -> gap vs target -> recommend modules
(prerequisites first) -> adaptive re-test -> before/after proof.

Users: `admin` (trainer) and `learner` (officer). Domain: statistics for MoSPI officers.

## 2. Tech stack and rules

- Backend: Node.js 18+, Express, Mongoose, dotenv, cors, jsonwebtoken, bcryptjs, multer, pdf-parse. CommonJS (`require`).
- Frontend: React + Vite, Tailwind CSS, React Router, Axios, Recharts.
- DB: MongoDB Atlas. LLM: external API called only from the server.
- Do NOT add libraries, TypeScript, ORMs, or restructure folders unless asked.
- Never call the LLM during a learner test. Questions are generated and approved in advance.
- Never send `correctIndex` or `explanation` to the learner before they answer.
- All responses are JSON. Errors: `{ "error": "message" }` with the correct HTTP status (400, 401, 403, 404, 500).
- Keep code simple and commented. No unnecessary abstraction.

## 3. Environment (`server/.env`)

```
PORT=5000
MONGO_URI=<atlas connection string>
JWT_SECRET=<long random string>
LLM_API_KEY=<key>
LLM_MODEL=<model name>
```

## 4. Folder structure

```
competencyforge/
  SPEC.md
  server/
    server.js
    src/
      config/      db.js  llm.js  targets.js
      models/      User Topic Material Chunk Question Attempt Mastery Module
      routes/      auth materials questions tests me admin
      services/    pdfService chunker questionGen validator mastery recommend
      middleware/  auth.js
      seed/        seedTopics seedUsers seedModules seedAttempts
      scripts/     generateQuestions validateQuestions
  client/
    src/ pages/ components/ api.js App.jsx
```

## 5. Data model

All schemas have `timestamps: true` unless stated.

```
User      { name: String, email: String (unique), passwordHash: String,
            role: 'learner' | 'admin', jobRole: String (default 'default') }

Topic     { name: String (unique), prerequisites: [ObjectId -> Topic], order: Number }

Material  { title: String, fileName: String, uploadedBy: ObjectId -> User,
            status: 'processing' | 'ready' | 'failed', chunkCount: Number }

Chunk     { materialId: ObjectId, topicId: ObjectId, heading: String, text: String, wordCount: Number }

Question  { chunkId: ObjectId, topicId: ObjectId, stem: String, options: [String] (exactly 4),
            correctIndex: Number (0-3), explanation: String, difficulty: 1 | 2 | 3,
            status: 'draft' | 'approved' | 'flagged' | 'rejected' }

Attempt   { userId: ObjectId, questionId: ObjectId, topicId: ObjectId, testId: String,
            phase: 'diagnostic' | 'retest', chosenIndex: Number, correct: Boolean, timeMs: Number }
            // unique index on (userId, testId, questionId)

Mastery   { userId: ObjectId, topicId: ObjectId, score: Number (0..1), attempts: Number }
            // unique index on (userId, topicId)

Module    { topicId: ObjectId, title: String, type: 'chunk' | 'link', chunkId: ObjectId (if chunk),
            url: String (if link), minutes: Number }
```

`testId` is a string generated with `crypto.randomUUID()` when a test starts. There is no Test collection.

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

Modules of type `link`: one hand-picked external resource per topic (seedModules.js).

## 7. Config: targets (`src/config/targets.js`)

```js
module.exports = {
  default: 0.75,
  'field-officer': { 'Data Collection': 0.85, 'Sampling': 0.8 },   // others fall back to default
  'analyst': { 'Estimation': 0.85, 'Probability': 0.8 }            // others fall back to default
};
// target(jobRole, topicName) = TARGETS[jobRole]?.[topicName] ?? TARGETS.default
```

## 8. Formulas

Difficulty weight: `w(1)=1.0, w(2)=1.5, w(3)=2.0`

```
mastery(user, topic) = sum(correct_i * w_i) / sum(w_i)    over the LAST 10 attempts in that topic
gap(topic)           = max(0, target - mastery)
topic never attempted -> mastery = 0
```

Worked example (use as a unit test): three attempts with difficulties 1, 2, 3 answered correct, wrong, correct:
`(1 + 0 + 2) / (1 + 1.5 + 2) = 3 / 4.5 = 0.667`.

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
| Route | Role | Request | Response |
|---|---|---|---|
| `GET /api/health` | public | none | `{ status: 'ok' }` |
| `POST /api/auth/login` | public | `{ email, password }` | `{ token, user: { id, name, role, jobRole } }` |
| `GET /api/me` | any | none | `{ id, name, email, role, jobRole }` |

### Materials and questions (admin)
| Route | Request | Response |
|---|---|---|
| `POST /api/materials` | multipart field `file` (PDF only) | `{ materialId, chunkCount, chunksPerTopic: { topicName: n } }` |
| `POST /api/materials/:id/generate` | none | `{ generated: n, skipped: n }` |
| `GET /api/questions?status=&topicId=` | query | `[ { ...question, chunkText } ]` |
| `PATCH /api/questions/:id` | any of `status, stem, options, correctIndex, explanation, difficulty` | updated question |
| `DELETE /api/questions/:id` | none | `{ deleted: true }` |

Validation: `options.length === 4`, `correctIndex` in 0-3, `difficulty` in 1-3, `status` in the enum.

### Tests (learner)
| Route | Request | Response |
|---|---|---|
| `POST /api/tests/start` | `{ phase: 'diagnostic' \| 'retest' }` | `{ testId, phase, questions: [ { id, topicId, topicName, stem, options, difficulty } ] }` |
| `POST /api/tests/answer` | `{ testId, questionId, chosenIndex, timeMs }` | `{ correct, correctIndex, explanation }` |
| `POST /api/tests/finish` | `{ testId }` | `{ testId, summary: [ { topicName, correct, total, mastery } ] }` |

- Diagnostic: 10 approved questions, 2 per topic, random.
- Retest: 8 approved questions, allocated in proportion to gap across weak topics (minimum 1 per weak topic).
  Difficulty 1-2 if topic mastery < 0.4, else 2-3. Exclude questions from the learner's most recent test
  (find it by the latest Attempt's `testId`). If a pool is empty, fall back to any approved question of that topic.
- A duplicate answer for the same `testId + questionId` returns 400.
- `finish` recomputes Mastery for every topic touched in that test and upserts Mastery documents.

### Learner insights
| Route | Response |
|---|---|
| `GET /api/me/gaps` | `[ { topicId, topicName, mastery, target, gap, attempts, status } ]` |
| `GET /api/me/recommendations` | `[ { step, topicId, topicName, gap, reason, modules: [ { title, type, minutes, chunkId?, url? } ] } ]` |
| `GET /api/me/progress` | `[ { topicName, diagnosticScore, latestScore, change } ]` |
| `GET /api/me/history` | `[ { testId, phase, date, correct, total, scorePct } ]` |

- `diagnosticScore` = mastery computed from the learner's FIRST diagnostic test only.
- `latestScore` = mastery computed from the learner's MOST RECENT test only.
- `reason` example: `"Weak in Sampling; required before Estimation"`.

### Admin analytics
| Route | Response |
|---|---|
| `GET /api/admin/cohort` | `[ { topicName, averageMastery, learnersBelowTarget } ]` |
| `GET /api/admin/question-stats` | `[ { questionId, stem, attempts, accuracy, avgTimeMs, mostChosenWrongIndex } ]` |

## 10. LLM usage

Helper `callLLMJson(system, user)` in `src/config/llm.js`: calls the LLM with JSON output mode, strips markdown
fences, `JSON.parse`, retries up to 2 times on invalid JSON, then throws. Process chunks sequentially with a
1 second delay.

**Topic tagging**
```
SYSTEM: You classify study text. Reply with JSON only, no markdown, no extra text.
USER:   Topics: ["Data Collection","Sampling","Descriptive Statistics","Probability","Estimation"]
        Text: <chunk text>
        Return: {"topic":"<one topic from the list>","heading":"<5 word title>"}
```

**MCQ generation**
```
SYSTEM: You write exam questions for government statistics officers. Use ONLY the given text.
        Never use outside facts. Reply with JSON only.
USER:   Text: <chunk text>
        Write 3 multiple-choice questions testing understanding, not word recall.
        Rules: exactly 4 options; exactly 1 correct; distractors plausible and based on common
        misconceptions; no "all of the above"; difficulty 1 easy, 2 medium, 3 hard.
        Return: {"questions":[{"stem":"","options":["","","",""],"correctIndex":0,
                 "explanation":"","difficulty":2}]}
```

**Validation** (give the model the chunk, stem and options, but NOT the correct answer)
```
SYSTEM: Answer using ONLY the passage. Reply with JSON only.
USER:   Passage: <chunk text>
        Question: <stem>
        Options: 0) ... 1) ... 2) ... 3) ...
        Return: {"answerIndex": <0-3>, "supported": true|false}
```
If `answerIndex === correctIndex` and `supported` is true, set status `approved`, otherwise `flagged`.

Chunking: about 400-600 words, prefer breaking at heading-like lines (short, no final period), never mid-sentence,
merge tiny leftovers into the previous chunk. If heading detection fails, split every 500 words at a sentence end.

## 11. Frontend pages

| Page | Role | Content |
|---|---|---|
| Login | public | Email/password, redirect by role |
| Upload | admin | PDF upload, chunks-per-topic table, Generate button with progress |
| ReviewQueue | admin | Tabs draft/flagged/approved/rejected; Approve, Reject, Edit; source chunk panel |
| AdminDashboard | admin | Cohort bar chart, biggest gaps, question stats table |
| Test | learner | One question per screen, progress bar, timer, feedback after answer |
| Results | learner | Bar chart mastery vs target, table with gap and status badge |
| Recommendations | learner | Ordered learning path, "Read module" modal, "Take re-test" button |
| Progress | learner | Before/after grouped bar chart, summary sentence |
| Dashboard | learner | Radar chart (mastery vs target), weak topics, next module, history |

## 12. Priority tiers (build order)

1. **Tier 1 (core loop):** auth, upload, chunking, tagging, generation, review queue, diagnostic test,
   mastery and gap, recommendations, retest, before/after.
2. **Tier 2:** validation pass, learner dashboard, admin dashboard, per-role targets, seeded demo attempts.
3. **Tier 3:** DOCX/PPTX upload, taxonomy editor, wrong-answer insight, embeddings.

Do not start a tier until the previous one is tested and committed.

## 13. Definition of done (acceptance tests)

1. Learner calling an admin route gets 403.
2. Uploading the demo PDF creates chunks and every chunk has a topic; each of the 5 topics has at least 1 chunk.
3. At least 30 approved questions exist, at least 6 per topic, all read by a human.
4. `/api/tests/start` never includes `correctIndex` or `explanation`.
5. Mastery unit test from Section 8 returns 0.667.
6. After failing Sampling on purpose, `/api/me/recommendations` lists Sampling before Estimation.
7. A retest draws more questions from weak topics than from strong ones.
8. After answering Sampling correctly in the retest, `/api/me/progress` shows a positive `change` for Sampling.
9. `/api/admin/cohort` returns numbers for all 5 topics.
10. A fresh clone with `npm install` and a valid `.env` runs both apps.

## 14. Instructions to the coding agent

- Read this whole file before writing code, and follow names and shapes exactly.
- Work only on the task in the current prompt. Do not touch unrelated files.
- After coding, start the server and test every new endpoint with curl, and show the output.
- If something in this spec is ambiguous or conflicting, ask before guessing.
