const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const { randomUUID, randomBytes } = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000/api';
const testEmail = `account-test-${randomUUID()}@demo.com`;
let failures = 0;
let connected = false;

function check(description, passed) {
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${description}`);
  if (!passed) failures += 1;
}

async function requestJson(route, method, body, token) {
  const response = await fetch(`${API_BASE_URL}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { response, data };
}

async function login(email, password) {
  return requestJson('/auth/login', 'POST', { email, password });
}

async function main() {
  try {
    await connectDB();
    connected = true;

    const adminLogin = await login('admin@demo.com', 'demo123');
    const adminToken = adminLogin.data?.token;
    const adminId = adminLogin.data?.user?.id;
    check('admin login succeeds', adminLogin.response.ok && Boolean(adminToken && adminId));

    let temporaryPassword = null;
    if (adminToken) {
      const [emptyName, invalidEmail, invalidJobRole] = await Promise.all([
        requestJson('/admin/users', 'POST', {
          name: ' ',
          email: `empty-name-${randomUUID()}@demo.com`,
          jobRole: 'default'
        }, adminToken),
        requestJson('/admin/users', 'POST', {
          name: 'Invalid Email',
          email: 'not-an-email',
          jobRole: 'default'
        }, adminToken),
        requestJson('/admin/users', 'POST', {
          name: 'Invalid Role',
          email: `invalid-role-${randomUUID()}@demo.com`,
          jobRole: 'manager'
        }, adminToken)
      ]);
      check('empty name is rejected with HTTP 400', emptyName.response.status === 400);
      check('invalid email is rejected with HTTP 400', invalidEmail.response.status === 400);
      check('unsupported jobRole is rejected with HTTP 400', invalidJobRole.response.status === 400);

      const create = await requestJson('/admin/users', 'POST', {
        name: 'Temporary Account Test',
        email: testEmail,
        jobRole: 'analyst',
        role: 'admin'
      }, adminToken);
      temporaryPassword = create.data?.temporaryPassword || null;
      check('admin-issued learner creation returns HTTP 201', create.response.status === 201);
      check(
        'create response contains only the requested account fields',
        create.response.status === 201 &&
          JSON.stringify(Object.keys(create.data || {}).sort()) ===
            JSON.stringify(['email', 'id', 'jobRole', 'name', 'temporaryPassword'].sort())
      );
      check(
        'temporary password is 12 alphanumeric characters',
        typeof temporaryPassword === 'string' && /^[A-Za-z0-9]{12}$/.test(temporaryPassword)
      );

      const learner = await User.findOne({ email: testEmail })
        .select('role coordinatorId mustChangePassword passwordHash')
        .lean();
      check('created account role is learner', learner?.role === 'learner');
      check(
        'created learner coordinator is the logged-in admin',
        learner?.coordinatorId?.toString() === adminId
      );
      check('created learner must change password', learner?.mustChangePassword === true);
      check(
        'temporary password is stored as a hash',
        Boolean(
          learner?.passwordHash &&
          temporaryPassword &&
          learner.passwordHash !== temporaryPassword &&
          await bcrypt.compare(temporaryPassword, learner.passwordHash)
        )
      );
      const duplicate = await requestJson('/admin/users', 'POST', {
        name: 'Duplicate Account',
        email: testEmail,
        jobRole: 'default'
      }, adminToken);
      check('duplicate email is rejected with HTTP 409', duplicate.response.status === 409);

      if (temporaryPassword) {
        const temporaryLogin = await login(testEmail, temporaryPassword);
        const learnerToken = temporaryLogin.data?.token;
        check(
          'temporary-password login succeeds and requires a password change',
          temporaryLogin.response.ok &&
            Boolean(learnerToken) &&
            temporaryLogin.data?.user?.mustChangePassword === true
        );

        if (learnerToken) {
          const newPassword = randomBytes(16).toString('hex');
          const incorrectCurrentPassword = await requestJson('/auth/change-password', 'POST', {
            currentPassword: 'incorrect-current-password',
            newPassword
          }, learnerToken);
          check(
            'incorrect current password is rejected with HTTP 401',
            incorrectCurrentPassword.response.status === 401
          );
          const shortNewPassword = await requestJson('/auth/change-password', 'POST', {
            currentPassword: temporaryPassword,
            newPassword: 'short'
          }, learnerToken);
          check(
            'new password shorter than 8 characters is rejected with HTTP 400',
            shortNewPassword.response.status === 400
          );

          const change = await requestJson('/auth/change-password', 'POST', {
            currentPassword: temporaryPassword,
            newPassword
          }, learnerToken);
          check('authenticated password change succeeds', change.response.ok && change.data?.changed === true);

          const newLogin = await login(testEmail, newPassword);
          check(
            'new-password login clears mustChangePassword',
            newLogin.response.ok && newLogin.data?.user?.mustChangePassword === false
          );
        } else {
          check('incorrect current password is rejected with HTTP 401', false);
          check('new password shorter than 8 characters is rejected with HTTP 400', false);
          check('authenticated password change succeeds', false);
          check('new-password login clears mustChangePassword', false);
        }
      } else {
        check('temporary-password login succeeds and requires a password change', false);
        check('incorrect current password is rejected with HTTP 401', false);
        check('new password shorter than 8 characters is rejected with HTTP 400', false);
        check('authenticated password change succeeds', false);
        check('new-password login clears mustChangePassword', false);
      }
    } else {
      check('admin-issued learner creation returns HTTP 201', false);
      check('empty name is rejected with HTTP 400', false);
      check('invalid email is rejected with HTTP 400', false);
      check('unsupported jobRole is rejected with HTTP 400', false);
      check('create response contains only the requested account fields', false);
      check('temporary password is 12 alphanumeric characters', false);
      check('created account role is learner', false);
      check('created learner coordinator is the logged-in admin', false);
      check('created learner must change password', false);
      check('temporary password is stored as a hash', false);
      check('duplicate email is rejected with HTTP 409', false);
      check('temporary-password login succeeds and requires a password change', false);
      check('incorrect current password is rejected with HTTP 401', false);
      check('new password shorter than 8 characters is rejected with HTTP 400', false);
      check('authenticated password change succeeds', false);
      check('new-password login clears mustChangePassword', false);
    }

    const learnerLogin = await login('learner1@demo.com', 'demo123');
    const learnerToken = learnerLogin.data?.token;
    check('learner login succeeds', learnerLogin.response.ok && Boolean(learnerToken));
    if (learnerToken) {
      const forbidden = await requestJson('/admin/users', 'POST', {
        name: 'Forbidden Account',
        email: `forbidden-${randomUUID()}@demo.com`,
        jobRole: 'default'
      }, learnerToken);
      check('learner receives HTTP 403 creating an account', forbidden.response.status === 403);
    } else {
      check('learner receives HTTP 403 creating an account', false);
    }
  } catch (error) {
    console.error(`FAIL: Account API test could not complete: ${error.message}`);
    failures += 1;
  } finally {
    if (connected) {
      try {
        await User.deleteOne({ email: testEmail });
        check('temporary test learner is deleted', !(await User.exists({ email: testEmail })));
      } catch (error) {
        console.error(`FAIL: Temporary learner cleanup failed: ${error.message}`);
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
