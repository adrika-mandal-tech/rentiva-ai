/**
 * server.js  –  RENTIVA.ai Production Backend
 * 
 * Architecture:
 *   • Express REST API  →  /api/*
 *   • Socket.IO         →  real-time chat, delivery status, notifications
 *   • Razorpay          →  payment order, verify, webhooks
 *   • FCM               →  push notifications (offline users)
 * 
 * Run:  node server.js  (or  npm run dev:socket)
 */

require('dotenv').config();           // Load .env  (create from .env.example)

const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const express = require('express');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');
const { createProxyMiddleware } = require('http-proxy-middleware');
const cors = require('cors');


// ─── Next.js (for web portal pages) ──────────────────────────────────────────
const dev = process.env.NODE_ENV !== 'production';
const nextApp = next({ dev });
const handle = nextApp.getRequestHandler();

// ─── Shared Storage (relying on Firestore) ───────────────────────────────────
const connectedUsers = new Map();                 // socketId → userInfo
const globalMessages = [];                        // Deprecated global chat store

// ─── Express App ──────────────────────────────────────────────────────────────
const expressApp = express();

// Enable CORS for all routes
expressApp.use(cors());

// Global Request Logger
expressApp.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});

// Proxy for Analytics Flask Backend
// We mount this BEFORE body parsers to ensure file upload streams are handled correctly by the proxy
expressApp.use(['/api/upload', '/api/analytics/query', '/api/analytics/data'], createProxyMiddleware({
    target: 'http://127.0.0.1:5005',
    changeOrigin: true,
    pathRewrite: {
        '^/api/analytics': '/api' 
    },
    onProxyReq: (proxyReq, req, res) => {
        if (req.headers.authorization) {
            proxyReq.setHeader('Authorization', req.headers.authorization);
        }
    },
    onError: (err, req, res) => {
        console.error('[Proxy Error] Flask Backend (5005):', err.message);
        res.status(502).json({ error: 'AI Analyst backend is not responding.' });
    }
}));

// Proxy for Streamlit UI
// This allows embedding Streamlit on port 3000 via /analyst to avoid cross-port/CORS issues
const streamlitProxy = createProxyMiddleware({
    target: 'http://127.0.0.1:8501',
    changeOrigin: true,
    ws: true,
    pathRewrite: (path, req) => {
        // Streamlit with baseUrlPath='/analyst' expects everything at /analyst/...
        // We use req.originalUrl to get the full path before Express stripped the prefix.
        const fullPath = req.originalUrl;
        if (fullPath.startsWith('/analyst')) return fullPath;
        if (fullPath.startsWith('/static') || fullPath.startsWith('/_stcore')) {
            return '/analyst' + fullPath;
        }
        return fullPath;
    },
    onError: (err, req, res) => {
        console.error('[Proxy Error] Streamlit (8501):', err.message);
        if (!res.headersSent) {
            res.status(502).json({ error: 'Streamlit service is not responding.' });
        }
    }
});

// Mount the proxy on all paths Streamlit uses
expressApp.use('/analyst', streamlitProxy);
expressApp.use('/_stcore', streamlitProxy);
expressApp.use('/static', streamlitProxy);


// Parse JSON (except the Razorpay webhook route which needs raw body)
expressApp.use((req, res, next) => {
    if (req.originalUrl === '/api/payments/webhook') {
        // Raw body for webhook HMAC verification
        express.raw({ type: 'application/json' })(req, res, next);
    } else {
        express.json({ limit: '500mb' })(req, res, next);
    }
});

expressApp.use(express.urlencoded({ limit: '500mb', extended: true }));

// Security headers
expressApp.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Relaxed for development to allow Streamlit/Analytics iframe
    // Added 'unsafe-inline' and 'unsafe-eval' for Streamlit compatibility
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self' *; default-src 'self' * 'unsafe-inline' 'unsafe-eval'; img-src 'self' * data: blob:; media-src 'self' * data: blob:; connect-src 'self' * ws: wss:;");
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
});

