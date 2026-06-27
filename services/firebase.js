/**
 * services/firebase.js
 * Central Firebase initialization for the backend.
 * Uses firebase-admin to provide Firestore and other services.
 */
const admin = require('firebase-admin');

let db = null;
let messaging = null;
let storage = null;

function initializeFirebase() {
    if (admin.apps.length > 0) {
        db = admin.firestore();
        messaging = admin.messaging();
        storage = admin.storage();
        return { admin, db, messaging, storage };
    }

    try {
        const saEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
        if (!saEnv || saEnv === '{"type":"service_account","project_id":"..."}') {
            console.warn('[Firebase] FIREBASE_SERVICE_ACCOUNT is empty or a placeholder. Some features (Firestore, Messaging) will be disabled.');
            return { admin: null, db: null, messaging: null, storage: null };
        }

        const serviceAccount = JSON.parse(saEnv);
        
        if (!serviceAccount.project_id || !serviceAccount.private_key) {
            console.warn('[Firebase] FIREBASE_SERVICE_ACCOUNT is missing project_id or private_key. Please check your .env file.');
            return { admin: null, db: null, messaging: null, storage: null };
        }

        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            storageBucket: serviceAccount.project_id + '.firebasestorage.app'
        });

        db = admin.firestore();
        messaging = admin.messaging();
        storage = admin.storage();
        
        console.log(`[Firebase] Initialized successfully for project: ${serviceAccount.project_id}`);
        return { admin, db, messaging, storage };
    } catch (e) {
        console.error('[Firebase] Critical initialization error:', e.message);
        return { admin: null, db: null, messaging: null, storage: null };
    }
}

const firebase = initializeFirebase();

module.exports = {
    admin: firebase.admin,
    db: firebase.db,
    messaging: firebase.messaging,
    storage: firebase.storage,
    initializeFirebase
};
