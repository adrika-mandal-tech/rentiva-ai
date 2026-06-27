/**
 * routes/analytics.js
 *
 * REST endpoints for owner analytics:
 *   GET /api/analytics/summary  –  Revenue totals + monthly breakdown (last 6 months)
 *
 * Data is aggregated from the 'payments' Firestore collection.
 */
const express = require('express');
const { requireAuth, requireOwner } = require('../middleware/auth');
const { db } = require('../services/firebase');

const router = express.Router();
const paymentsCol = db?.collection('payments');
const leasesCol = db?.collection('leases');
const maintenanceCol = db?.collection('maintenance');

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/analytics/summary  –  Owner revenue summary
// ─────────────────────────────────────────────────────────────────────────────
router.get('/summary', requireAuth, requireOwner, async (req, res) => {
    try {
        if (!paymentsCol) return res.status(503).json({ error: 'Database not initialized' });

        const ownerId = req.user.id;

        // ── Payments ─────────────────────────────────────────────────────────
        const paymentsSnap = await paymentsCol
            .where('ownerId', '==', ownerId)
            .orderBy('createdAt', 'desc')
            .get();

        const payments = paymentsSnap.docs.map(doc => doc.data());

        let totalRevenue = 0;
        let paidCount = 0;
        let failedCount = 0;
        const monthMap = {};  // 'YYYY-MM' → revenue

        // Build last 6 months keys so the chart always shows all months
        const now = new Date();
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            monthMap[key] = 0;
        }

        for (const p of payments) {
            if (p.status === 'paid') {
                totalRevenue += p.amount || 0;
                paidCount++;

                // Add to monthly breakdown (paise → rupees)
                const month = (p.paidAt || p.createdAt || '').slice(0, 7);
                if (month && monthMap.hasOwnProperty(month)) {
                    monthMap[month] += (p.amount || 0) / 100;
                }
            } else if (p.status === 'failed') {
                failedCount++;
            }
        }

        const monthlyBreakdown = Object.entries(monthMap).map(([month, revenue]) => ({ month, revenue }));

        // ── Active Leases count ───────────────────────────────────────────────
        let activeLeases = 0;
        if (leasesCol) {
            const leasesSnap = await leasesCol
                .where('ownerId', '==', ownerId)
                .where('status', '==', 'active')
                .get();
            activeLeases = leasesSnap.size;
        }

        // ── Maintenance Tickets ───────────────────────────────────────────────
        let openTickets = 0;
        let maintenanceList = [];
        if (maintenanceCol) {
            const mSnap = await maintenanceCol
                .where('ownerId', '==', ownerId)
                .get();
            openTickets = mSnap.docs.filter(d => d.data().status !== 'completed').length;
            maintenanceList = mSnap.docs.map(d => d.data());
        }

        // ── AI Analysis via Python ───────────────────────────────────────────
        let aiInsight = "Syncing insights...";
        try {
            const { spawnSync } = require('child_process');
            const path = require('path');
            const pythonInput = JSON.stringify({
                payments: payments.filter(p => p.status === 'paid'),
                maintenance: maintenanceList
            });
            
            // Use local venv python if available, otherwise fallback to system python3
            const venvPath = path.join(process.cwd(), '.venv', 'bin', 'python3');
            const pythonCmd = require('fs').existsSync(venvPath) ? venvPath : 'python3';

            const pythonProcess = spawnSync(pythonCmd, ['analytics_processor.py', pythonInput], {
                encoding: 'utf-8'
            });

            if (pythonProcess.stdout) {
                aiInsight = pythonProcess.stdout.trim();
            } else if (pythonProcess.stderr) {
                console.warn('[Analytics] Python Error:', pythonProcess.stderr);
            }
        } catch (pyErr) {
            console.error('[Analytics] Failed to run python processor:', pyErr.message);
        }

        res.json({
            totalRevenue: totalRevenue / 100,   // Convert paise → rupees
            paidCount,
            failedCount,
            activeLeases,
            openTickets,
            monthlyBreakdown,
            aiInsight
        });
    } catch (err) {
        console.error('[Analytics] GET summary error:', err.message);
        res.status(500).json({ error: 'Failed to compute analytics' });
    }
});

module.exports = { router };
