const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const {
  DEFAULT_CHUNK_LIMIT,
  generateForChunk,
  getCandidateChunks,
  getExistingStems
} = require('../src/services/questionGenerator');

function getLimit(args) {
  const index = args.indexOf('--limit');
  if (index === -1) return DEFAULT_CHUNK_LIMIT;
  const value = Number(args[index + 1]);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('--limit must be a positive integer');
  }
  return value;
}

async function generateQuestions() {
  const limit = getLimit(process.argv.slice(2));
  let completedChunks = 0;
  let stoppedForRateLimit = false;

  try {
    await connectDB();
    const chunks = await getCandidateChunks(limit);
    const existingStems = await getExistingStems();

    for (const chunk of chunks) {
      try {
        const counts = await generateForChunk(chunk, existingStems);
        completedChunks += 1;
        console.log(
          `Chunk "${chunk.heading}": generated ${counts.generated}, validated ${counts.validated}, flagged ${counts.flagged}`
        );
      } catch (error) {
        if (error.status === 429) {
          stoppedForRateLimit = true;
          console.log(`Stopped on HTTP 429 after ${completedChunks} chunks completed.`);
          break;
        }
        throw error;
      }
    }

    if (!stoppedForRateLimit && chunks.length < limit) {
      console.log(`Only ${chunks.length} eligible chunks found for limit ${limit}.`);
    }
    if (!stoppedForRateLimit) {
      console.log(`Completed ${completedChunks} chunks.`);
    }
  } catch (error) {
    console.error(`Question generation failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

generateQuestions();
