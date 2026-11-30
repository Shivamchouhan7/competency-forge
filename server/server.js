require('dotenv').config();
require('dns').setServers(['8.8.8.8', '1.1.1.1']);
const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/me', require('./src/routes/me'));
app.use('/api/users', require('./src/routes/users'));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/materials', require('./src/routes/materials'));
app.use('/api/tests', require('./src/routes/tests'));
app.use('/api/questions', require('./src/routes/questions'));
app.use('/api/chunks', require('./src/routes/chunks'));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

connectDB().catch((error) => {
  console.error('MongoDB connection failed:', error);
});

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
