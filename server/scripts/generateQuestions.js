const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const { callLLMJson } = require('../src/config/llm');
const Chunk = require('../src/models/Chunk');
const Question = require('../src/models/Question');
const Topic = require('../src/models/Topic');

const GENERATION_SYSTEM = `You write exam questions for government statistics officers. Use ONLY the given text. Never use outside facts.Each question must stand alone: never write "the text", "the passage", "the rules provided", "as described" or
"according to". Reply with JSON only.`;
const VALIDATION_SYSTEM = `Answer using ONLY the passage.Every answer option must use terms or concepts that appear in the passage. Write the explanation
without referring to "the text". Reply with JSON only.`;

function getLimit(args) {
  const index = args.indexOf('--limit');
  if (index === -1) return 3;
  const value = Number(args[index + 1]);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('--limit must be a positive integer');
  }
  return value;
}

function normalizeStem(stem) {
  return stem.trim().toLocaleLowerCase();
}

function validQuestion(question, existingStems, generatedStems) {
  if (!question || typeof question.stem !== 'string' || !question.stem.trim()) return false;
  if (!Array.isArray(question.options) || question.options.length !== 4) return false;
  if (question.options.some((option) => typeof option !== 'string' || !option.trim())) return false;

  const normalizedOptions = question.options.map((option) => option.trim().toLocaleLowerCase());
  if (new Set(normalizedOptions).size !== 4) return false;
  if (!Number.isInteger(question.correctIndex) || question.correctIndex < 0 || question.correctIndex > 3) return false;
  if (!Number.isInteger(question.difficulty) || question.difficulty < 1 || question.difficulty > 3) return false;

  const normalized = normalizeStem(question.stem);
  if (existingStems.has(normalized) || generatedStems.has(normalized)) return false;
  generatedStems.add(normalized);
  return true;
}

function selectRoundRobin(buckets, limit) {
  const selected = [];
  let hasMore = true;

  while (selected.length < limit && hasMore) {
    hasMore = false;
    for (const bucket of buckets) {
      if (bucket.index < bucket.chunks.length) {
        selected.push(bucket.chunks[bucket.index]);
        bucket.index += 1;
        hasMore = true;
        if (selected.length === limit) break;
      }
    }
  }

  return selected;
}

async function getCandidateChunks(limit) {
  const topics = await Topic.find().sort({ order: 1, name: 1 }).lean();
  const skippedChunkIds = new Set(
    (await Question.distinct('chunkId', { status: { $in: ['draft', 'flagged'] } }))
      .filter(Boolean)
      .map((id) => id.toString())
  );
  const buckets = [];

  for (const topic of topics) {
    const chunks = await Chunk.find({
      topicId: topic._id,
      status: { $ne: 'unassigned' }
    }).sort({ _id: 1 }).lean();
    const candidates = chunks.filter((chunk) => !skippedChunkIds.has(chunk._id.toString()));
    if (candidates.length) buckets.push({ chunks: candidates, index: 0 });
  }

  return selectRoundRobin(buckets, limit);
}

async function generateForChunk(chunk, existingStems) {
  const generated = await callLLMJson(
    GENERATION_SYSTEM,
    `Text: ${chunk.text}\nWrite 4 multiple-choice questions testing understanding, not word recall.\nRules: exactly 4 options; exactly 1 correct; distractors plausible and based on common misconceptions; no "all of the above"; difficulty 1 easy, 2 medium, 3 hard.\nReturn: {"questions":[{"stem":"","options":["","","",""],"correctIndex":0,"explanation":"","difficulty":2}]}
    `
  );

  if (!Array.isArray(generated.questions)) {
    throw new Error(`Generation response for "${chunk.heading}" has no questions array`);
  }

  const generatedStems = new Set();
  const keptQuestions = generated.questions.filter((question) => validQuestion(question, existingStems, generatedStems));
  if (!keptQuestions.length) {
    return { generated: 0, validated: 0, flagged: 0 };
  }

  const validationQuestions = keptQuestions.map((question, index) => ({
    index,
    stem: question.stem,
    options: question.options
  }));
  const validation = await callLLMJson(
    VALIDATION_SYSTEM,
    `Passage: ${chunk.text}\nQuestions: ${JSON.stringify(validationQuestions)}\nReturn: {"answers":[{"index":0,"answerIndex":0,"supported":true}]}`
  );
  const answers = Array.isArray(validation.answers) ? validation.answers : [];
  const answersByIndex = new Map(answers.map((answer) => [answer.index, answer]));
  let flagged = 0;

  for (let index = 0; index < keptQuestions.length; index += 1) {
    const question = keptQuestions[index];
    const answer = answersByIndex.get(index);
    const isDraft = answer?.answerIndex === question.correctIndex && answer?.supported === true;
    const status = isDraft ? 'draft' : 'flagged';
    await Question.create({
      chunkId: chunk._id,
      topicId: chunk.topicId,
      stem: question.stem.trim(),
      options: question.options.map((option) => option.trim()),
      correctIndex: question.correctIndex,
      explanation: typeof question.explanation === 'string' ? question.explanation : '',
      difficulty: question.difficulty,
      status
    });
    existingStems.add(normalizeStem(question.stem));
    if (!isDraft) flagged += 1;
  }

  return {
    generated: keptQuestions.length,
    validated: keptQuestions.length,
    flagged
  };
}

async function generateQuestions() {
  const limit = getLimit(process.argv.slice(2));
  let completedChunks = 0;
  let stoppedForRateLimit = false;

  try {
    await connectDB();
    const chunks = await getCandidateChunks(limit);
    const existingQuestions = await Question.find({}, { stem: 1 }).lean();
    const existingStems = new Set(
      existingQuestions
        .filter((question) => typeof question.stem === 'string')
        .map((question) => normalizeStem(question.stem))
    );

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
