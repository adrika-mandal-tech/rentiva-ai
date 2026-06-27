import { NextResponse } from 'next/server';
import { fetchCashfreeOrder, fetchCashfreePayments } from '../../../../services/cashfree';
import firebase from '../../../../services/firebase';
const db = firebase.db;
import { sendPush } from '../../../../services/fcm';

export async function POST(req) {
  try {
    const body = await req.json();
    const { orderId } = body;

    if (!orderId) {
      return NextResponse.json({ error: 'orderId is required' }, { status: 400 });
    }

    const order = await fetchCashfreeOrder(orderId);

    if (order.order_status !== 'PAID') {
      return NextResponse.json({ error: `Payment not completed. Status: ${order.order_status}`, status: order.order_status }, { status: 400 });
    }

    const payments = await fetchCashfreePayments(orderId);
    const successfulPayment = Array.isArray(payments) ? payments.find(p => p.payment_status === 'SUCCESS') : null;

    const paymentMethod = successfulPayment?.payment_group || 'Online';
    const cfPaymentId = successfulPayment?.cf_payment_id || null;

    let record = null;
    const paymentsCol = db?.collection('payments');
    if (paymentsCol) {
      const snapshot = await paymentsCol.where('orderId', '==', orderId).limit(1).get();
      if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        record = { id: doc.id, ...doc.data() };
        await doc.ref.update({
          paymentId: cfPaymentId,
          status: 'paid',
          method: paymentMethod,
          gateway: 'cashfree',
          paidAt: new Date().toISOString()
        });
      }
    }

    const usersCol = db?.collection('users');
    if (record && usersCol) {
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

    return NextResponse.json({
      success: true,
      paymentId: cfPaymentId,
      method: paymentMethod,
      amount: order.order_amount,
      status: order.order_status
    });
  } catch (err) {
    console.error('[Cashfree] verify error:', err);
    return NextResponse.json({ error: 'Verification failed', detail: err.message }, { status: 500 });
  }
}
