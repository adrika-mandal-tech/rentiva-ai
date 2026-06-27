/**
 * routes/chat.js
 * REST endpoints that complement the Socket.IO real-time layer:
 *   GET  /api/chat/conversations          – list conversations for user
 *   POST /api/chat/conversations          – create or find 1-to-1 conversation
 *   GET  /api/chat/conversations/:id      – conversation metadata
 *   GET  /api/chat/conversations/:id/messages  – paginated message history
 *   POST /api/chat/fcm-token              – register FCM device token
 */
const express = require('express');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const { db } = require('../services/firebase');

/* Firestore Collections will be used instead of in-memory stores */
const conversationsCol = db?.collection('conversations');
const messagesCol = db?.collection('messages');

function setStores() {
    // No-op for Firestore migration, keeping for signature compatibility
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/chat/conversations
// ─────────────────────────────────────────────────────────────────────────────
router.get('/conversations', requireAuth, async (req, res) => {
    try {
        const uid = req.user.id;

        if (!conversationsCol) return res.status(503).json({ error: 'Database not initialized' });

        const snapshot = await conversationsCol
            .where('participants', 'array-contains', uid)
            .get();

        const convs = [];
        const usersCol = db?.collection('users');

        for (const doc of snapshot.docs) {
            const c = { id: doc.id, ...doc.data() };
            const otherId = c.participants.find(p => p !== uid);

            // Fetch actual otherUser from 'users' collection
            let otherUser = { id: otherId, name: 'User', role: 'tenant' };
            try {
                if (usersCol) {
                    const userDoc = await usersCol.doc(otherId).get();
                    if (userDoc.exists) {
                        const userData = userDoc.data();
                        otherUser = {
                            id: otherId,
                            name: userData.name || 'User',
                            role: userData.role || 'tenant',
                            photoURL: userData.photoURL || ''
                        };
                    }
                }
            } catch (err) {
                console.warn(`[Chat] Error fetching profile for ${otherId}:`, err.message);
            }

            // Fetch last message for this conversation
            const lastMsgSnapshot = await messagesCol
                .where('conversationId', '==', doc.id)
                .orderBy('createdAt', 'desc')
                .limit(1)
                .get();

            const lastMsg = lastMsgSnapshot.empty ? null : { id: lastMsgSnapshot.docs[0].id, ...lastMsgSnapshot.docs[0].data() };

            // Count unread
            const unreadSnapshot = await messagesCol
                .where('conversationId', '==', doc.id)
                .where('senderId', '!=', uid)
                .where('status', '!=', 'read')
                .get();

            convs.push({
                ...c,
                otherUser,
                lastMessage: lastMsg,
                unreadCount: unreadSnapshot.size
            });
        }

        convs.sort((a, b) => {
            const ta = a.lastMessage?.createdAt || a.createdAt;
            const tb = b.lastMessage?.createdAt || b.createdAt;
            return new Date(tb) - new Date(ta);
        });

        res.json({ conversations: convs });
    } catch (err) {
        console.error('[Chat] GET conversations error:', err.message);
        res.status(500).json({ error: 'Failed to fetch conversations' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/chat/conversations
// Body: { recipientId }  – creates if not exists, returns conversation
// ─────────────────────────────────────────────────────────────────────────────
router.post('/conversations', requireAuth, async (req, res) => {
    try {
        const uid = req.user.id;
        const { recipientId } = req.body;

        if (!recipientId || recipientId === uid) {
            return res.status(400).json({ error: 'Invalid recipientId' });
        }

        if (!conversationsCol) return res.status(503).json({ error: 'Database not initialized' });

        // Find existing conversation between these two
        const snapshot = await conversationsCol
            .where('participants', 'array-contains', uid)
            .get();

        let conv = snapshot.docs.find(doc => doc.data().participants.includes(recipientId));

        if (!conv) {
            const newConv = {
                participants: [uid, recipientId],
                createdAt: new Date().toISOString(),
            };
            const docRef = await conversationsCol.add(newConv);
            conv = { id: docRef.id, ...newConv };
        } else {
            conv = { id: conv.id, ...conv.data() };
        }

        res.json({ conversation: conv });
    } catch (err) {
        console.error('[Chat] POST conversations error:', err.message);
        res.status(500).json({ error: 'Failed to create conversation' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/chat/conversations/:id/messages
// Query: ?page=1&limit=40  (cursor-based pagination)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/conversations/:id/messages', requireAuth, async (req, res) => {
    try {
        const uid = req.user.id;
        const convId = req.params.id;

        if (!conversationsCol || !messagesCol) return res.status(503).json({ error: 'Database not initialized' });

        const convDoc = await conversationsCol.doc(convId).get();
        if (!convDoc.exists) return res.status(404).json({ error: 'Conversation not found' });
        if (!convDoc.data().participants.includes(uid)) return res.status(403).json({ error: 'Not a participant' });

        const limit = Math.min(100, parseInt(req.query.limit || '40', 10));
        // Simple offset pagination for now, can be improved with startAfter for large data
        const page = Math.max(1, parseInt(req.query.page || '1', 10));

        const snapshot = await messagesCol
            .where('conversationId', '==', convId)
            .where('isDeleted', '==', false)
            .orderBy('createdAt', 'desc')
            .limit(limit)
            .offset((page - 1) * limit)
            .get();

        const messages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const countSnapshot = await messagesCol.where('conversationId', '==', convId).get();

        res.json({
            messages: messages.reverse(),
            page,
            limit,
            total: countSnapshot.size
        });
    } catch (err) {
        console.error('[Chat] GET messages error:', err.message);
        res.status(500).json({ error: 'Failed to fetch messages' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/chat/fcm-token
// Body: { fcmToken }  – store FCM token for current user
// ─────────────────────────────────────────────────────────────────────────────
router.post('/fcm-token', requireAuth, async (req, res) => {
    try {
        const { fcmToken } = req.body;
        if (!fcmToken) return res.status(400).json({ error: 'fcmToken required' });

        const usersCol = db?.collection('users');
        if (!usersCol) return res.status(503).json({ error: 'Database not initialized' });

        await usersCol.doc(req.user.id).set({
            name: req.user.name,
            role: req.user.role,
            fcmToken,
            updatedAt: new Date().toISOString()
        }, { merge: true });

        res.json({ success: true });
    } catch (err) {
        console.error('[Chat] POST fcm-token error:', err.message);
        res.status(500).json({ error: 'Failed to save token' });
    }
});

module.exports = { router, setStores };
