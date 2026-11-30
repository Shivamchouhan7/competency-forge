const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { execFile } = require('child_process');
const { promisify } = require('util');
const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');

const execFileAsync = promisify(execFile);
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000/api';
const testAdminEmail = `create-admin-test-${randomUUID()}@demo.com`;
const testLearnerEmail = `admin-role-test-${randomUUID()}@demo.com`;
let failures = 0;
let connected = false;
let adminEmailWasUnused = false;
let learnerEmailWasUnused = false;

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

async function main() {
  let temporaryPassword = null;
  let adminToken = null;

  try {
    await connectDB();
    connected = true;

    adminEmailWasUnused = !(await User.exists({ email: testAdminEmail }));
    learnerEmailWasUnused = !(await User.exists({ email: testLearnerEmail }));
    const emailsUnused = adminEmailWasUnused && learnerEmailWasUnused;
    check('test emails are unused', emailsUnused);
    if (!emailsUnused) return;

    try {
      const { stdout } = await execFileAsync(
        process.execPath,
        [
          path.join(__dirname, 'createAdmin.js'),
          '--name',
          'Create Admin Test',
          '--email',
          testAdminEmail
        ],
        { cwd: path.resolve(__dirname, '..') }
      );
      const lines = stdout.split(/\r?\n/);
      const passwordLines = lines.filter((line) => /^Temporary password: [A-Za-z0-9]{12}$/.test(line));
      const emailLines = lines.filter((line) => line === `Email: ${testAdminEmail}`);
      temporaryPassword = passwordLines.length === 1
        ? passwordLines[0].slice('Temporary password: '.length)
        : null;

      check(
        'createAdmin CLI succeeds and prints the requested email once',
        emailLines.length === 1
      );
      check(
        'CLI prints one 12-character password and one one-time warning',
        passwordLines.length === 1 &&
          lines.filter((line) => line === 'This password will not be shown again.').length === 1
      );
    } catch (error) {
      check('createAdmin CLI succeeds and prints the requested email once', false);
      check('CLI prints one 12-character password and one one-time warning', false);
    }

    const createdAdmin = await User.findOne({ email: testAdminEmail })
      .select('role jobRole mustChangePassword passwordHash')
      .lean();
    check(
      'CLI creates an admin with the required defaults and a hashed password',
      createdAdmin?.role === 'admin' &&
        createdAdmin?.jobRole === 'default' &&
        createdAdmin?.mustChangePassword === true &&
        Boolean(
          createdAdmin?.passwordHash &&
          temporaryPassword &&
          createdAdmin.passwordHash !== temporaryPassword &&
          await bcrypt.compare(temporaryPassword, createdAdmin.passwordHash)
        )
    );

    let loginResult = null;
    if (temporaryPassword) {
      loginResult = await requestJson('/auth/login', 'POST', {
        email: testAdminEmail,
        password: temporaryPassword
      });
      adminToken = loginResult.data?.token || null;
    }
    check(
      'new admin can log in and must change the temporary password',
      Boolean(
        loginResult?.response.ok &&
        adminToken &&
        loginResult.data?.user?.role === 'admin' &&
        loginResult.data?.user?.mustChangePassword === true
      )
    );

    if (adminToken) {
      const learnerCreation = await requestJson('/admin/users', 'POST', {
        name: 'Role Guard Test',
        email: testLearnerEmail,
        jobRole: 'default',
        role: 'admin'
      }, adminToken);
      const createdLearner = await User.findOne({ email: testLearnerEmail })
        .select('role')
        .lean();
      check(
        'admin learner-creation route ignores role=admin and only creates a learner',
        learnerCreation.response.status === 201 && createdLearner?.role === 'learner'
      );
    } else {
      check(
        'admin learner-creation route ignores role=admin and only creates a learner',
        false
      );
    }
  } catch (error) {
    console.error(`FAIL: Create-admin test could not complete: ${error.message}`);
    failures += 1;
  } finally {
    if (connected) {
      for (const [email, description, emailWasUnused] of [
        [testAdminEmail, 'temporary test admin is deleted', adminEmailWasUnused],
        [testLearnerEmail, 'role-guard test learner is deleted', learnerEmailWasUnused]
      ]) {
        try {
          const exists = emailWasUnused && Boolean(await User.exists({ email }));
          if (exists) await User.deleteOne({ email });
          check(description, !exists || !(await User.exists({ email })));
        } catch (error) {
          console.error(`FAIL: Cleanup failed for a test account: ${error.message}`);
          failures += 1;
        }
      }
      await mongoose.disconnect();
    }
  }

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
