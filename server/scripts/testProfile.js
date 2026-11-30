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
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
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
  let learnerToken = null;
  let originalLearner = null;

  try {
    // 8. Unauthenticated requests must be rejected
    const unauthGet = await requestJson('/users/profile', 'GET');
    check('unauthenticated GET /users/profile returns 401', unauthGet.response.status === 401);

    const unauthPut = await requestJson('/users/profile', 'PUT', {
      name: 'Hacker',
      email: 'hacker@demo.com'
    });
    check('unauthenticated PUT /users/profile returns 401', unauthPut.response.status === 401);

    const invalidTokenGet = await requestJson('/users/profile', 'GET', undefined, 'invalid.token.here');
    check('invalid JWT GET /users/profile returns 401', invalidTokenGet.response.status === 401);

    // Login as admin and learner
    const [adminLogin, learnerLogin] = await Promise.all([
      login('admin@demo.com'),
      login('learner1@demo.com')
    ]);

    const adminToken = adminLogin.data?.token;
    learnerToken = learnerLogin.data?.token;

    check(
      'admin login succeeds and includes email without passwordHash',
      adminLogin.response.ok &&
        Boolean(adminToken) &&
        adminLogin.data?.user?.email === 'admin@demo.com' &&
        !Object.prototype.hasOwnProperty.call(adminLogin.data?.user || {}, 'passwordHash')
    );
    check(
      'learner login succeeds and includes email without passwordHash',
      learnerLogin.response.ok &&
        Boolean(learnerToken) &&
        learnerLogin.data?.user?.email === 'learner1@demo.com' &&
        !Object.prototype.hasOwnProperty.call(learnerLogin.data?.user || {}, 'passwordHash')
    );

    if (!adminToken || !learnerToken) {
      return;
    }

    // 1. Admin sees the Admin role
    const adminProfile = await requestJson('/users/profile', 'GET', undefined, adminToken);
    check(
      'admin profile returns admin role and omits passwordHash',
      adminProfile.response.ok &&
        adminProfile.data?.role === 'admin' &&
        adminProfile.data?.email === 'admin@demo.com' &&
        !Object.prototype.hasOwnProperty.call(adminProfile.data || {}, 'passwordHash')
    );

    // 2. Learner sees the Learner role
    const learnerProfile = await requestJson('/users/profile', 'GET', undefined, learnerToken);
    originalLearner = learnerProfile.data;
    check(
      'learner profile returns learner role and omits passwordHash',
      learnerProfile.response.ok &&
        learnerProfile.data?.role === 'learner' &&
        learnerProfile.data?.email === 'learner1@demo.com' &&
        !Object.prototype.hasOwnProperty.call(learnerProfile.data || {}, 'passwordHash')
    );

    // 3. User cannot change their role
    const roleAttempt = await requestJson(
      '/users/profile',
      'PUT',
      {
        name: originalLearner.name,
        email: originalLearner.email,
        role: 'admin'
      },
      learnerToken
    );
    const learnerAfterRoleAttempt = await requestJson('/users/profile', 'GET', undefined, learnerToken);
    check(
      'role change attempt is rejected and DB role remains learner',
      roleAttempt.response.status === 403 &&
        learnerAfterRoleAttempt.response.ok &&
        learnerAfterRoleAttempt.data?.role === 'learner'
    );

    // 7. Invalid email & empty name are rejected
    const invalidEmail = await requestJson(
      '/users/profile',
      'PUT',
      { name: originalLearner.name, email: 'not-an-email' },
      learnerToken
    );
    check('invalid email update returns 400', invalidEmail.response.status === 400);

    const emptyName = await requestJson(
      '/users/profile',
      'PUT',
      { name: '   ', email: originalLearner.email },
      learnerToken
    );
    check('empty name update returns 400', emptyName.response.status === 400);

    // 6. Duplicate email updates are rejected
    const duplicateEmail = await requestJson(
      '/users/profile',
      'PUT',
      { name: originalLearner.name, email: 'admin@demo.com' },
      learnerToken
    );
    check('duplicate email update returns 409', duplicateEmail.response.status === 409);

    // 4. User can update their name
    const updatedName = 'Learner One Updated';
    const nameUpdate = await requestJson(
      '/users/profile',
      'PUT',
      { name: `  ${updatedName}  `, email: originalLearner.email },
      learnerToken
    );
    check(
      'user can update their name (trimmed and persisted)',
      nameUpdate.response.ok &&
        nameUpdate.data?.name === updatedName &&
        nameUpdate.data?.role === 'learner'
    );

    // 5. User can update their email
    const updatedEmail = `learner1.updated.${Date.now()}@demo.com`;
    const emailUpdate = await requestJson(
      '/users/profile',
      'PUT',
      { name: updatedName, email: `  ${updatedEmail.toUpperCase()}  ` },
      learnerToken
    );
    const reloginUpdated = await login(updatedEmail);
    check(
      'user can update their email (normalized) and authenticate with new email',
      emailUpdate.response.ok &&
        emailUpdate.data?.email === updatedEmail &&
        reloginUpdated.response.ok &&
        reloginUpdated.data?.user?.name === updatedName &&
        reloginUpdated.data?.user?.email === updatedEmail
    );
  } catch (error) {
    console.error(`FAIL: Profile API test error: ${error.message}`);
    failures += 1;
  } finally {
    if (learnerToken && originalLearner?.name && originalLearner?.email) {
      const restore = await requestJson(
        '/users/profile',
        'PUT',
        { name: originalLearner.name, email: originalLearner.email },
        learnerToken
      );
      check('restored original demo learner profile', restore.response.ok);
    }
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
