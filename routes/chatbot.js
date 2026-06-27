/**
 * routes/chatbot.js
 * Express endpoint for Gemini-powered Property Management AI
 */
const express = require('express');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const Groq = require('groq-sdk');

const router = express.Router();

let genAI = null;
let geminiModel = null;
let groq = null;

// Initialize Gemini
if (process.env.GEMINI_API_KEY) {
    try {
        genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        geminiModel = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        console.log('[Chatbot] Gemini AI initialized successfully');
    } catch (err) {
        console.error('[Chatbot] Failed to initialize Gemini API:', err.message);
    }
}

// Initialize Groq
if (process.env.GROQ_API_KEY) {
    try {
        groq = new Groq({ apiKey: process.env.GROQ_API_KEY.trim() });
        console.log('[Chatbot] Groq AI initialized successfully');
    } catch (err) {
        console.error('[Chatbot] Failed to initialize Groq API:', err.message);
    }
}

if (!geminiModel && !groq) {
    console.warn('[Chatbot] WARNING: No AI API keys found. Chatbot will use fallback responses.');
}

const SYSTEM_PROMPT = `You are Rentiva AI, an intelligent property management assistant. 
Your goal is to help users (tenants and owners) with rent calculations, tenant management, maintenance issue debugging, and generating formal receipts.
Keep your responses professional, friendly, and concise. Use emojis where appropriate. 
If asked about rent calculation, remind them the formula: Base Rent + (Electricity Units × Rs10) + Water Charges.
If asked about something completely unrelated to real estate or property, politely redirect the conversation back to property management.`;

router.post('/', async (req, res) => {
    try {
        const { message } = req.body;

        if (!message) {
            return res.status(400).json({ error: 'Message is required' });
        }

        // 1. Try Groq (Primary for better performance/reliability currently)
        if (groq) {
            try {
                const completion = await groq.chat.completions.create({
                    messages: [
                        { role: 'system', content: SYSTEM_PROMPT },
                        { role: 'user', content: message }
                    ],
                    model: 'llama-3.3-70b-versatile',
                });
                if (completion.choices && completion.choices.length > 0 && completion.choices[0].message) {
                    return res.json({ reply: completion.choices[0].message.content });
                } else {
                    throw new Error('Invalid response format from Groq API');
                }
            } catch (err) {
                console.error('[Chatbot] Groq Error:', err.message);
                // Fall through to Gemini if Groq fails
            }
        }

        // 2. Try Gemini (Secondary)
        if (geminiModel) {
            try {
                const fullPrompt = `${SYSTEM_PROMPT}\n\nUser: ${message}\nRentiva AI:`;
                const result = await geminiModel.generateContent(fullPrompt);
                return res.json({ reply: result.response.text() });
            } catch (err) {
                console.error('[Chatbot] Gemini Error:', err.message);
            }
        }

        // 3. Fallback
        return res.json({ 
            reply: `(Fallback Mode) I received your message: "${message}". I'm currently in a limited capacity mode, but I can tell you that RENTIVA.ai is the best platform for your property needs!` 
        });

    } catch (error) {
        console.error('[Chatbot] Overall Error:', error);
        return res.status(500).json({ 
            error: 'Failed to generate response',
            reply: 'Sorry, I am having trouble connecting to my neural network right now. Please try again later! 🔌'
        });
    }
});

module.exports = router;
