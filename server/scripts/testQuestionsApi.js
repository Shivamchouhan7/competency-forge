const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000/api';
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
      const list = await requestJson('/questions?status=approved', 'GET', null, adminToken);
      const questions = Array.isArray(list.data) ? list.data : [];
      check('admin lists at least 32 approved questions', list.response.ok && questions.length >= 32);
      check(
        'listed questions include topic and chunk details',
        list.response.ok && questions.length > 0 &&
          questions.every((question) =>
            Object.prototype.hasOwnProperty.call(question, 'topicName') &&
            Object.prototype.hasOwnProperty.call(question, 'chunkHeading') &&
            Object.prototype.hasOwnProperty.call(question, 'chunkText')
          )
      );

      const question = questions[0];
      if (question?._id) {
        const originalExplanation = typeof question.explanation === 'string' ? question.explanation : '';
        const changedExplanation = `${originalExplanation} [API test update]`;
        const update = await requestJson(
          `/questions/${question._id}`,
          'PATCH',
          { explanation: changedExplanation },
          adminToken
        );
        const updatePassed = update.response.ok && update.data?.explanation === changedExplanation;
        check('admin can patch a question explanation', updatePassed);

        if (updatePassed) {
          const restore = await requestJson(
            `/questions/${question._id}`,
            'PATCH',
            { explanation: originalExplanation },
            adminToken
          );
          check(
            'original explanation is restored',
            restore.response.ok && restore.data?.explanation === originalExplanation
          );
        } else {
          check('original explanation is restored', false);
        }

        const invalidOptions = await requestJson(
          `/questions/${question._id}`,
          'PATCH',
          { options: ['one', 'two', 'three'] },
          adminToken
        );
        check('PATCH with three options returns HTTP 400', invalidOptions.response.status === 400);
      } else {
        check('admin can patch a question explanation', false);
        check('original explanation is restored', false);
        check('PATCH with three options returns HTTP 400', false);
      }

      const invalidStatus = await requestJson('/questions?status=invalid', 'GET', null, adminToken);
      check('invalid question-list status returns HTTP 400', invalidStatus.response.status === 400);
    } else {
      check('admin lists at least 32 approved questions', false);
      check('listed questions include topic and chunk details', false);
      check('admin can patch a question explanation', false);
      check('original explanation is restored', false);
      check('PATCH with three options returns HTTP 400', false);
      check('invalid question-list status returns HTTP 400', false);
    }

    if (learnerToken) {
      const learnerRequest = await requestJson('/questions?status=approved', 'GET', null, learnerToken);
      check('learner receives HTTP 403 for question administration', learnerRequest.response.status === 403);
    } else {
      check('learner receives HTTP 403 for question administration', false);
    }
  } catch (error) {
    console.error(`FAIL: Questions API test could not complete: ${error.message}`);
    failures += 1;
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
