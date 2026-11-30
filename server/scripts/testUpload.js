const fs = require('fs');
const path = require('path');

const API = 'http://localhost:5000/api';
const PRIMARY_FILE = '__competency-forge-test-primary.pdf';
const SECONDARY_FILE = '__competency-forge-test-secondary.pdf';

function report(name, passed, details = '') {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${details ? `: ${details}` : ''}`);
  return passed;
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

async function upload(token, filePath, fileName) {
  const response = await fetch(`${API}/materials?replace=true`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: makeForm(filePath, fileName)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Upload failed with HTTP ${response.status}`);
  return data;
}

async function main() {
  const token = await login();
  const primaryPath = path.resolve(__dirname, '../samples/stats.pdf');
  const primary = await upload(token, primaryPath, PRIMARY_FILE);
  const listResponse = await fetch(`${API}/materials/${primary.materialId}/chunks`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const chunks = await listResponse.json();
  if (!listResponse.ok) throw new Error(chunks.error || `Chunk list failed with HTTP ${listResponse.status}`);

  const countPassed = primary.chunkCount === 16 && chunks.length === 16;
  const assignedPassed = chunks.every((chunk) => chunk.status === 'assigned' && chunk.topicName);
  const sectionsPassed = chunks.length === 16 && new Set(chunks.map((chunk) => chunk.heading)).size === 16;
  let success = true;
  success = report('stats.pdf produces 16 chunks', countPassed, `received ${chunks.length}`) && success;
  success = report('all stats.pdf chunks are assigned', assignedPassed) && success;
  success = report('one chunk per section', sectionsPassed) && success;

  const secondaryArgument = process.argv[2];
  if (!secondaryArgument) {
    console.log('INFO No second PDF argument supplied; pass a path after -- to print its chunk assignments.');
  } else {
    const secondaryPath = path.resolve(process.cwd(), secondaryArgument);
    try {
      const secondary = await upload(token, secondaryPath, SECONDARY_FILE);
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
