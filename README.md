# CompetencyForge

CompetencyForge is an adaptive learning platform for students and public-service learners. Administrators upload curriculum PDFs, review generated questions, manage learner accounts, and monitor cohort performance. Learners take diagnostic tests and retests, then use their topic-level mastery and recommendations to guide further study.

## Live application

- **Frontend:** [Open CompetencyForge](https://competency-forge.vercel.app/admin/learners) (the supplied link opens the admin learner page; sign-in is required).
- **Backend:** [API service](https://competency-forge-api.onrender.com)
- **Backend health:** [Check API and database status](https://competency-forge-api.onrender.com/api/health)

Example health response (the `db` value reflects the current MongoDB connection):

```json
{"status":"ok","db":"connected"}
```

## How it works

1. **Administrators prepare the question bank.** Upload a text-based PDF (up to 15 MB). The server extracts its text, splits it into chunks, and assigns chunks to curriculum topics when it can identify a match. Unassigned chunks are excluded from shared question generation until they can be assigned.
2. **Questions are generated and reviewed.** An administrator starts question generation from the upload report. Generation uses the configured Gemini API key and processes up to three eligible chunks per click. New questions go through the review queue; only approved questions are available to learners.
3. **Learners assess their knowledge.** Learners take a diagnostic test to establish a baseline and can take retests as they study. Questions show their topic, and answers and test attempts are saved to the learner's account.
4. **The platform tracks mastery and recommends study.** Topic-level results feed the learner dashboard, progress and history views, and personalized recommendations. Administrators can review cohort mastery, topic gaps, question performance, and learner accounts.

Learner private-PDF self-practice is not part of the current learner interface; it is deferred for a later release.

## Main features

### Learners

- Dashboard with topic mastery, targets, recent activity, and areas to focus on.
- Diagnostic tests and retests, with feedback during the test.
- Results, attempt history, and diagnostic-versus-latest progress.
- A personalized learning path with readings and linked resources.
- Profile management and password change.

### Administrators

- Create and manage learner accounts.
- Upload and replace curriculum PDFs and inspect topic-tagged chunk counts.
- Generate questions from eligible material chunks.
- Review, edit, approve, or reject generated questions.
- View cohort mastery and topic gaps, plus question-performance statistics.

## Technology

- **Frontend:** React 18, Vite, React Router, Axios, Recharts, and Tailwind CSS.
- **Backend:** Node.js, Express, and Mongoose.
- **Database:** MongoDB.
- **Authentication:** JWT bearer tokens; passwords are hashed with bcryptjs.
- **PDF and question workflow:** `pdf-parse` for text extraction and the Google Gemini API for LLM-backed question generation. Topic assignment can use the optional LLM fallback.

## Project layout

```text
client/       React/Vite application
server/       Express API, Mongoose models, routes, and services
README.md     Project and setup guide
```

## Run locally

### Requirements

- Node.js 20 or newer
- A MongoDB instance and its connection URI
- A Gemini API key for LLM-backed question generation

### Configure the server

Create `server/.env` with the following values. Replace the placeholders locally; do not commit this file.

```dotenv
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/competencyforge
JWT_SECRET=replace-with-a-long-random-secret
LLM_API_KEY=replace-with-your-gemini-api-key
LLM_MODEL=gemini-3.8-flash
LLM_MIN_INTERVAL_MS=13000
LLM_TAGGING_FALLBACK=false
```

`MONGO_URI` is required to start the server. `JWT_SECRET` is required for login and authenticated requests. `LLM_API_KEY` is required for question generation. The model and request interval have defaults; set `LLM_TAGGING_FALLBACK=true` only if you want LLM-based topic assignment when automatic assignment cannot identify a topic.

Install dependencies and create an administrator account:

```powershell
cd server
npm install
npm run seed:topics
npm run create:admin -- --name "CompetencyForge Admin" --email "admin@example.com"
```

The admin command prints a temporary password once. Save it securely and use it to sign in.

Start the API in this terminal:

```powershell
npm run dev
```

The API listens on `http://localhost:5000` by default. Check it with:

```powershell
curl.exe http://localhost:5000/api/health
```

### Configure and run the frontend

In a second terminal:

```powershell
cd client
npm install
Copy-Item .env.example .env
npm run dev
```

The example client environment points to the local API at `http://localhost:5000/api`. The Vite development server prints the frontend URL (normally `http://localhost:5173`).

For a production frontend deployment, set `VITE_API_URL` to the backend API base URL, including `/api`. The deployed frontend is configured to use:

```text
https://competency-forge-api.onrender.com/api
```

## Useful commands

Run commands from the relevant project directory.

| Directory | Command | Purpose |
| --- | --- | --- |
| `client/` | `npm run dev` | Start the Vite development server |
| `client/` | `npm run build` | Create the production frontend build |
| `client/` | `npm run preview` | Preview the production build locally |
| `server/` | `npm run dev` | Start the API with Nodemon |
| `server/` | `npm start` | Start the API with Node.js |
| `server/` | `npm run seed:topics` | Seed curriculum topics |
| `server/` | `npm run seed:users` | Seed learner accounts |
| `server/` | `npm run seed:questions` | Seed questions |
| `server/` | `npm run seed:attempts` | Seed learner attempts |

Seed scripts are optional and should be used only with a database where the resulting sample data is appropriate.

## API overview

All API routes use the `/api` prefix. Protected routes require a bearer token obtained by signing in.

| Route group | Purpose |
| --- | --- |
| `GET /api/health` | Report API and MongoDB connection status |
| `/api/auth` | Login and password change |
| `/api/me` | Current learner, topic gaps, recommendations, progress, and test history |
| `/api/users` | User profile operations |
| `/api/admin` | Administrator and cohort operations |
| `/api/materials` | PDF upload, processing, and question generation |
| `/api/questions` | Question review and management |
| `/api/tests` | Start tests, submit answers, and finish tests |
| `/api/chunks` | Read learning material chunks used by recommendations |

## Deployment configuration

- The frontend is deployed at [competency-forge.vercel.app](https://competency-forge.vercel.app). Its Vercel configuration rewrites app routes to the single-page application.
- The backend is deployed at [competency-forge-api.onrender.com](https://competency-forge-api.onrender.com). Its health check is [`/api/health`](https://competency-forge-api.onrender.com/api/health).
- Set `VITE_API_URL` in the frontend deployment environment to `https://competency-forge-api.onrender.com/api`.
- Configure `MONGO_URI`, `JWT_SECRET`, and `LLM_API_KEY` in the backend deployment environment. Never put secrets in frontend variables or source control.
