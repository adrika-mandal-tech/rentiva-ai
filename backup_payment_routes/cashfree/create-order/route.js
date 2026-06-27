import { NextResponse } from 'next/server';
import { createCashfreeOrder } from '../../../../services/cashfree';
import firebase from '../../../../services/firebase';
const db = firebase.db;

export async function POST(req) {
  try {
    const body = await req.json();
    const { amount, amountPaise, ownerId, monthKey, note, tenantId, userEmail, userPhone, userName } = body;

    const amountInRupees = amount || (amountPaise ? amountPaise / 100 : 0);

    if (!amountInRupees || amountInRupees <= 0) {
      return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
    }
    if (!ownerId) {
      return NextResponse.json({ error: 'ownerId is required' }, { status: 400 });
    }

    if (!process.env.CASHFREE_APP_ID || !process.env.CASHFREE_SECRET_KEY) {
      return NextResponse.json({
        error: 'Cashfree is not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY in .env'
      }, { status: 503 });
    }

    const tId = tenantId || 'dev-tenant';
    const orderId = `rent_${tId}_${Date.now()}`;

    const order = await createCashfreeOrder({
      orderId,
      amount: amountInRupees,
      customerDetails: {
        id: tId,
        email: userEmail || 'tenant@rentiva.ai',
        phone: userPhone || '9999999999',
        name: userName || 'RENTIVA Tenant'
      },
      notes: { monthKey: monthKey || '', note: note || '' }
    });

    const paymentsCol = db?.collection('payments');
    if (paymentsCol) {
      await paymentsCol.add({
        tenantId: tId,
        ownerId,
        orderId: order.order_id,
        paymentId: null,
        amount: Math.round(amountInRupees * 100),
        status: 'created',
        method: null,
        monthKey: monthKey || '',
        gateway: 'cashfree',
        createdAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      orderId: order.order_id,
      paymentSessionId: order.payment_session_id,
      orderStatus: order.order_status,
      amount: amountInRupees,
      currency: 'INR',
      cfEnvironment: process.env.CASHFREE_ENV || 'sandbox'
    });
  } catch (err) {
    console.error('[Cashfree] create-order error:', err);
    return NextResponse.json({ error: 'Order creation failed', detail: err.message }, { status: 500 });
  }
}
