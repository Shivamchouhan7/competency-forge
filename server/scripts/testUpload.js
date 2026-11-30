const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API = 'http://localhost:5000/api';
const PRIMARY_FILE = '__competency-forge-test-stats.pdf';
const EXPECTED_TOPIC_COUNTS = {
  'Data Collection': 4,
  Sampling: 3,
  'Descriptive Statistics': 3,
  Probability: 3,
  Estimation: 3
};

function report(name, passed, details = '') {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${details ? `: ${details}` : ''}`);
  return passed;
}

function matchesTopicCounts(actual) {
  const expectedNames = Object.keys(EXPECTED_TOPIC_COUNTS).sort();
  const actualNames = Object.keys(actual || {}).sort();
  return expectedNames.length === actualNames.length &&
    expectedNames.every((name, index) =>
      name === actualNames[index] && actual[name] === EXPECTED_TOPIC_COUNTS[name]
    );
}

function makeForm(filePath, fileName) {
  const buffer = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'application/pdf' }), fileName);
  return form;
}

async function login() {
  const response = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@demo.com', password: 'demo123' })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Login failed with HTTP ${response.status}`);
  return data.token;
}

async function uploadRequest(token, filePath, fileName, replace = false) {
  return fetch(`${API}/materials${replace ? '?replace=true' : ''}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: makeForm(filePath, fileName)
  });
}

async function upload(token, filePath, fileName, replace = false) {
  const response = await uploadRequest(token, filePath, fileName, replace);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Upload failed with HTTP ${response.status}`);
  return data;
}

async function main() {
  const token = await login();
  const primaryPath = path.resolve(__dirname, '../samples/stats.pdf');
  const primary = await upload(token, primaryPath, PRIMARY_FILE, true);
  const listResponse = await fetch(`${API}/materials/${primary.materialId}/chunks`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const chunks = await listResponse.json();
  if (!listResponse.ok) throw new Error(chunks.error || `Chunk list failed with HTTP ${listResponse.status}`);

  const countPassed = primary.chunkCount === 16 && chunks.length === 16;
  const assignedPassed = chunks.every((chunk) => chunk.status === 'assigned' && chunk.topicName) &&
    Array.isArray(primary.unassigned) &&
    primary.unassigned.length === 0;
  const sectionsPassed = chunks.length === 16 && new Set(chunks.map((chunk) => chunk.heading)).size === 16;
  const topicCounts = {};
  for (const chunk of chunks) {
    if (chunk.topicName) topicCounts[chunk.topicName] = (topicCounts[chunk.topicName] || 0) + 1;
  }
  const distributionPassed = matchesTopicCounts(topicCounts) &&
    matchesTopicCounts(primary.chunksPerTopic);
  const firstHeadingPassed = chunks[0]?.heading === 'Types of Data and Scales of Measurement';
  let success = true;
  success = report('stats.pdf produces 16 chunks', countPassed, `received ${chunks.length}`) && success;
  success = report('all stats.pdf chunks are assigned', assignedPassed) && success;
  success = report('one chunk per section', sectionsPassed) && success;
  success = report('topic distribution is 4/3/3/3/3', distributionPassed) && success;
  success = report(
    'first heading matches expected section',
    firstHeadingPassed,
    chunks[0]?.heading || 'no chunks returned'
  ) && success;

  const duplicateResponse = await uploadRequest(token, primaryPath, PRIMARY_FILE);
  const duplicateData = await duplicateResponse.json();
  const duplicatePassed = duplicateResponse.status === 409;
  success = report(
    'duplicate stats.pdf upload returns HTTP 409',
    duplicatePassed,
    duplicateData.error || `received HTTP ${duplicateResponse.status}`
  ) && success;

  const secondaryArgument = process.argv[2];
  if (!secondaryArgument) {
    console.log('INFO No second PDF argument supplied; pass a path after -- to print its chunk assignments.');
  } else {
    const secondaryPath = path.resolve(process.cwd(), secondaryArgument);
    const secondaryFileName = `__competency-forge-test-secondary-${crypto.randomUUID()}.pdf`;
    try {
      const secondary = await upload(token, secondaryPath, secondaryFileName);
      const secondaryResponse = await fetch(`${API}/materials/${secondary.materialId}/chunks`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const secondaryChunks = await secondaryResponse.json();
      if (!secondaryResponse.ok) {
        throw new Error(secondaryChunks.error || `Chunk list failed with HTTP ${secondaryResponse.status}`);
      }

      console.log('\nSecond PDF chunk headings and topic assignments:');
      for (const chunk of secondaryChunks) {
        console.log(`  ${chunk.heading}: ${chunk.topicName || 'unassigned'} (${chunk.status})`);
      }
    } catch (error) {
      console.log(`INFO Second PDF was not processed (not part of pass/fail assertions): ${error.message}`);
    }
  }

  if (!success) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`FAIL upload test: ${error.message}`);
  process.exitCode = 1;
});
