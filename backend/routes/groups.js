const express = require('express');
const db = require('../db');
const requireAuth = require('../middleware/auth');

const router = express.Router();

// Protect all group routes with JWT middleware
router.use(requireAuth);

// POST /api/groups - Create a new group and add creator as a member
router.post('/', async (req, res) => {
  try {
    const cleanName = req.body.name?.trim();
    const creatorId = req.user.id;

    if (!cleanName) {
      return res.status(400).json({
        success: false,
        message: 'Group name is required.',
      });
    }

    const [groupResult] = await db.query(
      'INSERT INTO groups_table (name, created_by) VALUES (?, ?)',
      [cleanName, creatorId]
    );

    const groupId = groupResult.insertId;

    // Automatically add the creator to the group
    await db.query(
      'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
      [groupId, creatorId]
    );

    return res.status(201).json({
      success: true,
      message: 'Group created successfully!',
      group: { id: groupId, name: cleanName, created_by: creatorId },
    });
  } catch (err) {
    console.error('Create group error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while creating group.',
    });
  }
});

// GET /api/groups - List all groups the logged-in user belongs to
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;

    const [groups] = await db.query(
      `SELECT g.id, g.name, g.created_by, gm.joined_at
       FROM groups_table g
       INNER JOIN group_members gm ON g.id = gm.group_id
       WHERE gm.user_id = ?
       ORDER BY g.id DESC`,
      [userId]
    );

    return res.json({
      success: true,
      groups,
    });
  } catch (err) {
    console.error('Fetch groups error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while fetching groups.',
    });
  }
});

// POST /api/groups/:groupId/members - Add a member to a group by email
router.post('/:groupId/members', async (req, res) => {
  try {
    const groupId = req.params.groupId;
    const cleanEmail = req.body.email?.trim().toLowerCase();

    if (!cleanEmail) {
      return res.status(400).json({
        success: false,
        message: 'Member email is required.',
      });
    }

    // Confirm the requester belongs to this group
    const [membership] = await db.query(
      'SELECT id FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, req.user.id]
    );

    if (membership.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You are not a member of this group.',
      });
    }

    // Look up the user to add
    const [users] = await db.query(
      'SELECT id, name, email FROM users WHERE email = ?',
      [cleanEmail]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No user found with that email.',
      });
    }

    const member = users[0];

    await db.query(
      'INSERT IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)',
      [groupId, member.id]
    );

    return res.status(201).json({
      success: true,
      message: `${member.name} added to the group!`,
      member,
    });
  } catch (err) {
    console.error('Add member error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while adding member.',
    });
  }
});

// GET /api/groups/:groupId/members - List all members in a group
router.get('/:groupId/members', async (req, res) => {
  try {
    const groupId = req.params.groupId;

    const [members] = await db.query(
      `SELECT u.id, u.name, u.email, gm.joined_at
       FROM users u
       INNER JOIN group_members gm ON u.id = gm.user_id
       WHERE gm.group_id = ?`,
      [groupId]
    );

    return res.json({
      success: true,
      members,
    });
  } catch (err) {
    console.error('Fetch members error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while fetching members.',
    });
  }
});

module.exports = router;