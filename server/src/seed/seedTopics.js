const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dns').setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Topic = require('../models/Topic');

// Topics from SPEC.md Section 6 with order and prerequisite topic names
const topics = [
  { name: 'Data Collection', prerequisites: [], order: 1 },
  { name: 'Sampling', prerequisites: ['Data Collection'], order: 2 },
  { name: 'Descriptive Statistics', prerequisites: [], order: 3 },
  { name: 'Probability', prerequisites: ['Descriptive Statistics'], order: 4 },
  { name: 'Estimation', prerequisites: ['Sampling', 'Probability'], order: 5 }
];

async function seedTopics() {
  try {
    await connectDB();

    // Step 1: Upsert topics by name so every topic exists and has an ObjectId
    for (const topic of topics) {
      await Topic.updateOne(
        { name: topic.name },
        {
          $set: { name: topic.name, order: topic.order },
          $setOnInsert: { prerequisites: [] }
        },
        { upsert: true, runValidators: true }
      );
    }

    // Step 2: Fetch all topics to map topic names to their ObjectIds
    const savedTopics = await Topic.find({ name: { $in: topics.map(({ name }) => name) } })
      .select('_id name')
      .lean();
    const topicIds = new Map(savedTopics.map((topic) => [topic.name, topic._id]));

    // Step 3: Update each topic with resolved prerequisite ObjectIds
    for (const topic of topics) {
      const prerequisites = topic.prerequisites.map((name) => {
        const prerequisiteId = topicIds.get(name);
        if (!prerequisiteId) {
          throw new Error(`Prerequisite topic not found: ${name}`);
        }
        return prerequisiteId;
      });

      await Topic.updateOne(
        { name: topic.name },
        { $set: { order: topic.order, prerequisites } },
        { runValidators: true }
      );
    }

    console.log(`Seeded ${topics.length} topics successfully.`);
  } catch (error) {
    console.error('Topic seeding failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedTopics();
