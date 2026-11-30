const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Chunk = require('../models/Chunk');
const Question = require('../models/Question');
const Topic = require('../models/Topic');

const questionsPath = path.join(__dirname, 'questions.json');

async function seedQuestions() {
  let warnings = 0;
  const countsByTopic = new Map();
  const topicsByName = new Map();
  const chunksByTopic = new Map();

  try {
    const questions = JSON.parse(fs.readFileSync(questionsPath, 'utf8'));
    if (!Array.isArray(questions)) {
      throw new Error('questions.json must contain an array');
    }

    await connectDB();

    for (const item of questions) {
      let topic = topicsByName.get(item.topic);
      if (!topic) {
        topic = await Topic.findOne({ name: item.topic }).lean();
        if (!topic) {
          throw new Error(`Topic not found: ${item.topic}`);
        }
        topicsByName.set(item.topic, topic);
      }

      const topicId = topic._id.toString();
      let chunks = chunksByTopic.get(topicId);
      if (!chunks) {
        chunks = await Chunk.find({
          topicId: topic._id,
          status: { $ne: 'unassigned' }
        }).sort({ _id: 1 }).lean();
        chunksByTopic.set(topicId, chunks);
      }

      const wantedHeading = typeof item.sectionHeading === 'string'
        ? item.sectionHeading.trim().toLowerCase()
        : '';
      let chunk = chunks.find(
        (candidate) =>
          typeof candidate.heading === 'string' &&
          candidate.heading.trim().toLowerCase() === wantedHeading
      );

      if (!chunk) {
        warnings += 1;
        console.warn(`WARNING: No matching chunk for question: ${item.stem}`);
        chunk = chunks[0];
      }

      if (!chunk) {
        throw new Error(`No chunks found for topic: ${item.topic}`);
      }

      await Question.updateOne(
        { stem: item.stem },
        {
          $set: {
            chunkId: chunk._id,
            topicId: topic._id,
            stem: item.stem,
            options: item.options,
            correctIndex: item.correctIndex,
            explanation: item.explanation,
            difficulty: item.difficulty,
            status: 'approved'
          }
        },
        { upsert: true, runValidators: true }
      );

      countsByTopic.set(item.topic, (countsByTopic.get(item.topic) || 0) + 1);
    }

    console.log('Questions per topic:');
    for (const [topicName, count] of countsByTopic) {
      console.log(`${topicName}: ${count}`);
    }
    console.log(`Warnings: ${warnings}`);
  } catch (error) {
    console.error('Question seeding failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedQuestions();
