/**
 * services/scheduler.js
 * BullMQ Queue for adding background jobs.
 */
const { Queue } = require('bullmq');
const IORedis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

const taskQueue = new Queue('rentiva-tasks', { connection });

/**
 * Schedule a one-time reminder
 * @param {object} params - { userId, title, message, delayMs }
 */
async function scheduleReminder({ userId, title, message, delayMs = 0 }) {
    await taskQueue.add('sendReminder',
        { userId, title, message },
        { delay: delayMs, attempts: 3, backoff: { type: 'exponential', delay: 1000 } }
    );
    console.log(`[Scheduler] Reminder scheduled for user ${userId} with ${delayMs}ms delay`);
}

/**
 * Schedule a recurring daily rent-due check.
 * Uses BullMQ's repeat feature to run every 24 hours.
 * Safe to call on every server start (BullMQ deduplicates by jobId).
 */
async function scheduleRentDueChecks() {
    const jobId = 'rent-due-daily-check';
    const every = 24 * 60 * 60 * 1000;  // 24 hours in ms

    await taskQueue.add('checkRentDue', {}, {
        jobId,
        repeat: { every },
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
    });
    console.log(`[Scheduler] Rent-due check scheduled (every 24h, jobId: ${jobId})`);
}

module.exports = { scheduleReminder, scheduleRentDueChecks, taskQueue };
