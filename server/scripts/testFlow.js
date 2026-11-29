const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const Question = require('../src/models/Question');

const apiUrl = 'http://localhost:5000';
let failures = 0;

function check(description, passed) {
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${description}`);
  if (!passed) {
    failures += 1;
  }
}

async function postJson(route, body, token) {
  return fetch(`${apiUrl}${route}`, {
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

    const loginResponse = await postJson('/api/auth/login', {
      email: 'learner1@demo.com',
      password: 'demo123'
    });
    const login = await loginResponse.json();
    check('learner login succeeds', loginResponse.ok && Boolean(login.token));
    if (!loginResponse.ok || !login.token) {
      process.exitCode = 1;
      return;
    }

    const startResponse = await postJson('/api/tests/start', { phase: 'diagnostic' }, login.token);
    const test = await startResponse.json();
    check('diagnostic test starts with 10 questions', startResponse.ok && test.questions?.length === 10);
    if (!startResponse.ok || !Array.isArray(test.questions)) {
      process.exitCode = 1;
      return;
    }

    const questionsPerTopic = new Map();
    for (const question of test.questions) {
      questionsPerTopic.set(
        question.topicName,
        (questionsPerTopic.get(question.topicName) || 0) + 1
      );
    }
    check(
      'diagnostic has 2 questions for each of 5 topics',
      questionsPerTopic.size === 5 && [...questionsPerTopic.values()].every((count) => count === 2)
    );

    const containsAnswers = test.questions.some(
      (question) =>
        Object.prototype.hasOwnProperty.call(question, 'correctIndex') ||
        Object.prototype.hasOwnProperty.call(question, 'explanation')
    );
    check('test questions omit correctIndex and explanation', !containsAnswers);

    const questionIds = test.questions.map((question) => new mongoose.Types.ObjectId(question.id));
    const answerDocs = await Question.find({ _id: { $in: questionIds } })
      .select('_id correctIndex')
      .lean();
    const correctById = new Map(answerDocs.map((question) => [question._id.toString(), question.correctIndex]));
    check('correct answers loaded directly from MongoDB', correctById.size === test.questions.length);

    let duplicateAnswer = null;
    for (const question of test.questions) {
      const correctIndex = correctById.get(question.id);
      if (correctIndex === undefined) {
        check(`answer data exists for ${question.topicName}`, false);
        continue;
      }

      const isSampling = question.topicName === 'Sampling';
      const chosenIndex = isSampling ? (correctIndex + 1) % 4 : correctIndex;
      const response = await postJson(
        '/api/tests/answer',
        { testId: test.testId, questionId: question.id, chosenIndex, timeMs: 3000 },
        login.token
      );
      const answer = await response.json();
      const expectedCorrect = !isSampling;
      check(
        `answer ${question.topicName} question (${expectedCorrect ? 'correct' : 'intentionally wrong'})`,
        response.ok && answer.correct === expectedCorrect
      );

      if (!duplicateAnswer) {
        duplicateAnswer = { questionId: question.id, chosenIndex };
      }
    }

    const duplicateResponse = await postJson(
      '/api/tests/answer',
      {
        testId: test.testId,
        questionId: duplicateAnswer.questionId,
        chosenIndex: duplicateAnswer.chosenIndex,
        timeMs: 3000
      },
      login.token
    );
    check('duplicate answer is rejected with HTTP 400', duplicateResponse.status === 400);

    const finishResponse = await postJson('/api/tests/finish', { testId: test.testId }, login.token);
    const finished = await finishResponse.json();
    check('test finish succeeds with five topic summaries', finishResponse.ok && finished.summary?.length === 5);
    check(
      'summary counts only this test and reports Sampling as incorrect',
      finishResponse.ok &&
        finished.summary?.every((row) => row.total === 2) &&
        finished.summary?.find((row) => row.topicName === 'Sampling')?.correct === 0
    );

    if (finishResponse.ok && Array.isArray(finished.summary)) {
      console.log('\nTopic                 Correct  Total  Mastery');
      for (const row of finished.summary) {
        console.log(
          `${row.topicName.padEnd(22)} ${String(row.correct).padEnd(8)} ${String(row.total).padEnd(6)} ${row.mastery.toFixed(3)}`
        );
      }
    }

    if (failures === 0) {
      console.log('\nPASS: diagnostic test flow completed');
    }
  } finally {
    await mongoose.disconnect();
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('FAIL: test flow could not complete:', error);
  process.exitCode = 1;
});
