/**
 * routes/leases.js
 *
 * REST endpoints for tenant lease agreements:
 *   POST /api/leases              – Create a new lease (owner only)
 *   GET  /api/leases              – List leases for caller (owner = all theirs; tenant = own)
 *   GET  /api/leases/:id          – Get a single lease (participants only)
 *   PUT  /api/leases/:id/status   – Update lease status (owner only)
 *
 * Firestore collection: 'leases'
 * Document shape: { tenantId, ownerId, propertyAddress, rentAmount, startDate, endDate,
 *                   status, createdAt, updatedAt }
 */
const express = require('express');
const { requireAuth, requireOwner } = require('../middleware/auth');
const { db } = require('../services/firebase');

const router = express.Router();
const leasesCol = db?.collection('leases');

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/leases  –  Create lease (owner)
// Body: { tenantId, propertyAddress, rentAmount, startDate, endDate }
// ─────────────────────────────────────────────────────────────────────────────
router.post('/', requireAuth, requireOwner, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        const { tenantId, propertyAddress, rentAmount, startDate, endDate } = req.body;

        if (!tenantId || !propertyAddress || !rentAmount || !startDate || !endDate) {
            return res.status(400).json({ error: 'tenantId, propertyAddress, rentAmount, startDate, endDate are required' });
        }
        if (!leasesCol) return res.status(503).json({ error: 'Database not initialized' });

        const lease = {
            tenantId,
            ownerId: req.user.id,
            propertyAddress,
            rentAmount: Number(rentAmount),
            startDate,
            endDate,
            status: 'active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };

        const docRef = await leasesCol.add(lease);
        res.status(201).json({ lease: { id: docRef.id, ...lease } });
    } catch (err) {
        console.error('[Leases] POST error:', err.message);
        res.status(500).json({ error: 'Failed to create lease' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/leases  –  List leases for caller
// ─────────────────────────────────────────────────────────────────────────────
router.get('/', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!leasesCol) {
            // Return empty leases array instead of error when database not initialized
            return res.json({ leases: [] });
        }

        const { id: userId, role } = req.user;
        let query;

        if (role === 'owner') {
            query = leasesCol.where('ownerId', '==', userId);
        } else if (role === 'tenant') {
            query = leasesCol.where('tenantId', '==', userId);
        } else {
            return res.status(403).json({ error: 'Invalid role' });
        }

        const snapshot = await query.orderBy('createdAt', 'desc').get();

        const leases = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json({ leases, total: leases.length });
    } catch (err) {
        console.error('[Leases] GET list error:', err.message);
        res.status(500).json({ error: 'Failed to fetch leases' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/leases/:id  –  Get a single lease (participants only)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/:id', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!leasesCol) return res.status(503).json({ error: 'Database not initialized' });

        const doc = await leasesCol.doc(req.params.id).get();
        if (!doc.exists) return res.status(404).json({ error: 'Lease not found' });

        const lease = { id: doc.id, ...doc.data() };
        const uid = req.user.id;
        if (lease.tenantId !== uid && lease.ownerId !== uid) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        res.json({ lease });
    } catch (err) {
        console.error('[Leases] GET single error:', err.message);
        res.status(500).json({ error: 'Failed to fetch lease' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/leases/:id/status  –  Update lease status (owner only)
// Body: { status: 'active' | 'expired' | 'terminated' }
// ─────────────────────────────────────────────────────────────────────────────
router.put('/:id/status', requireAuth, requireOwner, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!leasesCol) return res.status(503).json({ error: 'Database not initialized' });

        const { status } = req.body;
        const allowed = ['active', 'expired', 'terminated'];
        if (!allowed.includes(status)) {
            return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
        }

        const doc = await leasesCol.doc(req.params.id).get();
        if (!doc.exists) return res.status(404).json({ error: 'Lease not found' });
        if (doc.data().ownerId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

        const updates = { status, updatedAt: new Date().toISOString() };
        await doc.ref.update(updates);

        res.json({ lease: { id: doc.id, ...doc.data(), ...updates } });
    } catch (err) {
        console.error('[Leases] PUT status error:', err.message);
        res.status(500).json({ error: 'Failed to update lease status' });
    }
});

module.exports = { router };