// Serve static files from /public
expressApp.use(express.static(path.join(__dirname, 'public')));
expressApp.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));

// API Routes will be mounted inside nextApp.prepare() to ensure Socket.IO (io) is available.

// ── Auth helpers (sign/refresh JWT) ──────────────────────────────────────────
const { signTokens } = require('./middleware/auth');

// POST /api/auth/token  –  quick dev endpoint to get a JWT for testing
//  Body: { id, name, role }   (no real validation – use proper auth in production)
expressApp.post('/api/auth/token', (req, res) => {
    const { id, name, role } = req.body;
    if (!id) return res.status(400).json({ error: 'id required' });
    const tokens = signTokens({ id, name: name || 'User', role: role || 'tenant' });
    res.json(tokens);
});

let streamlitProcess = null;
let flaskBackendProcess = null;

function startAIBackend() {
    const venvBin = path.join(__dirname, '.venv', 'bin');
    const pythonCmd = fs.existsSync(path.join(venvBin, 'python3')) ? path.join(venvBin, 'python3') : 'python3';
    const streamlitCmd = fs.existsSync(path.join(venvBin, 'streamlit')) ? path.join(venvBin, 'streamlit') : 'streamlit';

    if (!streamlitProcess) {
        console.log(`[System] Using Python: ${pythonCmd}`);
        console.log(`[System] Using Streamlit: ${streamlitCmd}`);
        console.log('Starting AI Data Analyst (Streamlit) on port 8501...');
        
        const streamlitEnv = { 
            ...process.env, 
            PYTHONPATH: process.cwd(),
            STREAMLIT_SERVER_ENABLE_CORS: 'false',
            STREAMLIT_SERVER_ENABLE_XSRF_PROTECTION: 'false'
        };
        
        streamlitProcess = spawn(streamlitCmd, [
            'run', 'ai_data_analyst.py', 
            '--server.port', '8501', 
            '--server.headless', 'true',
            '--server.enableCORS', 'false',
            '--server.enableXsrfProtection', 'false',
            '--server.baseUrlPath', '/analyst',
            '--browser.gatherUsageStats', 'false',
            '--server.maxUploadSize', '500',
            '--server.maxMessageSize', '500'
        ], { env: streamlitEnv });
        
        streamlitProcess.stdout.on('data', (data) => console.log(`[Streamlit] ${data.toString().trim()}`));
        streamlitProcess.stderr.on('data', (data) => console.error(`[Streamlit Error] ${data.toString().trim()}`));
        
        streamlitProcess.on('error', (err) => {
            console.error('[Streamlit Error] Failed to start:', err.message);
            streamlitProcess = null;
        });

        streamlitProcess.on('exit', () => {
            console.warn('[Streamlit] Process exited.');
            streamlitProcess = null;
        });
    }

    if (!flaskBackendProcess) {
        console.log('Starting AI Data Analyst Backend (Flask) on port 5005...');
        flaskBackendProcess = spawn(pythonCmd, ['backend_server.py'], {
            env: { ...process.env, PORT: '5005' }
        });

        flaskBackendProcess.stdout.on('data', (data) => console.log(`[Flask] ${data.toString().trim()}`));
        flaskBackendProcess.stderr.on('data', (data) => console.error(`[Flask Error] ${data.toString().trim()}`));

        flaskBackendProcess.on('error', (err) => {
            console.error('[Flask Error] Failed to start:', err.message);
            flaskBackendProcess = null;
        });

        flaskBackendProcess.on('exit', () => {
            console.warn('[Flask] Process exited.');
            flaskBackendProcess = null;
        });
    }
}

// Start AI backend automatically in dev mode
if (process.env.NODE_ENV !== 'production') {
    startAIBackend();
}

function killBackends() {
    if (streamlitProcess) streamlitProcess.kill();
    if (flaskBackendProcess) flaskBackendProcess.kill();
}

process.on('exit', killBackends);
process.on('SIGINT', () => { killBackends(); process.exit(); });
process.on('SIGTERM', () => { killBackends(); process.exit(); });

