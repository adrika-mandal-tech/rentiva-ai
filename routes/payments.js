/**
 * routes/payments.js
 * 
 * Express router for all payment operations:
 *   POST /api/payments/create-order   – Create Razorpay order (requires auth)
 *   POST /api/payments/verify         – Verify + record payment (requires auth)
 *   POST /api/payments/webhook        – Razorpay webhook (no auth, raw body)
 *   GET  /api/payments/history        – Payment history for logged-in user
 *   POST /api/payments/:id/refund     – Initiate refund (owner only)
 */
const express = require('express');
const crypto = require('crypto');
const { createOrder, verifySignature, fetchPayment, verifyWebhook, createRefund } = require('../services/razorpay');
const { sendPush } = require('../services/fcm');
const { requireAuth, requireOwner } = require('../middleware/auth');

const router = express.Router();

const { db } = require('../services/firebase');

/* Firestore Collections will be used instead of in-memory stores */
const paymentsCol = db?.collection('payments');
const usersCol = db?.collection('users');

function setStores() {
    // No-op for Firestore migration
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/create-order
// Body: { amountPaise, ownerId, monthKey }
// ─────────────────────────────────────────────────────────────────────────────
router.post('/create-order', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    console.log('[Payments] create-order request received:', { body: req.body, user: req.user });
    try {
        const { amountPaise, ownerId, monthKey } = req.body;

        if (!amountPaise || amountPaise <= 0) {
            console.log('[Payments] Invalid amount:', amountPaise);
            return res.status(400).json({ error: 'Invalid amount' });
        }
        if (!ownerId) {
            console.log('[Payments] Missing ownerId');
            return res.status(400).json({ error: 'ownerId is required' });
        }

        const tenantId = req.user.id;
        // Razorpay receipt length limit is 40 characters. Shorten to comply.
        const shortTenantId = tenantId.slice(-10); // Take last 10 characters of Firebase UID
        const receipt = `r_${shortTenantId}_${Date.now()}`;
        console.log('[Payments] Creating order:', { receipt, amount: amountPaise, ownerId });

        const order = await createOrder({
            amountPaise,
            receipt,
            notes: { tenantId, ownerId, monthKey: monthKey || '' },
        });

        // Record in Firestore with status "created"
        if (paymentsCol) {
            await paymentsCol.add({
                tenantId,
                ownerId,
                orderId: order.id,
                paymentId: null,
                amount: amountPaise,
                status: 'created',
                method: null,
                monthKey: monthKey || '',
                createdAt: new Date().toISOString(),
            });
        }

        res.json({
            orderId: order.id,
            amount: order.amount,
            currency: order.currency,
            keyId: process.env.RAZORPAY_KEY_ID,
        });
    } catch (err) {
        console.error('[Payment] create-order error:', err);
        res.status(500).json({ error: 'Order creation failed', detail: err ? err.toString() : 'Unknown error' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/verify
// Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
// Called by the client AFTER Razorpay SDK success callback.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/verify', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

        // 1️⃣  Server-side HMAC verification
        if (!verifySignature({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature })) {
            return res.status(400).json({ error: 'Signature verification failed — possible tampering' });
        }

        // 2️⃣  Double-check with Razorpay API (anti-spoofing)
        const rp = await fetchPayment(razorpay_payment_id);
        if (rp.status !== 'captured') {
            return res.status(400).json({ error: `Payment not captured. Status: ${rp.status}` });
        }

        // 3️⃣  Update Firestore record
        let record = null;
        if (paymentsCol) {
            const snapshot = await paymentsCol.where('orderId', '==', razorpay_order_id).limit(1).get();
            if (!snapshot.empty) {
                const doc = snapshot.docs[0];
                record = { id: doc.id, ...doc.data() };
                await doc.ref.update({
                    paymentId: razorpay_payment_id,
                    status: 'paid',
                    method: rp.method,
                    paidAt: new Date().toISOString()
                });
            }
        }

        // 4️⃣  Notify owner via FCM
        if (record && usersCol) {
            const ownerDoc = await usersCol.doc(record.ownerId).get();
            const ownerMeta = ownerDoc.exists ? ownerDoc.data() : null;
            if (ownerMeta?.fcmToken) {
                await sendPush(ownerMeta.fcmToken, {
                    title: '🏠 Rent Received',
                    body: `₹${rp.amount / 100} received from ${req.user.name || 'a tenant'}.`,
                    data: { type: 'PAYMENT_RECEIVED', paymentId: razorpay_payment_id },
                });
            }
            
            // 5️⃣ Real-time Socket.IO notification (Owner Dashboard)
            if (req.io) {
                req.io.to(`user:${record.ownerId}`).emit('notification', {
                    title: '🏠 Rent Received',
                    message: `₹${rp.amount / 100} received from ${req.user.name || 'a tenant'}.`,
                    type: 'success',
                    paymentId: razorpay_payment_id
                });
            }
        }

        res.json({ success: true, paymentId: razorpay_payment_id, method: rp.method });
    } catch (err) {
        console.error('[Payment] verify error:', err.message);
        res.status(500).json({ error: 'Verification failed', detail: err.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/webhook   ← Razorpay calls this (configured in Dashboard)
// This is the trusted source — always verified via HMAC.
// Use raw body (see server.js for the express.raw() middleware on this route).
// ─────────────────────────────────────────────────────────────────────────────
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    const sig = req.headers['x-razorpay-signature'];
    const body = req.body;   // Buffer (raw)

    if (!verifyWebhook(body, sig)) {
        return res.sendStatus(400);
    }

    let event;
    try {
        event = JSON.parse(body.toString());
    } catch {
        return res.sendStatus(400);
    }

    // Idempotent handling (Firestore)
    const updatePayment = async (orderId, updates) => {
        if (!paymentsCol) return;
        const snapshot = await paymentsCol.where('orderId', '==', orderId).limit(1).get();
        if (!snapshot.empty) await snapshot.docs[0].ref.update(updates);
    };

    switch (event.event) {
        case 'payment.captured': {
            const p = event.payload.payment.entity;
            await updatePayment(p.order_id, {
                paymentId: p.id,
                status: 'paid',
                method: p.method,
                paidAt: new Date().toISOString()
            });
            console.log('[Webhook] payment.captured → orderId:', p.order_id);
            
            // Notify owner via Socket.IO
            if (req.io && paymentsCol) {
                const snapshot = await paymentsCol.where('orderId', '==', p.order_id).limit(1).get();
                if (!snapshot.empty) {
                    const record = snapshot.docs[0].data();
                    req.io.to(`user:${record.ownerId}`).emit('notification', {
                        title: '🏠 Payment Confirmed',
                        message: `Payment of ₹${p.amount / 100} confirmed via webhook.`,
                        type: 'success'
                    });
                }
            }
            break;
        }
        case 'payment.failed': {
            const p = event.payload.payment.entity;
            await updatePayment(p.order_id, { status: 'failed' });
            console.log('[Webhook] payment.failed → orderId:', p.order_id);
            break;
        }
        case 'refund.processed': {
            const rf = event.payload.refund.entity;
            if (paymentsCol) {
                const snapshot = await paymentsCol.where('paymentId', '==', rf.payment_id).limit(1).get();
                if (!snapshot.empty) await snapshot.docs[0].ref.update({ status: 'refunded' });
            }
            console.log('[Webhook] refund.processed → paymentId:', rf.payment_id);
            break;
        }
        default:
            break;
    }

    res.json({ success: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/payments/history
// Returns payments for the logged-in user (as tenant or owner).
// Query: ?role=tenant|owner  (defaults to the user's own role)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/history', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        const { id: userId, role } = req.user;
        const filterRole = req.query.role || role;

        if (!paymentsCol) {
            // Return empty history instead of error when database not initialized
            return res.json({ history: [], total: 0 });
        }

        const snapshot = await paymentsCol
            .where(filterRole === 'owner' ? 'ownerId' : 'tenantId', '==', userId)
            .orderBy('createdAt', 'desc')
            .get();

        const history = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json({ history, total: history.length });
    } catch (err) {
        console.error('[Payments] GET history error:', err.message);
        res.status(500).json({ error: 'Failed to fetch payment history' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/:id/refund
// Body: { amountPaise, reason }
// Only the owner who received the payment can initiate refunds.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/:id/refund', requireAuth, requireOwner, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        if (!paymentsCol) return res.status(503).json({ error: 'Database not initialized' });

        const doc = await paymentsCol.doc(req.params.id).get();
        if (!doc.exists) return res.status(404).json({ error: 'Payment not found' });

        const record = { id: doc.id, ...doc.data() };
        if (record.ownerId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
        if (record.status !== 'paid') return res.status(400).json({ error: 'Only paid payments can be refunded' });

        const { amountPaise, reason = 'Owner-initiated refund' } = req.body;
        const refund = await createRefund({ paymentId: record.paymentId, amountPaise, reason });

        await doc.ref.update({ status: 'refunded', updatedAt: new Date().toISOString() });

        // Notify tenant
        if (usersCol) {
            const tenantDoc = await usersCol.doc(record.tenantId).get();
            const tenantMeta = tenantDoc.exists ? tenantDoc.data() : null;
            if (tenantMeta?.fcmToken) {
                await sendPush(tenantMeta.fcmToken, {
                    title: '💰 Refund Initiated',
                    body: `₹${amountPaise / 100} refund has been initiated.`,
                    data: { type: 'REFUND_INITIATED' },
                });
            }
        }

        res.json({ success: true, refundId: refund.id });
    } catch (err) {
        console.error('[Payment] refund error:', err.message);
        res.status(500).json({ error: 'Refund failed', detail: err.message });
    }
});

module.exports = { router, setStores };
