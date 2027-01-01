const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// Protect all balance routes with JWT middleware
router.use(requireAuth);

// Helper to verify the logged-in user belongs to the group
const isGroupMember = async (groupId, userId) => {
  const [rows] = await db.query(
    'SELECT id FROM group_members WHERE group_id = ? AND user_id = ?',
    [groupId, userId]
  );
  return rows.length > 0;
};

// Greedy algorithm to simplify debts into minimum transactions (integer paise math)
const calculateSettlements = (balances) => {
  const debtors = [];
  const creditors = [];

  for (const member of balances) {
    const netPaise = Math.round(member.net_balance * 100);
    if (netPaise < 0) {
      debtors.push({ user_id: member.user_id, name: member.name, amount: -netPaise });
    } else if (netPaise > 0) {
      creditors.push({ user_id: member.user_id, name: member.name, amount: netPaise });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const settlements = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settledPaise = Math.min(debtor.amount, creditor.amount);

    if (settledPaise > 0) {
      settlements.push({
        from_user_id: debtor.user_id,
        from_name: debtor.name,
        to_user_id: creditor.user_id,
        to_name: creditor.name,
        amount: settledPaise / 100,
      });
    }

    debtor.amount -= settledPaise;
    creditor.amount -= settledPaise;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return settlements;
};

// GET /api/balances/:groupId - Get member net balances and simplified settlements
router.get('/:groupId', async (req, res) => {
  try {
    const groupId = req.params.groupId;

    const allowed = await isGroupMember(groupId, req.user.id);
    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'You are not a member of this group.',
      });
    }

    // Fetch all members in this group
    const [members] = await db.query(
      `SELECT u.id AS user_id, u.name, u.email
       FROM group_members gm
       INNER JOIN users u ON gm.user_id = u.id
       WHERE gm.group_id = ?`,
      [groupId]
    );

    // Total paid by each user
    const [paidRows] = await db.query(
      `SELECT paid_by AS user_id, COALESCE(SUM(amount), 0) AS total_paid
       FROM expenses
       WHERE group_id = ?
       GROUP BY paid_by`,
      [groupId]
    );

    // Total owed by each user
    const [owedRows] = await db.query(
      `SELECT s.user_id, COALESCE(SUM(s.owed_amount), 0) AS total_owed
       FROM splits s
       INNER JOIN expenses e ON s.expense_id = e.id
       WHERE e.group_id = ?
       GROUP BY s.user_id`,
      [groupId]
    );

    const paidMap = new Map(paidRows.map((r) => [r.user_id, Math.round(Number(r.total_paid) * 100)]));
    const owedMap = new Map(owedRows.map((r) => [r.user_id, Math.round(Number(r.total_owed) * 100)]));

    const balances = members.map((m) => {
      const paidPaise = paidMap.get(m.user_id) || 0;
      const owedPaise = owedMap.get(m.user_id) || 0;
      const netPaise = paidPaise - owedPaise;

      return {
        user_id: m.user_id,
        name: m.name,
        email: m.email,
        total_paid: paidPaise / 100,
        total_owed: owedPaise / 100,
        net_balance: netPaise / 100,
      };
    });

    const settlements = calculateSettlements(balances);

    return res.json({
      success: true,
      balances,
      settlements,
    });
  } catch (err) {
    console.error('Fetch balances error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while calculating balances.',
    });
  }
});

// POST /api/balances/settle - Record a settlement payment between two members
router.post('/settle', async (req, res) => {
  try {
    const { group_id, from_user_id, to_user_id, amount } = req.body;
    const settleAmount = Number(amount);

    if (!group_id || !from_user_id || !to_user_id || isNaN(settleAmount) || settleAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'group_id, from_user_id, to_user_id, and a positive amount are required.',
      });
    }

    const allowed = await isGroupMember(group_id, req.user.id);
    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'You are not a member of this group.',
      });
    }

    // Record settlement as an expense paid by the debtor with 100% split on the creditor
    const [expenseResult] = await db.query(
      'INSERT INTO expenses (group_id, description, amount, paid_by, split_type) VALUES (?, ?, ?, ?, ?)',
      [group_id, 'Settlement payment', settleAmount, from_user_id, 'exact']
    );

    await db.query(
      'INSERT INTO splits (expense_id, user_id, owed_amount) VALUES (?, ?, ?)',
      [expenseResult.insertId, to_user_id, settleAmount]
    );

    return res.status(201).json({
      success: true,
      message: 'Settlement recorded successfully!',
      settlement: {
        expense_id: expenseResult.insertId,
        group_id,
        from_user_id,
        to_user_id,
        amount: settleAmount,
      },
    });
  } catch (err) {
    console.error('Settle error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while recording settlement.',
    });
  }
});

module.exports = router;