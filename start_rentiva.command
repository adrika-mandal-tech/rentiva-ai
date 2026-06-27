#!/bin/bash

# ==========================================
# RENTIVA.ai - One Click Startup Script
# ==========================================

# Move into the directory where this script is located
cd "$(dirname "$0")"

echo "=========================================="
echo "    Starting RENTIVA.ai Environment       "
echo "=========================================="
echo "Initializing AI Data Analyst and Server..."

# Kill any stuck node or python processes on our ports just in case
lsof -ti:3005 | xargs kill -9 2>/dev/null
lsof -ti:8501 | xargs kill -9 2>/dev/null
lsof -ti:5005 | xargs kill -9 2>/dev/null

# Start the dev server in the background
npm run dev &
SERVER_PID=$!

echo "Waiting for backend services to boot..."
sleep 4

echo "Opening RENTIVA.ai in your default browser..."
# Use 'open' on Mac to launch the default browser
open "http://localhost:3005/analytics.html"

echo ""
echo "======================================================"
echo "🟢 SYSTEM IS ONLINE"
echo "Press CTRL+C in this terminal window to stop the server."
echo "======================================================"

# Wait for the background process so the terminal stays open
wait $SERVER_PID
