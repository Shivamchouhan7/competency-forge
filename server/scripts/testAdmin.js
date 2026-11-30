const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000/api';
const EXPECTED_TOPICS = [
  'Data Collection',
  'Sampling',
  'Descriptive Statistics',
  'Probability',
  'Estimation'
];
let failures = 0;

function check(description, passed) {
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${description}`);
  if (!passed) failures += 1;
}

async function requestJson(route, method, body, token) {
  const response = await fetch(`${API_BASE_URL}${route}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { response, data };
}

async function login(email) {
  return requestJson('/auth/login', 'POST', { email, password: 'demo123' });
}

async function main() {
  try {
    const [adminLogin, learnerLogin] = await Promise.all([
      login('admin@demo.com'),
      login('learner1@demo.com')
    ]);
    const adminToken = adminLogin.data?.token;
    const learnerToken = learnerLogin.data?.token;
    check('admin login succeeds', adminLogin.response.ok && Boolean(adminToken));
    check('learner login succeeds', learnerLogin.response.ok && Boolean(learnerToken));

    if (adminToken) {
      const [cohort, stats, approved] = await Promise.all([
        requestJson('/admin/cohort', 'GET', null, adminToken),
        requestJson('/admin/question-stats', 'GET', null, adminToken),
        requestJson('/questions?status=approved', 'GET', null, adminToken)
      ]);
      const cohortTopics = Array.isArray(cohort.data) ? cohort.data : [];
      check(
        'cohort endpoint covers all 5 topics',
        cohort.response.ok &&
          EXPECTED_TOPICS.every((name) => cohortTopics.some((topic) => topic.topicName === name))
      );
      check(
        'cohort includes mastery, target, gap, and learner counts',
        cohort.response.ok &&
          cohortTopics.length === 5 &&
          cohortTopics.every((topic) =>
            ['averageMastery', 'averageTarget', 'averageGap', 'learnersBelowTarget', 'learnersAttempted']
              .every((field) => typeof topic[field] === 'number')
          )
      );

      const questionStats = Array.isArray(stats.data) ? stats.data : [];
      const approvedQuestions = Array.isArray(approved.data) ? approved.data : [];
      const statIds = new Set(questionStats.map((item) => item.questionId));
      check(
        'question statistics cover every approved question',
        stats.response.ok && approved.response.ok &&
          questionStats.length === approvedQuestions.length &&
          approvedQuestions.every((question) => statIds.has(String(question._id)))
      );
      check(
        'question statistics cover all 5 topics',
        stats.response.ok &&
          EXPECTED_TOPICS.every((name) => questionStats.some((item) => item.topicName === name))
      );

      if (learnerToken) {
        const [learnerCohort, learnerStats] = await Promise.all([
          requestJson('/admin/cohort', 'GET', null, learnerToken),
          requestJson('/admin/question-stats', 'GET', null, learnerToken)
        ]);
        check(
          'learner receives HTTP 403 from both admin endpoints',
          learnerCohort.response.status === 403 && learnerStats.response.status === 403
        );
      } else {
        check('learner receives HTTP 403 from both admin endpoints', false);
      }
    } else {
      check('cohort endpoint covers all 5 topics', false);
      check('cohort includes mastery, target, gap, and learner counts', false);
      check('question statistics cover every approved question', false);
      check('question statistics cover all 5 topics', false);
      check('learner receives HTTP 403 from both admin endpoints', false);
    }
  } catch (error) {
    console.error(`FAIL: Admin API test could not complete: ${error.message}`);
    failures += 1;
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
