const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const Attempt = require('../src/models/Attempt');
const Mastery = require('../src/models/Mastery');
const Question = require('../src/models/Question');
const User = require('../src/models/User');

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
  let connected = false;
  let testAdminId = null;
  let testLearnerId = null;

  try {
    await connectDB();
    connected = true;
    check('users collection has exactly 4 documents before test admin creation', await User.countDocuments() === 4);

    const [adminLogin, learnerLogin] = await Promise.all([
      login('admin@demo.com'),
      login('learner1@demo.com')
    ]);
    const adminToken = adminLogin.data?.token;
    const learnerToken = learnerLogin.data?.token;
    check('admin login succeeds', adminLogin.response.ok && Boolean(adminToken));
    check('learner login succeeds', learnerLogin.response.ok && Boolean(learnerToken));

    if (adminToken) {
      const [cohort, stats, approved, learners] = await Promise.all([
        requestJson('/admin/cohort', 'GET', null, adminToken),
        requestJson('/admin/question-stats', 'GET', null, adminToken),
        requestJson('/questions?status=approved', 'GET', null, adminToken),
        requestJson('/admin/learners', 'GET', null, adminToken)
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
      check(
        'admin sees exactly 3 linked learners',
        learners.response.ok && Array.isArray(learners.data) && learners.data.length === 3
      );
      check(
        'each learner mastery summary covers all 5 topics',
        learners.response.ok &&
          Array.isArray(learners.data) &&
          learners.data.every((learner) =>
            Array.isArray(learner.masterySummary) &&
            learner.masterySummary.length === EXPECTED_TOPICS.length &&
            EXPECTED_TOPICS.every((name) =>
              learner.masterySummary.some((item) => item.topicName === name)
            )
          )
      );

      if (learnerToken) {
        const [learnerCohort, learnerStats, learnerList] = await Promise.all([
          requestJson('/admin/cohort', 'GET', null, learnerToken),
          requestJson('/admin/question-stats', 'GET', null, learnerToken),
          requestJson('/admin/learners', 'GET', null, learnerToken)
        ]);
        check(
          'learner receives HTTP 403 from both admin analytics endpoints',
          learnerCohort.response.status === 403 && learnerStats.response.status === 403
        );
        check('learner receives HTTP 403 from admin learner list', learnerList.response.status === 403);
      } else {
        check('learner receives HTTP 403 from both admin analytics endpoints', false);
        check('learner receives HTTP 403 from admin learner list', false);
      }
    } else {
      check('cohort endpoint covers all 5 topics', false);
      check('cohort includes mastery, target, gap, and learner counts', false);
      check('question statistics cover every approved question', false);
      check('question statistics cover all 5 topics', false);
      check('admin sees exactly 3 linked learners', false);
      check('each learner mastery summary covers all 5 topics', false);
      check('learner receives HTTP 403 from both admin analytics endpoints', false);
      check('learner receives HTTP 403 from admin learner list', false);
    }

    const testAdminEmail = `admin-test-${randomUUID()}@demo.com`;
    const passwordHash = await bcrypt.hash('demo123', 10);
    const testAdmin = await User.create({
      name: 'Temporary Test Admin',
      email: testAdminEmail,
      passwordHash,
      role: 'admin',
      jobRole: 'default'
    });
    testAdminId = testAdmin._id;

    const secondAdminLogin = await login(testAdminEmail);
    const secondAdminToken = secondAdminLogin.data?.token;
    check('second admin login succeeds', secondAdminLogin.response.ok && Boolean(secondAdminToken));

    if (secondAdminToken) {
      const [learners, cohort] = await Promise.all([
        requestJson('/admin/learners', 'GET', null, secondAdminToken),
        requestJson('/admin/cohort', 'GET', null, secondAdminToken)
      ]);
      const secondAdminCohort = Array.isArray(cohort.data) ? cohort.data : [];
      check(
        'second admin sees 0 learners',
        learners.response.ok && Array.isArray(learners.data) && learners.data.length === 0
      );
      check(
        'second admin cohort has 0 learners attempted for every topic',
        cohort.response.ok &&
          secondAdminCohort.length === EXPECTED_TOPICS.length &&
          secondAdminCohort.every((topic) => topic.learnersAttempted === 0)
      );
    } else {
      check('second admin sees 0 learners', false);
      check('second admin cohort has 0 learners attempted for every topic', false);
    }

    let deletionLearnerCreated = false;
    if (adminToken) {
      const email = `delete-learner-test-${randomUUID()}@demo.com`;
      const learnerCreation = await requestJson('/admin/users', 'POST', {
        name: 'Temporary Deletion Test Learner',
        email,
        jobRole: 'default'
      }, adminToken);
      testLearnerId = learnerCreation.data?.id || null;
      deletionLearnerCreated = learnerCreation.response.status === 201 && Boolean(testLearnerId);
      check('admin creates a temporary learner for deletion tests', deletionLearnerCreated);
    } else {
      check('admin creates a temporary learner for deletion tests', false);
    }

    let deletionRecordsCreated = false;
    if (deletionLearnerCreated) {
      const question = await Question.findOne({ status: 'approved' })
        .select('_id topicId correctIndex')
        .lean();
      if (question) {
        await Promise.all([
          Attempt.create({
            userId: testLearnerId,
            questionId: question._id,
            topicId: question.topicId,
            testId: `diagnostic-${randomUUID()}`,
            phase: 'diagnostic',
            chosenIndex: question.correctIndex,
            correct: true,
            timeMs: 1200
          }),
          Mastery.create({
            userId: testLearnerId,
            topicId: question.topicId,
            score: 1,
            attempts: 1
          })
        ]);
        deletionRecordsCreated = true;
      }
    }
    check('temporary learner has attempt and mastery records to cascade-delete', deletionRecordsCreated);

    if (learnerToken && testLearnerId) {
      const learnerDelete = await requestJson(
        `/admin/users/${testLearnerId}`,
        'DELETE',
        null,
        learnerToken
      );
      check('learner receives HTTP 403 when deleting a learner', learnerDelete.response.status === 403);
    } else {
      check('learner receives HTTP 403 when deleting a learner', false);
    }

    if (secondAdminToken && testLearnerId) {
      const otherAdminDelete = await requestJson(
        `/admin/users/${testLearnerId}`,
        'DELETE',
        null,
        secondAdminToken
      );
      check(
        'another admin cannot delete a learner outside their cohort',
        otherAdminDelete.response.status === 404 &&
          Boolean(await User.exists({ _id: testLearnerId }))
      );
    } else {
      check('another admin cannot delete a learner outside their cohort', false);
    }

    if (adminToken && testLearnerId) {
      const deletion = await requestJson(
        `/admin/users/${testLearnerId}`,
        'DELETE',
        null,
        adminToken
      );
      const [learnerExists, remainingAttempts, remainingMastery] = await Promise.all([
        User.exists({ _id: testLearnerId }),
        Attempt.countDocuments({ userId: testLearnerId }),
        Mastery.countDocuments({ userId: testLearnerId })
      ]);
      check(
        'admin deletes their learner and all attempt/mastery records',
        deletion.response.ok &&
          deletion.data?.deleted === true &&
          !learnerExists &&
          remainingAttempts === 0 &&
          remainingMastery === 0
      );
    } else {
      check('admin deletes their learner and all attempt/mastery records', false);
    }
  } catch (error) {
    console.error(`FAIL: Admin API test could not complete: ${error.message}`);
    failures += 1;
  } finally {
    if (connected) {
      try {
        if (testLearnerId) {
          await Attempt.deleteMany({ userId: testLearnerId });
          await Mastery.deleteMany({ userId: testLearnerId });
          await User.deleteOne({ _id: testLearnerId });
          check('temporary deletion-test learner cleanup is complete', !(await User.exists({ _id: testLearnerId })));
        }
        if (testAdminId) {
          const deletion = await User.deleteOne({ _id: testAdminId });
          check('temporary test admin is deleted', deletion.deletedCount === 1);
        }
        check(
          'users collection has exactly 4 documents after test cleanup',
          await User.countDocuments() === 4
        );
      } catch (error) {
        console.error(`FAIL: Temporary admin cleanup failed: ${error.message}`);
        failures += 1;
      }
      await mongoose.disconnect();
    }
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
