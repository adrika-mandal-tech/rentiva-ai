/**
 * services/worker.js
 * BullMQ Worker for background automation (Reminders, Reports, Rent Due Checks)
 */
const { Worker } = require('bullmq');
const IORedis = require('ioredis');
const { sendPush } = require('./fcm');
const { db } = require('./firebase');

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

function startWorker() {
    console.log('[Worker] Starting RENTIVA Automation Worker...');

    const worker = new Worker('rentiva-tasks', async (job) => {
        console.log(`[Worker] Processing job: ${job.name} (${job.id})`);

        switch (job.name) {
            case 'sendReminder':
                await handleSendReminder(job.data);
                break;
            case 'checkRentDue':
                await handleCheckRentDue();
                break;
            default:
                console.warn(`[Worker] Unknown job type: ${job.name}`);
        }
    }, { connection });

    worker.on('completed', (job) => {
        console.log(`[Worker] Job ${job.id} (${job.name}) completed!`);
    });

    worker.on('failed', (job, err) => {
        console.error(`[Worker] Job ${job.id} (${job.name}) failed:`, err.message);
    });

    return worker;
}

// ─────────────────────────────────────────────────────────────────────────────
// Job Handler: sendReminder
// data: { userId, title, message }
// ─────────────────────────────────────────────────────────────────────────────
async function handleSendReminder(data) {
    const { userId, title, message } = data;
    if (!userId) return;

    try {
        if (!db) {
            console.warn('[Worker] Firestore disabled. Cannot send reminder.');
            return;
        }
        const userDoc = await db.collection('users').doc(userId).get();
        if (!userDoc.exists) return;

        const { fcmToken } = userDoc.data();
        if (fcmToken) {
            await sendPush(fcmToken, { title, body: message });
            console.log(`[Worker] Reminder sent to user: ${userId}`);
        }
    } catch (err) {
        console.error(`[Worker] sendReminder error:`, err.message);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Job Handler: checkRentDue
// Queries active leases and sends reminders to tenants whose rent is due within 3 days.
// ─────────────────────────────────────────────────────────────────────────────
async function handleCheckRentDue() {
    console.log('[Worker] Checking for upcoming rent due dates...');
    try {
        if (!db) {
            console.warn('[Worker] Firestore disabled. Cannot check rent due dates.');
            return;
        }
        const leasesCol = db.collection('leases');
        const usersCol = db.collection('users');

        const snapshot = await leasesCol.where('status', '==', 'active').get();
        if (snapshot.empty) {
            console.log('[Worker] No active leases found.');
            return;
        }

        const now = new Date();
        const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
        let remindersSent = 0;

        for (const doc of snapshot.docs) {
            const lease = doc.data();

            // Calculate next due date: same day-of-month as startDate, in the current or next month
            const startDate = new Date(lease.startDate);
            const dueDay = startDate.getDate();
            let nextDue = new Date(now.getFullYear(), now.getMonth(), dueDay);
            if (nextDue < now) {
                // Roll over to next month
                nextDue = new Date(now.getFullYear(), now.getMonth() + 1, dueDay);
            }

            if (nextDue <= threeDaysFromNow) {
                // Fetch tenant FCM token
                const tenantDoc = await usersCol.doc(lease.tenantId).get();
                if (!tenantDoc.exists) continue;

                const { fcmToken, name } = tenantDoc.data();
                if (fcmToken) {
                    const daysLeft = Math.ceil((nextDue - now) / (1000 * 60 * 60 * 24));
                    await sendPush(fcmToken, {
                        title: '🏠 Rent Due Reminder',
                        body: `Your rent of ₹${lease.rentAmount} is due in ${daysLeft} day${daysLeft !== 1 ? 's' : ''}.`,
                        data: { type: 'RENT_DUE_REMINDER', leaseId: doc.id },
                    });
                    console.log(`[Worker] Rent reminder sent to ${name || lease.tenantId} (due ${nextDue.toDateString()})`);
                    remindersSent++;
                }
            }
        }

        console.log(`[Worker] checkRentDue complete. Reminders sent: ${remindersSent}`);
    } catch (err) {
        console.error('[Worker] checkRentDue error:', err.message);
    }
}

if (require.main === module) {
    startWorker();
}

module.exports = { startWorker };
