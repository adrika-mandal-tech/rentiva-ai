const { messaging } = require('./firebase');

/**
 * Send a push notification to a single device by FCM token.
 */
async function sendPush(fcmToken, { title, body, data = {} }) {
    if (!messaging || !fcmToken) return null;

    try {
        return await messaging.send({
            token: fcmToken,
            notification: { title, body },
            data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
            android: { priority: 'high', notification: { sound: 'default', channelId: 'rentiva_default' } },
            apns: { payload: { aps: { sound: 'default', badge: 1 } } },
        });
    } catch (err) {
        console.warn('[FCM] sendPush failed:', err.message);
        return null;
    }
}

/**
 * Send to multiple tokens (multicast).
 */
async function sendMulticast(fcmTokens, { title, body, data = {} }) {
    if (!messaging || !fcmTokens?.length) return null;

    try {
        return await messaging.sendEachForMulticast({
            tokens: fcmTokens,
            notification: { title, body },
            data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
            android: { priority: 'high' },
        });
    } catch (err) {
        console.warn('[FCM] sendMulticast failed:', err.message);
        return null;
    }
}

module.exports = { sendPush, sendMulticast };
