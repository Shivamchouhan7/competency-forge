const { randomBytes } = require('crypto');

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
  try {
    const [adminLogin, learnerLogin] = await Promise.all([
      login('admin@demo.com'),
      login('learner1@demo.com')
    ]);
    const adminToken = adminLogin.data?.token;
    const learnerToken = learnerLogin.data?.token;
    check('admin login succeeds', adminLogin.response.ok && Boolean(adminToken));
    check('learner login succeeds', learnerLogin.response.ok && Boolean(learnerToken));

    const unauthenticated = await requestJson('/materials/invalid-id/generate', 'POST');
    check('unauthenticated generation request returns HTTP 401', unauthenticated.response.status === 401);

    if (adminToken) {
      const invalidId = await requestJson('/materials/invalid-id/generate', 'POST', undefined, adminToken);
      check('admin request with invalid material id returns HTTP 400', invalidId.response.status === 400);
    } else {
      check('admin request with invalid material id returns HTTP 400', false);
    }

    if (learnerToken) {
      const forbidden = await requestJson(
        '/materials/507f1f77bcf86cd799439011/generate',
        'POST',
        undefined,
        learnerToken
      );
      check('learner generation request returns HTTP 403', forbidden.response.status === 403);
    } else {
      check('learner generation request returns HTTP 403', false);
    }

    if (adminToken) {
      let missingMaterialId = null;
      for (let attempt = 0; attempt < 3 && !missingMaterialId; attempt += 1) {
        const candidateId = randomBytes(12).toString('hex');
        const lookup = await requestJson(`/materials/${candidateId}/chunks`, 'GET', undefined, adminToken);
        if (lookup.response.status === 404) missingMaterialId = candidateId;
      }

      if (missingMaterialId) {
        const missing = await requestJson(
          `/materials/${missingMaterialId}/generate`,
          'POST',
          undefined,
          adminToken
        );
        check('admin request for a missing material returns HTTP 404', missing.response.status === 404);
      } else {
        check('admin request for a missing material returns HTTP 404', false);
      }
    } else {
      check('admin request for a missing material returns HTTP 404', false);
    }
  } catch (error) {
    console.error(`FAIL: Material generation API test could not complete: ${error.message}`);
    failures += 1;
  }

  if (failures > 0) process.exitCode = 1;
}

main();
