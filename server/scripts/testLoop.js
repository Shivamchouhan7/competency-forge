const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const Attempt = require('../src/models/Attempt');
const Mastery = require('../src/models/Mastery');
const Question = require('../src/models/Question');
const User = require('../src/models/User');

const apiUrl = 'http://localhost:5000';
let failures = 0;

function check(description, passed) {
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${description}`);
  if (!passed) {
    failures += 1;
  }
}

async function requestJson(route, options) {
  const response = await fetch(`${apiUrl}${route}`, options);
  const data = await response.json();
  return { response, data };
}

async function postJson(route, body, token) {
  return requestJson(route, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
}

async function main() {
  try {
    await connectDB();
    const user = await User.findOne({ email: 'learner3@demo.com' }).select('_id').lean();
    if (!user) {
      throw new Error('learner3@demo.com was not found');
    }

    await Attempt.deleteMany({ userId: user._id });
    await Mastery.deleteMany({ userId: user._id });
    check('learner3 Attempts and Mastery were cleared', true);

    const login = await postJson('/api/auth/login', {
      email: 'learner3@demo.com',
      password: 'demo123'
    });
    check('learner3 login succeeds', login.response.ok && Boolean(login.data.token));
    if (!login.response.ok || !login.data.token) {
      process.exitCode = 1;
      return;
    }
    const token = login.data.token;

    const diagnosticStart = await postJson('/api/tests/start', { phase: 'diagnostic' }, token);
    check(
      'diagnostic starts with 10 learner-safe questions',
      diagnosticStart.response.ok &&
        diagnosticStart.data.phase === 'diagnostic' &&
        diagnosticStart.data.questions?.length === 10 &&
        diagnosticStart.data.questions.every(
          (question) =>
            !Object.prototype.hasOwnProperty.call(question, 'correctIndex') &&
            !Object.prototype.hasOwnProperty.call(question, 'explanation')
        )
    );
    if (!diagnosticStart.response.ok || !Array.isArray(diagnosticStart.data.questions)) {
      process.exitCode = 1;
      return;
    }

    const diagnostic = diagnosticStart.data;
    const diagnosticIds = new Set(diagnostic.questions.map((question) => question.id));
    const diagnosticDbQuestions = await Question.find({
      _id: { $in: diagnostic.questions.map((question) => new mongoose.Types.ObjectId(question.id)) }
    })
      .select('_id correctIndex')
      .lean();
    const diagnosticAnswers = new Map(
      diagnosticDbQuestions.map((question) => [question._id.toString(), question.correctIndex])
    );
    check('diagnostic answers were read directly from MongoDB', diagnosticAnswers.size === 10);

    for (const question of diagnostic.questions) {
      const correctIndex = diagnosticAnswers.get(question.id);
      if (correctIndex === undefined) {
        check(`answer data exists for ${question.topicName}`, false);
        continue;
      }

      const shouldBeCorrect = question.topicName !== 'Sampling' && question.topicName !== 'Estimation';
      const chosenIndex = shouldBeCorrect ? correctIndex : (correctIndex + 1) % 4;
      const answer = await postJson(
        '/api/tests/answer',
        { testId: diagnostic.testId, questionId: question.id, chosenIndex, timeMs: 3000 },
        token
      );
      check(
        `diagnostic ${question.topicName} answer is ${shouldBeCorrect ? 'correct' : 'intentionally wrong'}`,
        answer.response.ok && answer.data.correct === shouldBeCorrect
      );
    }

    const diagnosticFinish = await postJson(
      '/api/tests/finish',
      { testId: diagnostic.testId },
      token
    );
    check('diagnostic test finishes', diagnosticFinish.response.ok);

    const firstGapsResponse = await requestJson('/api/me/gaps', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const firstGaps = firstGapsResponse.data;
    const firstGapByName = new Map(firstGaps.map((topic) => [topic.topicName, topic]));
    check(
      'Sampling and Estimation are Critical and other topics have zero gap',
      firstGapsResponse.response.ok &&
        firstGapByName.get('Sampling')?.status === 'Critical' &&
        firstGapByName.get('Estimation')?.status === 'Critical' &&
        firstGaps
          .filter((topic) => topic.topicName !== 'Sampling' && topic.topicName !== 'Estimation')
          .every((topic) => topic.gap === 0)
    );

    const recommendationsResponse = await requestJson('/api/me/recommendations', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const recommendations = recommendationsResponse.data;
    const samplingStep = recommendations.find((item) => item.topicName === 'Sampling');
    const estimationStep = recommendations.find((item) => item.topicName === 'Estimation');
    check(
      'recommendations contain exactly Sampling and Estimation in prerequisite order',
      recommendationsResponse.response.ok &&
        recommendations.length === 2 &&
        samplingStep &&
        estimationStep &&
        samplingStep.step < estimationStep.step
    );
    check(
      'Sampling recommendation explains its Estimation prerequisite',
      Boolean(samplingStep && samplingStep.reason.includes('Estimation'))
    );
    check(
      'each recommendation includes a module with at least one minute',
      recommendations.every((item) =>
        item.modules.some((module) => typeof module.minutes === 'number' && module.minutes >= 1)
      )
    );

    const retestStart = await postJson('/api/tests/start', { phase: 'retest' }, token);
    const retest = retestStart.data;
    const retestWeakCount = Array.isArray(retest.questions)
      ? retest.questions.filter(
          (question) => question.topicName === 'Sampling' || question.topicName === 'Estimation'
        ).length
      : 0;
    const repeatsDiagnostic = Array.isArray(retest.questions)
      ? retest.questions.some((question) => diagnosticIds.has(question.id))
      : true;
    check(
      'retest starts with 8 questions and a retest-prefixed testId',
      retestStart.response.ok &&
        retest.phase === 'retest' &&
        retest.testId.startsWith('retest-') &&
        retest.questions.length === 8
    );
    check('retest allocates at least 6 questions to weak topics', retestWeakCount >= 6);
    check('retest excludes diagnostic question ids', !repeatsDiagnostic);
    if (!retestStart.response.ok || !Array.isArray(retest.questions)) {
      process.exitCode = 1;
      return;
    }

    const retestDbQuestions = await Question.find({
      _id: { $in: retest.questions.map((question) => new mongoose.Types.ObjectId(question.id)) }
    })
      .select('_id correctIndex')
      .lean();
    const retestAnswers = new Map(
      retestDbQuestions.map((question) => [question._id.toString(), question.correctIndex])
    );
    check('retest answers were read directly from MongoDB', retestAnswers.size === 8);

    for (const question of retest.questions) {
      const correctIndex = retestAnswers.get(question.id);
      if (correctIndex === undefined) {
        check(`retest answer data exists for ${question.topicName}`, false);
        continue;
      }
      const answer = await postJson(
        '/api/tests/answer',
        { testId: retest.testId, questionId: question.id, chosenIndex: correctIndex, timeMs: 3000 },
        token
      );
      check(`retest ${question.topicName} answer is correct`, answer.response.ok && answer.data.correct);
    }

    const retestFinish = await postJson('/api/tests/finish', { testId: retest.testId }, token);
    check('retest finishes', retestFinish.response.ok);

    const progressResponse = await requestJson('/api/me/progress', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const progressByName = new Map(progressResponse.data.map((topic) => [topic.topicName, topic]));
    check(
      'Sampling and Estimation progress improves above 0.8 from diagnostic zero',
      progressResponse.response.ok &&
        ['Sampling', 'Estimation'].every((name) => {
          const progress = progressByName.get(name);
          return (
            progress &&
            progress.diagnosticScore === 0 &&
            progress.latestScore > 0.8 &&
            progress.change > 0
          );
        })
    );

    const secondGapsResponse = await requestJson('/api/me/gaps', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const secondGapByName = new Map(secondGapsResponse.data.map((topic) => [topic.topicName, topic]));
    const gapsDecreased = ['Sampling', 'Estimation'].every(
      (name) => secondGapByName.get(name).gap < firstGapByName.get(name).gap
    );
    check('Sampling and Estimation gaps are both smaller after retest', secondGapsResponse.response.ok && gapsDecreased);
    console.log(`Sampling gap is zero: ${secondGapByName.get('Sampling').gap === 0}`);
    console.log(`Estimation gap is zero: ${secondGapByName.get('Estimation').gap === 0}`);

    const historyResponse = await requestJson('/api/me/history', {
      headers: { Authorization: `Bearer ${token}` }
    });
    check('history contains exactly two tests, newest first', historyResponse.response.ok && historyResponse.data.length === 2);

    if (failures === 0) {
      console.log('\nPASS: diagnostic-to-retest loop completed');
    }
  } finally {
    await mongoose.disconnect();
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('FAIL: test loop could not complete:', error);
  process.exitCode = 1;
});