// ── API Route to Start Analyst dynamically ────────────────────────────────────
expressApp.post('/api/start-analyst', (req, res) => {
    startAIBackend();
    res.json({ success: true, message: 'AI Analyst backend start signal sent' });
});

// ── Firebase Config Endpoint ──────────────────────────────────────────────────
expressApp.get('/api/config', (req, res) => {
    res.json({
        apiKey: process.env.FIREBASE_API_KEY,
        authDomain: process.env.FIREBASE_AUTH_DOMAIN,
        projectId: process.env.FIREBASE_PROJECT_ID,
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
        messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
        appId: process.env.FIREBASE_APP_ID
    });
});

// ── Contact Matching ──────────────────────────────────────────────────────────
// POST /api/contacts/match  –  { hashes: string[] }  →  matched users
// Hashes are SHA-256 of normalized phone numbers (privacy-preserving)
expressApp.post('/api/contacts/match', (req, res) => {
    const { hashes } = req.body;
    if (!Array.isArray(hashes)) return res.status(400).json({ error: 'hashes array required' });

    const matched = Array.from(connectedUsers.values()).filter(u => {
        if (!u.phoneHash) return false;
        return hashes.includes(u.phoneHash);
    }).map(u => ({ id: u.id, name: u.name, role: u.role }));

    res.json({ matched, total: matched.length });
});

// ─── Next.js catch-all (web portal) ──────────────────────────────────────────
// This runs AFTER express routes so /api/* is handled by Express first.

