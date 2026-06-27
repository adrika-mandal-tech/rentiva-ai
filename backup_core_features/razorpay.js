/**
 * services/razorpay.js
 * Razorpay service – lazy initialization so server starts even without keys.
 * Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env before accepting payments.
 */
const crypto = require('crypto');

let _razorpay = null;

function getRazorpay() {
    if (_razorpay) return _razorpay;

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
        console.warn('[Razorpay] Keys not configured. Payment endpoints disabled.');
        return null;
    }

    const Razorpay = require('razorpay');
    _razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    return _razorpay;
}

async function createOrder({ amountPaise, receipt, notes = {} }) {
    const rp = getRazorpay();
    if (!rp) throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env');
    return rp.orders.create({ amount: amountPaise, currency: 'INR', receipt, notes });
}

function verifySignature({ orderId, paymentId, signature }) {
    const body = `${orderId}|${paymentId}`;
    const expected = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
        .update(body)
        .digest('hex');
    return expected === signature;
}

async function fetchPayment(paymentId) {
    const rp = getRazorpay();
    if (!rp) throw new Error('Razorpay not configured');
    return rp.payments.fetch(paymentId);
}

function verifyWebhook(rawBody, signature) {
    const expected = crypto
        .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || '')
        .update(rawBody)
        .digest('hex');
    return expected === signature;
}

async function createRefund({ paymentId, amountPaise, reason }) {
    const rp = getRazorpay();
    if (!rp) throw new Error('Razorpay not configured');
    return rp.payments.refund(paymentId, { amount: amountPaise, notes: { reason } });
}

module.exports = { createOrder, verifySignature, fetchPayment, verifyWebhook, createRefund, getRazorpay };
