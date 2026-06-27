/**
 * routes/cashfree.js
 *
 * Express router for Cashfree payment operations:
 *   POST /api/cashfree/create-order   – Create Cashfree order + payment session (requires auth)
 *   POST /api/cashfree/verify         – Verify payment status after checkout (requires auth)
 *   POST /api/cashfree/webhook        – Cashfree webhook (no auth, HMAC verified)
 *   GET  /api/cashfree/status/:id     – Check order status (requires auth)
 */
const express = require('express');
const {
    createCashfreeOrder,
    fetchCashfreeOrder,
    fetchCashfreePayments,
    verifyCashfreeWebhook,
    createCashfreeRefund
} = require('../services/cashfree');
const { sendPush } = require('../services/fcm');
const { requireAuth, requireOwner } = require('../middleware/auth');

const router = express.Router();

const { db } = require('../services/firebase');

const paymentsCol = db?.collection('payments');
const usersCol = db?.collection('users');

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/cashfree/create-order
// Body: { amount (in rupees), ownerId, monthKey, note }
// ─────────────────────────────────────────────────────────────────────────────
router.post('/create-order', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    console.log('[Cashfree] create-order request received:', { body: req.body, user: req.user });
    try {
        const { amount, amountPaise, ownerId, monthKey, note } = req.body;

        // Support both rupees and paise input
        const amountInRupees = amount || (amountPaise ? amountPaise / 100 : 0);

        if (!amountInRupees || amountInRupees <= 0) {
            console.log('[Cashfree] Invalid amount:', amountInRupees);
            return res.status(400).json({ error: 'Invalid amount' });
        }
        if (!ownerId) {
            console.log('[Cashfree] Missing ownerId');
            return res.status(400).json({ error: 'ownerId is required' });
        }

        // Pre-check: verify Cashfree keys are configured
        if (!process.env.CASHFREE_APP_ID || !process.env.CASHFREE_SECRET_KEY) {
            console.error('[Cashfree] API keys not configured in .env');
            return res.status(503).json({
                error: 'Cashfree is not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY in .env',
                code: 'CASHFREE_NOT_CONFIGURED'
            });
        }

        const tenantId = req.user.id;
        const orderId = `rent_${tenantId}_${Date.now()}`;
        console.log('[Cashfree] Creating order:', { orderId, amount: amountInRupees, ownerId });

        const host = req.headers.host || 'localhost:3005';
        const protocol = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
        const appUrl = `${protocol}://${host}`;

        let order;
        try {
            order = await createCashfreeOrder({
                orderId,
                amount: amountInRupees,
                customerDetails: {
                    id: tenantId,
                    email: req.user.email || 'tenant@rentiva.ai',
                    phone: req.user.phone || '9999999999',
                    name: req.user.name || 'RENTIVA Tenant'
                },
                notes: { monthKey, note },
                appUrl
            });
            console.log('[Cashfree] Order created successfully:', order);
        } catch (orderError) {
            console.error('[Cashfree] Order creation error:', orderError.message);
            return res.status(500).json({ error: 'Failed to create payment order', detail: orderError.message });
        }

        // Record in Firestore with status "created"
        if (paymentsCol) {
            await paymentsCol.add({
                tenantId,
                ownerId,
                orderId: order.order_id,
                paymentId: null,
                amount: Math.round(amountInRupees * 100), // Store in paise for consistency
                status: 'created',
                method: null,
                monthKey: monthKey || '',
                gateway: 'cashfree',
                createdAt: new Date().toISOString(),
            });
        }

        res.json({
            orderId: order.order_id,
            paymentSessionId: order.payment_session_id,
            orderStatus: order.order_status,
            amount: amountInRupees,
            currency: 'INR',
            cfEnvironment: process.env.CASHFREE_ENV || 'sandbox'
        });

    } catch (err) {
        console.error('[Cashfree] create-order error:', err);
        res.status(500).json({
            error: 'Order creation failed',
            detail: err ? err.toString() : 'Unknown error'
        });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/cashfree/verify
// Body: { orderId }
// Called by client AFTER Cashfree checkout completes/returns.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/verify', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        const { orderId } = req.body;

        if (!orderId) {
            return res.status(400).json({ error: 'orderId is required' });
        }

        // 1️⃣  Fetch order status from Cashfree
        const order = await fetchCashfreeOrder(orderId);

        if (order.order_status !== 'PAID') {
            return res.status(400).json({
                error: `Payment not completed. Status: ${order.order_status}`,
                status: order.order_status
            });
        }

        // 2️⃣  Fetch payment details
        const payments = await fetchCashfreePayments(orderId);
        const successfulPayment = Array.isArray(payments)
            ? payments.find(p => p.payment_status === 'SUCCESS')
            : null;

        const paymentMethod = successfulPayment?.payment_group || 'Online';
        const cfPaymentId = successfulPayment?.cf_payment_id || null;

        // 3️⃣  Update Firestore record
        if (paymentsCol) {
            const snapshot = await paymentsCol.where('orderId', '==', orderId).limit(1).get();
            if (!snapshot.empty) {
                const doc = snapshot.docs[0];
                await doc.ref.update({
                    paymentId: cfPaymentId,
                    status: 'paid',
                    method: paymentMethod,
                    gateway: 'cashfree',
                    paidAt: new Date().toISOString()
                });

                // 4️⃣  Notify owner via FCM
                const record = { id: doc.id, ...doc.data() };
                if (usersCol && record.ownerId) {
                    const ownerDoc = await usersCol.doc(record.ownerId).get();
                    const ownerMeta = ownerDoc.exists ? ownerDoc.data() : null;
                    if (ownerMeta?.fcmToken) {
                        await sendPush(ownerMeta.fcmToken, {
                            title: '🏠 Rent Received',
                            body: `₹${order.order_amount} received via Cashfree.`,
                            data: { type: 'PAYMENT_RECEIVED', paymentId: String(cfPaymentId) },
                        });
                    }
                }

                // 5️⃣  Real-time Socket.IO notification
                if (req.io && record.ownerId) {
                    req.io.to(`user:${record.ownerId}`).emit('notification', {
                        title: '🏠 Rent Received',
                        message: `₹${order.order_amount} received via Cashfree (${paymentMethod}).`,
                        type: 'success',
                        paymentId: String(cfPaymentId)
                    });
                }
            }
        }

        res.json({
            success: true,
            paymentId: cfPaymentId,
            method: paymentMethod,
            amount: order.order_amount,
            status: order.order_status
        });

    } catch (err) {
        console.error('[Cashfree] verify error:', err.message);
        res.status(500).json({ error: 'Verification failed', detail: err.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/cashfree/webhook   ← Cashfree calls this (configured in Dashboard)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const timestamp = req.headers['x-cashfree-timestamp'];
    const signature = req.headers['x-cashfree-signature'];
    const rawBody = req.body.toString();

    if (!verifyCashfreeWebhook(rawBody, timestamp, signature)) {
        console.warn('[Cashfree Webhook] Signature verification failed');
        return res.status(400).json({ error: 'Invalid signature' });
    }

    let event;
    try {
        event = JSON.parse(rawBody);
    } catch {
        return res.status(400).json({ error: 'Invalid JSON' });
    }

    console.log('[Cashfree Webhook] Event:', event.type);

    const updatePayment = async (orderId, updates) => {
        if (!paymentsCol) return;
        const snapshot = await paymentsCol.where('orderId', '==', orderId).limit(1).get();
        if (!snapshot.empty) await snapshot.docs[0].ref.update(updates);
    };

    switch (event.type) {
        case 'PAYMENT_SUCCESS_WEBHOOK': {
            const data = event.data;
            const orderId = data?.order?.order_id;
            const payment = data?.payment;

            if (orderId) {
                await updatePayment(orderId, {
                    paymentId: payment?.cf_payment_id,
                    status: 'paid',
                    method: payment?.payment_group || 'Online',
                    gateway: 'cashfree',
                    paidAt: new Date().toISOString()
                });
                console.log('[Cashfree Webhook] PAYMENT_SUCCESS → orderId:', orderId);
            }
            break;
        }
        case 'PAYMENT_FAILED_WEBHOOK': {
            const orderId = event.data?.order?.order_id;
            if (orderId) {
                await updatePayment(orderId, { status: 'failed' });
                console.log('[Cashfree Webhook] PAYMENT_FAILED → orderId:', orderId);
            }
            break;
        }
        case 'REFUND_STATUS_WEBHOOK': {
            const orderId = event.data?.refund?.order_id;
            if (orderId) {
                await updatePayment(orderId, { status: 'refunded' });
                console.log('[Cashfree Webhook] REFUND → orderId:', orderId);
            }
            break;
        }
        default:
            console.log('[Cashfree Webhook] Unhandled event:', event.type);
            break;
    }

    res.json({ success: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/cashfree/status/:orderId
// Check order status directly from Cashfree
// ─────────────────────────────────────────────────────────────────────────────
router.get('/status/:orderId', requireAuth, async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
        const order = await fetchCashfreeOrder(req.params.orderId);
        res.json(order);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch order status', detail: err.message });
    }
});

module.exports = router;
