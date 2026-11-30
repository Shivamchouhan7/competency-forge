const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const USAGE = 'Usage: npm run create:admin -- --name "<name>" --email "<email>"';

function parseArgs(args) {
  const values = {};
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (option !== '--name' && option !== '--email') {
      throw new Error(`Unknown argument "${option}". ${USAGE}`);
    }
    if (Object.prototype.hasOwnProperty.call(values, option)) {
      throw new Error(`Specify ${option} only once. ${USAGE}`);
    }

    const value = args[index + 1];
    if (typeof value !== 'string' || value.startsWith('--')) {
      throw new Error(`${option} is required. ${USAGE}`);
    }
    values[option] = value.trim();
    index += 1;
  }
  return values;
}

function generateTemporaryPassword() {
  let password = '';
  while (password.length < 12) {
    for (const byte of crypto.randomBytes(16)) {
      if (byte >= 248) continue;
      password += PASSWORD_CHARACTERS[byte % PASSWORD_CHARACTERS.length];
      if (password.length === 12) break;
    }
  }
  return password;
}

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const name = args['--name'];
    const email = args['--email']?.toLowerCase();

    if (!name) {
      throw new Error(`Name is required. ${USAGE}`);
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      throw new Error(`A valid email is required. ${USAGE}`);
    }

    await connectDB();
    if (await User.exists({ email })) {
      throw new Error(`A user with email "${email}" already exists.`);
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    await User.create({
      name,
      email,
      passwordHash,
      role: 'admin',
      jobRole: 'default',
      mustChangePassword: true
    });

    console.log('Admin created successfully.');
    console.log(`Email: ${email}`);
    console.log(`Temporary password: ${temporaryPassword}`);
    console.log('This password will not be shown again.');
  } catch (error) {
    if (error.code === 11000) {
      console.error('A user with this email already exists.');
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  } finally {
    try {
      await mongoose.disconnect();
    } catch (error) {
      console.error(`MongoDB disconnect failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

main();
