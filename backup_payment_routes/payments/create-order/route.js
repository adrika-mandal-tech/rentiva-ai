import { NextResponse } from 'next/server';
import { createOrder } from '../../../../services/razorpay';
const { db } = require('../../../../services/firebase');

export async function POST(req) {
  try {
    const body = await req.json();
    const { amountPaise, ownerId, monthKey, tenantId } = body;

    if (!amountPaise || amountPaise <= 0) {
      return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
    }
    if (!ownerId) {
      return NextResponse.json({ error: 'ownerId is required' }, { status: 400 });
    }

    const tId = tenantId || 'dev-tenant';
    const receipt = `rent_${tId}_${Date.now()}`;

    // Gracefully handle missing keys by returning a mock configuration
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return NextResponse.json({
        orderId: `order_mock_${Date.now()}`,
        amount: amountPaise,
        currency: 'INR',
        keyId: 'rzp_test_12345',
      });
    }

    const order = await createOrder({
      amountPaise,
      receipt,
      notes: { tenantId: tId, ownerId, monthKey: monthKey || '' },
    });

    // Record in Firestore with status "created"
    const paymentsCol = db?.collection('payments');
    if (paymentsCol) {
      await paymentsCol.add({
        tenantId: tId,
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

    return NextResponse.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    console.error('[Payment Route] create-order error:', err);
    return NextResponse.json({ error: 'Order creation failed', detail: err ? err.toString() : 'Unknown error' }, { status: 500 });
  }
}
