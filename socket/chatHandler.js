const { db } = require('../services/firebase');
const messagesCol = db?.collection('messages');

/**
 * attachChatHandlers
 * 
 * Handles real-time messaging events via Socket.IO
 */
function attachChatHandlers(io, { connectedUsers, globalMessages }) {
    io.on('connection', (socket) => {
        // Authenticate/identify user if needed
        socket.on('identify', (userData) => {
            if (userData && userData.id) {
                connectedUsers.set(socket.id, {
                    ...userData,
                    socketId: socket.id,
                    online: true,
                    lastSeen: new Date()
                });
                console.log(`[Socket] User identified: ${userData.name} (${userData.id})`);
                
                // Join personal room for notifications
                socket.join(`user:${userData.id}`);
            }
        });

        // Join a conversation room
        socket.on('joinConversation', (conversationId) => {
            const roomName = `conv:${conversationId}`;
            socket.join(roomName);
            console.log(`[Socket] ${socket.id} joined conversation room: ${roomName}`);
        });

        // Leave a conversation room
        socket.on('leaveConversation', (conversationId) => {
            const roomName = `conv:${conversationId}`;
            socket.leave(roomName);
            console.log(`[Socket] ${socket.id} left conversation room: ${roomName}`);
        });

        // Send a message
        socket.on('sendMessage', async (data) => {
            if (!data.conversationId || !data.senderId) return;

            const message = {
                id: Date.now().toString(),
                conversationId: data.conversationId,
                senderId: data.senderId,
                senderName: data.senderName || 'User',
                content: data.content || '',
                mediaUrl: data.mediaUrl || null,
                mediaType: data.mediaType || 'text',
                status: 'sent',
                isDeleted: false,
                createdAt: new Date().toISOString(),
            };

            // Broadcast to the conversation room
            io.to(`conv:${data.conversationId}`).emit('newMessage', message);

            // If it's a 1-to-1 chat, we might want to notify the other participant via their personal room
            // but the 'newMessage' in the conv room usually handles the active participants.

            // Persist to Firestore
            if (messagesCol) {
                try {
                    await messagesCol.add(message);
                    console.log(`[Socket] Message saved to Firestore: ${message.id}`);
                } catch (err) {
                    console.error('[Socket] Firestore Save Error:', err.message);
                }
            } else {
                console.warn('[Socket] Firestore disabled. Message broadcast but not persisted.');
                globalMessages.push(message);
            }
        });

        // Typing indicator
        socket.on('typing', (data) => {
            if (data.conversationId) {
                socket.to(`conv:${data.conversationId}`).emit('userTyping', {
                    userId: data.userId,
                    isTyping: data.isTyping
                });
            }
        });

        socket.on('disconnect', () => {
            const user = connectedUsers.get(socket.id);
            if (user) {
                console.log(`[Socket] User disconnected: ${user.name}`);
                connectedUsers.delete(socket.id);
            }
        });
    });
}

module.exports = { attachChatHandlers };
