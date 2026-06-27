/**
 * routes/maintenance.js
 *
 * REST endpoints for maintenance requests:
 *   POST /api/maintenance              – Raise a new request (tenant)
 *   GET  /api/maintenance              – List requests (owner = all theirs; tenant = own)
 *   PUT  /api/maintenance/:id/status   – Update status (owner only)
 *
 * Firestore collection: 'maintenance'
 * Document shape: { tenantId, ownerId, title, description, category, status, createdAt, updatedAt, resolvedAt? }
 */
const express = require('express');
const { requireAuth, requireOwner } = require('../middleware/auth');
const { db } = require('../services/firebase');
const { sendPush } = require('../services/fcm');

const router = express.Router();
const maintenanceCol = db?.collection('maintenance');
const usersCol = db?.collection('users');

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/maintenance  –  Raise a new request (tenant)
// Body: { ownerId, title, description, category }
// ─────────────────────────────────────────────────────────────────────────────
router.post('/', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        const { ownerId, title, description, category } = req.body;

        if (!ownerId || !title || !description) {
            return res.status(400).json({ error: 'ownerId, title, and description are required' });
        }
        if (!maintenanceCol) return res.status(503).json({ error: 'Database not initialized' });

        const allowedCategories = ['plumbing', 'electrical', 'structural', 'appliance', 'other'];
        const ticket = {
            tenantId: req.user.id,
            ownerId,
            title,
            description,
            category: allowedCategories.includes(category) ? category : 'other',
            status: 'open',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };

        const docRef = await maintenanceCol.add(ticket);

        // Notify owner via FCM (best-effort)
        try {
            if (usersCol) {
                const ownerDoc = await usersCol.doc(ownerId).get();
                const ownerData = ownerDoc.exists ? ownerDoc.data() : null;
                if (ownerData?.fcmToken) {
                    await sendPush(ownerData.fcmToken, {
                        title: '🔧 New Maintenance Request',
                        body: `"${title}" raised by ${req.user.name || 'a tenant'}.`,
                        data: { type: 'MAINTENANCE_NEW', ticketId: docRef.id },
                    });
                }
            }
        } catch (notifyErr) {
            console.warn('[Maintenance] Owner FCM notify error:', notifyErr.message);
        }

        res.status(201).json({ ticket: { id: docRef.id, ...ticket } });
    } catch (err) {
        console.error('[Maintenance] POST error:', err.message);
        res.status(500).json({ error: 'Failed to create maintenance request' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/maintenance  –  List requests
// ─────────────────────────────────────────────────────────────────────────────
router.get('/', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!maintenanceCol) return res.status(503).json({ error: 'Database not initialized' });

        const { id: userId, role } = req.user;
        const field = role === 'owner' ? 'ownerId' : 'tenantId';

        const snapshot = await maintenanceCol
            .where(field, '==', userId)
            .orderBy('createdAt', 'desc')
            .get();

        const tickets = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json({ tickets, total: tickets.length });
    } catch (err) {
        console.error('[Maintenance] GET list error:', err.message);
        res.status(500).json({ error: 'Failed to fetch maintenance requests' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/maintenance/:id/status  –  Update status (owner)
// Body: { status: 'open' | 'in_progress' | 'resolved' }
// ─────────────────────────────────────────────────────────────────────────────
router.put('/:id/status', requireAuth, requireOwner, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!maintenanceCol) return res.status(503).json({ error: 'Database not initialized' });

        const { status } = req.body;
        const allowed = ['open', 'in_progress', 'resolved'];
        if (!allowed.includes(status)) {
            return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
        }

        const doc = await maintenanceCol.doc(req.params.id).get();
        if (!doc.exists) return res.status(404).json({ error: 'Ticket not found' });
        if (doc.data().ownerId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

        const updates = {
            status,
            updatedAt: new Date().toISOString(),
            ...(status === 'resolved' ? { resolvedAt: new Date().toISOString() } : {}),
        };
        await doc.ref.update(updates);

        const updatedTicket = { id: doc.id, ...doc.data(), ...updates };

        // Notify tenant via FCM (best-effort)
        try {
            const { tenantId } = doc.data();
            if (usersCol && tenantId) {
                const tenantDoc = await usersCol.doc(tenantId).get();
                const tenantData = tenantDoc.exists ? tenantDoc.data() : null;
                if (tenantData?.fcmToken) {
                    const statusLabels = { open: 'Opened', in_progress: 'In Progress', resolved: 'Resolved ✅' };
                    await sendPush(tenantData.fcmToken, {
                        title: '🔧 Maintenance Update',
                        body: `Your request "${doc.data().title}" is now: ${statusLabels[status]}.`,
                        data: { type: 'MAINTENANCE_UPDATE', ticketId: doc.id },
                    });
                }
            }
        } catch (notifyErr) {
            console.warn('[Maintenance] Tenant FCM notify error:', notifyErr.message);
        }

        res.json({ ticket: updatedTicket });
    } catch (err) {
        console.error('[Maintenance] PUT status error:', err.message);
        res.status(500).json({ error: 'Failed to update maintenance status' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/maintenance/:id  –  Delete/Cancel a request (tenant/owner)
// ─────────────────────────────────────────────────────────────────────────────
router.delete('/:id', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!maintenanceCol) return res.status(503).json({ error: 'Database not initialized' });

        const doc = await maintenanceCol.doc(req.params.id).get();
        if (!doc.exists) return res.status(404).json({ error: 'Ticket not found' });

        const data = doc.data();
        if (data.tenantId !== req.user.id && data.ownerId !== req.user.id) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        await doc.ref.delete();
        res.json({ success: true, message: 'Ticket deleted' });
    } catch (err) {
        console.error('[Maintenance] DELETE error:', err.message);
        res.status(500).json({ error: 'Failed to delete ticket' });
    }
});

module.exports = { router };