// ─── HTTP + Socket.IO Server ──────────────────────────────────────────────────
nextApp.prepare().then(() => {
    const httpServer = createServer(expressApp);
    
    // Manually handle WebSocket upgrade for Streamlit Proxy
    httpServer.on('upgrade', (req, socket, head) => {
        if (req.url.startsWith('/analyst')) {
            streamlitProxy.upgrade(req, socket, head);
        }
    });

    const io = new Server(httpServer, {
        cors: { origin: '*', methods: ['GET', 'POST'] },
        maxHttpBufferSize: 10e6,  // 10 MB (for file uploads via socket)
    });

    // ─── Socket.IO middleware ──────────────────────────────────────────────
    expressApp.use((req, res, next) => {
        req.io = io;
        next();
    });

    // ─── API Routes ───────────────────────────────────────────────────────────────
    const paymentsRoute = require('./routes/payments');
    const cashfreeRoute = require('./routes/cashfree');
    const chatRoute = require('./routes/chat');
    const leasesRoute = require('./routes/leases');
    const maintenanceRoute = require('./routes/maintenance');
    const analyticsRoute = require('./routes/analytics');
    const chatbotRoute = require('./routes/chatbot');

    // Initialize Firestore-based routes
    paymentsRoute.setStores({ usersMap: connectedUsers });
    chatRoute.setStores({ usersMap: connectedUsers });

    expressApp.use('/api/payments', paymentsRoute.router);
    expressApp.use('/api/cashfree', cashfreeRoute);
    expressApp.use('/api/chat', chatRoute.router);
    expressApp.use('/api/leases', leasesRoute.router);
    expressApp.use('/api/maintenance', maintenanceRoute.router);
    expressApp.use('/api/analytics', analyticsRoute.router);
    expressApp.use('/api/chatbot', chatbotRoute);

    // Global Express Error Handler to ensure JSON responses instead of HTML pages
    expressApp.use((err, req, res, next) => {
        console.error('[Express Error]', err);
        // If headers already sent, delegate to default error handler
        if (res.headersSent) {
            return next(err);
        }
        res.status(err.status || 500).json({
            error: err.message || 'Internal Server Error',
            detail: err.toString()
        });
    });

    // Forward unmatched routes to Next.js, but skip files that exist in public/
    // MUST BE LAST!
    expressApp.use((req, res, next) => {
        // If the file exists in public/, let express.static handle it on retry
        const filePath = path.join(__dirname, 'public', req.path);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            return res.sendFile(filePath);
        }
        const parsedUrl = parse(req.url, true);
        handle(req, res, parsedUrl);
    });

    // ── Attach all Socket.IO chat handlers ─────────────────────────────────
    const { attachChatHandlers } = require('./socket/chatHandler');
    attachChatHandlers(io, { connectedUsers, globalMessages });

    // ─── Media Upload via Socket (Firebase Storage) ─────────────────────────
    const { storage } = require('./services/firebase');
    const bucket = storage?.bucket();

    io.on('connection', (socket) => {
        socket.on('fileUpload', async (data) => {
            if (!data?.file || !bucket) return;

            try {
                const base64Data = data.file.replace(/^data:.*;base64,/, '');
                const buffer = Buffer.from(base64Data, 'base64');

                const ext = (data.fileName || 'file').split('.').pop().replace(/[^a-zA-Z0-9]/g, '');
                const fileName = `uploads/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
                const file = bucket.file(fileName);

                await file.save(buffer, {
                    metadata: { contentType: data.fileType },
                    public: true
                });

                // For Firebase Storage, the public URL pattern is usually:
                // https://storage.googleapis.com/BUCKET_NAME/FILE_NAME
                const fileUrl = `https://storage.googleapis.com/${bucket.name}/${fileName}`;

                const isImage = data.fileType?.startsWith('image/');
                const isVideo = data.fileType?.startsWith('video/');
                const mediaType = isImage ? 'image' : isVideo ? 'video' : 'document';

                const message = {
                    id: Date.now().toString(),
                    conversationId: data.conversationId, // Ensure we have this for 1-to-1 rooms
                    senderId: data.senderId,
                    senderName: data.user || 'User',
                    content: '',
                    mediaUrl: fileUrl,
                    mediaType: mediaType,
                    status: 'sent',
                    isDeleted: false,
                    createdAt: new Date().toISOString(),
                };

                // Broadcast to the specific conversation room if provided, otherwise fallback to global
                if (data.conversationId) {
                    io.to(`conv:${data.conversationId}`).emit('newMessage', message);
                    // Also save to Firestore (messages collection)
                    const { db } = require('./services/firebase');
                    if (db) {
                        await db.collection('messages').add(message);
                    } else {
                        console.warn('[Server] Firestore disabled. Message broadcast but not persisted.');
                    }
                } else {
                    globalMessages.push(message);
                    io.emit('chatMessage', message);
                }

                console.log(`[Upload] File uploaded to Firebase Storage: ${fileUrl}`);
            } catch (e) {
                console.error('[Upload] Firebase Storage Error:', e.message);
            }
        });
    });

    // ─── Start listening ────────────────────────────────────────────────────
    const PORT = process.env.PORT || 3000;
    httpServer.listen(PORT, (err) => {
        if (err) throw err;
        console.log(`\n🏠 RENTIVA.ai server ready`);
        console.log(`   ➜  Local:   http://localhost:${PORT}`);
        console.log(`   ➜  API:     http://localhost:${PORT}/api`);
        console.log(`   ➜  Socket:  ws://localhost:${PORT}`);
        console.log(`   ➜  Mode:    ${dev ? 'development' : 'production'}\n`);

        // Initialize background worker and automated jobs
        const { startWorker } = require('./services/worker');
        const { scheduleRentDueChecks } = require('./services/scheduler');
        startWorker();
        scheduleRentDueChecks().catch(err => console.warn('[Server] Scheduler init error:', err.message));
    });

    // Support WebSocket upgrade for Streamlit proxy
    // Streamlit uses WebSockets for real-time streaming. Without this, st.write_stream fails.
    httpServer.on('upgrade', (req, socket, head) => {
        const pathname = parse(req.url).pathname;
        if (pathname.startsWith('/analyst') || pathname.startsWith('/_stcore') || pathname.startsWith('/static')) {
            streamlitProxy.upgrade(req, socket, head);
        }
    });
});
