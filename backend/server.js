const express = require('express');
const cors = require('cors');
const db = require('./db');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes); 
const groupRoutes = require('./routes/groups');
app.use('/api/groups', groupRoutes);
const expenseRoutes = require('./routes/expenses');
app.use('/api/expenses', expenseRoutes);
const balanceRoutes = require('./routes/balances');
app.use('/api/balances', balanceRoutes);

// Basic test route
app.get('/', (req, res) => {
  res.send('Expense Splitter API is running!');
});

// Test database connection
app.get('/api/test-db', async (req, res) => {
  try {
    const [rows] = await db.query('SHOW TABLES;');
    res.json({ message: 'Database connected!', tables: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});