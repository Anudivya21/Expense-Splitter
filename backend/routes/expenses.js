const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// Protect all expense routes with JWT middleware
router.use(requireAuth);

// Helper to verify the logged-in user belongs to the group
const isGroupMember = async (groupId, userId) => {
  const [rows] = await db.query(
    'SELECT id FROM group_members WHERE group_id = ? AND user_id = ?',
    [groupId, userId]
  );
  return rows.length > 0;
};

// POST /api/expenses - Add a new expense and calculate splits
router.post('/', async (req, res) => {
  try {
    const {
      group_id,
      description,
      amount,
      paid_by,
      split_type = 'equal',
      splits = [],
    } = req.body;

    const cleanDescription = description?.trim();
    const totalAmount = Number(amount);
    const payerId = paid_by || req.user.id;

    if (!group_id || !cleanDescription || isNaN(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'group_id, description, and a positive amount are required.',
      });
    }

    if (!['equal', 'exact', 'percentage'].includes(split_type)) {
      return res.status(400).json({
        success: false,
        message: 'split_type must be equal, exact, or percentage.',
      });
    }

    // Confirm requester belongs to this group
    const allowed = await isGroupMember(group_id, req.user.id);
    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'You are not a member of this group.',
      });
    }

    // Calculate each member's owed_amount based on split_type
    let calculatedSplits = [];

    if (split_type === 'equal') {
      // If no specific member IDs are passed, split among all group members
      let memberIds = splits.map((s) => (typeof s === 'object' ? s.user_id : s));

      if (memberIds.length === 0) {
        const [members] = await db.query(
          'SELECT user_id FROM group_members WHERE group_id = ?',
          [group_id]
        );
        memberIds = members.map((m) => m.user_id);
      }

      if (memberIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No members found to split this expense with.',
        });
      }

      // Use integer paise/cents math so rounding never loses 0.01
      const totalCents = Math.round(totalAmount * 100);
      const baseShare = Math.floor(totalCents / memberIds.length);
      let remainder = totalCents - baseShare * memberIds.length;

      calculatedSplits = memberIds.map((userId) => {
        const extraCent = remainder > 0 ? 1 : 0;
        remainder -= extraCent;
        return {
          user_id: userId,
          owed_amount: (baseShare + extraCent) / 100,
        };
      });
    } else if (split_type === 'exact') {
      if (splits.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Please provide exact split amounts for each user.',
        });
      }

      const sumExact = splits.reduce((acc, s) => acc + Number(s.owed_amount || 0), 0);
      if (Math.abs(sumExact - totalAmount) > 0.01) {
        return res.status(400).json({
          success: false,
          message: `Exact splits (${sumExact.toFixed(2)}) must add up to total amount (${totalAmount.toFixed(2)}).`,
        });
      }

      calculatedSplits = splits.map((s) => ({
        user_id: s.user_id,
        owed_amount: Number(Number(s.owed_amount).toFixed(2)),
      }));
    } else if (split_type === 'percentage') {
      if (splits.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Please provide percentage shares for each user.',
        });
      }

      const sumPercent = splits.reduce((acc, s) => acc + Number(s.percentage || 0), 0);
      if (Math.abs(sumPercent - 100) > 0.01) {
        return res.status(400).json({
          success: false,
          message: `Percentages (${sumPercent}%) must add up to 100%.`,
        });
      }

      calculatedSplits = splits.map((s) => ({
        user_id: s.user_id,
        owed_amount: Number(((totalAmount * Number(s.percentage)) / 100).toFixed(2)),
      }));
    }

    // Save the main expense row
    const [expenseResult] = await db.query(
      'INSERT INTO expenses (group_id, description, amount, paid_by, split_type) VALUES (?, ?, ?, ?, ?)',
      [group_id, cleanDescription, totalAmount, payerId, split_type]
    );

    const expenseId = expenseResult.insertId;

    // Save each person's split row
    for (const split of calculatedSplits) {
      await db.query(
        'INSERT INTO splits (expense_id, user_id, owed_amount) VALUES (?, ?, ?)',
        [expenseId, split.user_id, split.owed_amount]
      );
    }

    return res.status(201).json({
      success: true,
      message: 'Expense added successfully!',
      expense: {
        id: expenseId,
        group_id,
        description: cleanDescription,
        amount: totalAmount,
        paid_by: payerId,
        split_type,
        splits: calculatedSplits,
      },
    });
  } catch (err) {
    console.error('Add expense error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while adding expense.',
    });
  }
});

// GET /api/expenses/:groupId - List all expenses for a group with their splits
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

    const [expenses] = await db.query(
      `SELECT e.id, e.group_id, e.description, e.amount, e.paid_by, u.name AS paid_by_name, e.split_type, e.created_at
       FROM expenses e
       INNER JOIN users u ON e.paid_by = u.id
       WHERE e.group_id = ?
       ORDER BY e.id DESC`,
      [groupId]
    );

    // Attach splits for each expense
    for (const expense of expenses) {
      const [splits] = await db.query(
        `SELECT s.id, s.user_id, u.name AS user_name, s.owed_amount
         FROM splits s
         INNER JOIN users u ON s.user_id = u.id
         WHERE s.expense_id = ?`,
        [expense.id]
      );
      expense.splits = splits;
    }

    return res.json({
      success: true,
      expenses,
    });
  } catch (err) {
    console.error('Fetch expenses error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while fetching expenses.',
    });
  }
});

module.exports = router;