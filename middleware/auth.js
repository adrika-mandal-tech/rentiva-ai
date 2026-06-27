const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'replace_with_a_long_random_secret_32chars';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'replace_with_another_long_random_secret';

/**
 * Sign access and refresh tokens
 */
function signTokens(payload) {
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });
    const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '7d' });
    return { accessToken, refreshToken };
}

/**
 * Middleware to require authentication (JWT)
 */
async function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
        // Allow dev mode authentication via x-user-id header
        if (req.headers['x-user-id']) {
            req.user = {
                id: req.headers['x-user-id'],
                role: req.headers['x-user-role'] || 'tenant',
                email: 'dev@rentiva.ai',
                name: 'Dev User'
            };
            return next();
        }
        return res.status(401).json({ error: 'Authorization header missing' });
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
        return res.status(401).json({ error: 'Token missing' });
    }

    try {
        // Try local JWT first
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        // Fallback: Try Firebase verification if available
        try {
            const { admin } = require('../services/firebase');
            if (admin) {
                const decodedFirebase = await admin.auth().verifyIdToken(token);
                req.user = {
                    id: decodedFirebase.uid,
                    email: decodedFirebase.email,
                    name: decodedFirebase.name,
                    role: decodedFirebase.role || 'tenant' // Default role if not in custom claims
                };
                return next();
            }
        } catch (firebaseErr) {
            console.error('[Auth] Firebase verification failed:', firebaseErr.message);
        }
        
        // Development mode fallback: decode Firebase token without verification if Admin SDK is disabled
        if (process.env.NODE_ENV === 'development') {
            const decodedPayload = jwt.decode(token);
            if (decodedPayload) {
                req.user = {
                    id: decodedPayload.user_id || decodedPayload.uid || decodedPayload.sub || 'dev-user',
                    email: decodedPayload.email || 'dev@rentiva.ai',
                    name: decodedPayload.name || 'Dev User',
                    role: decodedPayload.role || 'tenant'
                };
                console.log('[Auth] Dev fallback decoded Firebase token without verification:', req.user.email);
                return next();
            }
        }
        
        return res.status(403).json({ error: 'Invalid or expired token', details: err.message });
    }
}

/**
 * Middleware to require 'owner' role
 */
function requireOwner(req, res, next) {
    if (req.user && req.user.role === 'owner') {
        next();
    } else {
        res.status(403).json({ error: 'Owner access required' });
    }
}

module.exports = {
    signTokens,
    requireAuth,
    requireOwner
};
