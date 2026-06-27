/**
 * services/cashfree.js
 * Cashfree Payment Gateway service – handles order creation, payment verification, and refunds.
 * Uses Cashfree PG API v2025-01-01 (latest stable).
 * Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY to .env before accepting payments.
 */
const crypto = require('crypto');

const SANDBOX_URL = 'https://sandbox.cashfree.com/pg';
const PRODUCTION_URL = 'https://api.cashfree.com/pg';
const API_VERSION = '2023-08-01';

function getBaseUrl() {
    return process.env.CASHFREE_ENV === 'production' ? PRODUCTION_URL : SANDBOX_URL;
}

function getHeaders() {
    const appId = process.env.CASHFREE_APP_ID;
    const secretKey = process.env.CASHFREE_SECRET_KEY;

    if (!appId || !secretKey) {
        console.warn('[Cashfree] Keys not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY in .env');
        return null;
    }

    return {
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': API_VERSION,
        'Content-Type': 'application/json'
    };
}

/**
 * Create a Cashfree order. Returns { order_id, payment_session_id, order_status, ... }
 */
async function createCashfreeOrder({ orderId, amount, customerDetails, notes = {}, appUrl }) {
    const headers = getHeaders();
    if (!headers) throw new Error('Cashfree is not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY in .env');

    const url = `${getBaseUrl()}/orders`;
    const env = process.env.CASHFREE_ENV || 'sandbox';
    console.log(`[Cashfree] Creating order in ${env} mode: ${url}`);

    const baseDomain = appUrl || process.env.APP_URL || 'http://localhost:3005';

    const body = {
        order_id: orderId,
        order_amount: amount,    // In rupees (not paise)
        order_currency: 'INR',
        customer_details: {
            customer_id: customerDetails.id || `cust_${Date.now()}`,
            customer_email: customerDetails.email || 'tenant@rentiva.ai',
            customer_phone: customerDetails.phone || '9999999999',
            customer_name: customerDetails.name || 'RENTIVA Tenant'
        },
        order_meta: {
            return_url: `${baseDomain}/tenant.html?order_id={order_id}&status=RETURN`,
            notify_url: `${baseDomain}/api/cashfree/webhook`
        },
        order_note: notes.monthKey ? `Rent for ${notes.monthKey}` : 'RENTIVA Rent Payment',
        order_tags: notes
    };

    console.log('[Cashfree] Request body:', JSON.stringify(body, null, 2));

    const response = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body)
    });

    const data = await response.json();

    if (!response.ok) {
        console.error('[Cashfree] Order creation failed. Status:', response.status, 'Response:', JSON.stringify(data, null, 2));
        const errMsg = data.message || data.error?.message || (data.code ? `Cashfree Error: ${data.code}` : `Cashfree API Error: ${response.status}`);
        throw new Error(errMsg);
    }

    console.log('[Cashfree] Order created:', { order_id: data.order_id, status: data.order_status });
    return data;
}

/**
 * Fetch order status from Cashfree
 */
async function fetchCashfreeOrder(orderId) {
    const headers = getHeaders();
    if (!headers) throw new Error('Cashfree not configured');

    const url = `${getBaseUrl()}/orders/${orderId}`;

    const response = await fetch(url, {
        method: 'GET',
        headers: headers
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Failed to fetch order');
    }

    return data;
}

/**
 * Fetch payments for a Cashfree order
 */
async function fetchCashfreePayments(orderId) {
    const headers = getHeaders();
    if (!headers) throw new Error('Cashfree not configured');

    const url = `${getBaseUrl()}/orders/${orderId}/payments`;

    const response = await fetch(url, {
        method: 'GET',
        headers: headers
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Failed to fetch payments');
    }

    return data;
}

/**
 * Verify Cashfree webhook signature (HMAC-SHA256)
 */
function verifyCashfreeWebhook(rawBody, timestamp, signature) {
    const secretKey = process.env.CASHFREE_SECRET_KEY;
    if (!secretKey) return false;

    const payload = timestamp + rawBody;
    const expected = crypto
        .createHmac('sha256', secretKey)
        .update(payload)
        .digest('base64');

    return expected === signature;
}

/**
 * Create a refund for a Cashfree payment
 */
async function createCashfreeRefund({ orderId, refundId, refundAmount, refundNote }) {
    const url = `${getBaseUrl()}/orders/${orderId}/refunds`;

    const body = {
        refund_id: refundId || `refund_${Date.now()}`,
        refund_amount: refundAmount,  // In rupees
        refund_note: refundNote || 'RENTIVA Refund'
    };

    const response = await fetch(url, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(body)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Refund failed');
    }

    return data;
}

module.exports = {
    createCashfreeOrder,
    fetchCashfreeOrder,
    fetchCashfreePayments,
    verifyCashfreeWebhook,
    createCashfreeRefund
};
