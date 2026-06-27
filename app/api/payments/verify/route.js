import { NextResponse } from 'next/server';
import { verifySignature, fetchPayment } from '../../../../services/razorpay';
import firebase from '../../../../services/firebase';
const db = firebase.db;
import { sendPush } from '../../../../services/fcm';

export async function POST(req) {
  try {
    const body = await req.json();
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;

    // 1️⃣ Server-side HMAC verification
    if (!verifySignature({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature })) {
      return NextResponse.json({ error: 'Signature verification failed' }, { status: 400 });
    }

    // 2️⃣ Double-check with Razorpay API
    const rp = await fetchPayment(razorpay_payment_id);
    if (rp.status !== 'captured') {
      return NextResponse.json({ error: `Payment not captured. Status: ${rp.status}` }, { status: 400 });
    }

    // 3️⃣ Update Firestore record
    let record = null;
    const paymentsCol = db?.collection('payments');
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

    // 4️⃣ Notify Owner via FCM
    const usersCol = db?.collection('users');
    if (record && usersCol) {
      const ownerDoc = await usersCol.doc(record.ownerId).get();
      const ownerMeta = ownerDoc.exists ? ownerDoc.data() : null;
      if (ownerMeta?.fcmToken) {
        await sendPush(ownerMeta.fcmToken, {
          title: '🏠 Rent Received',
          body: `₹${rp.amount / 100} received via Razorpay.`,
          data: { type: 'PAYMENT_RECEIVED', paymentId: razorpay_payment_id },
        });
      }
    }

    return NextResponse.json({ success: true, paymentId: razorpay_payment_id, method: rp.method });
  } catch (err) {
    console.error('[Payment] verify route error:', err);
    return NextResponse.json({ error: 'Verification failed', detail: err.message }, { status: 500 });
  }
}
