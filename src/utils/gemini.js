const { GoogleGenAI } = require('@google/genai');
const { BrowserWindow, ipcMain, desktopCapturer } = require('electron');
const { getSystemPrompt } = require('./prompts');
const { getApiKey, getPreferences } = require('../storage');
const { startTransportLog, logTransportEvent, closeTransportLog } = require('./transportLogger');

const DEFAULT_MODEL = 'gemini-3.6-flash';

// Keep the resent context bounded — HTTP calls resend the whole history each turn
const MAX_HISTORY_CHARS = 42000;

// Conversation tracking variables
let currentSessionId = null;
let conversationHistory = [];
let screenAnalysisHistory = [];
let currentProfile = null;
let currentCustomPrompt = null;
let currentSystemPrompt = null;
let currentModel = DEFAULT_MODEL;
let currentTools = [];
let sessionActive = false;

// Contents sent to the model: [{ role: 'user' | 'model', parts: [...] }]
let modelContents = [];

function sendToRenderer(channel, data) {
    const windows = BrowserWindow.getAllWindows();
    if (windows.length > 0) {
        windows[0].webContents.send(channel, data);
    }
}

// Conversation management functions
function initializeNewSession(profile = null, customPrompt = null) {
    currentSessionId = Date.now().toString();
    startTransportLog(currentSessionId);
    conversationHistory = [];
    screenAnalysisHistory = [];
    modelContents = [];
    currentProfile = profile;
    currentCustomPrompt = customPrompt;
    console.log('New conversation session started:', currentSessionId, 'profile:', profile);

    // Save initial session with profile context
    if (profile) {
        sendToRenderer('save-session-context', {
            sessionId: currentSessionId,
            profile: profile,
            customPrompt: customPrompt || '',
        });
    }
}

function saveConversationTurn(transcription, aiResponse) {
    if (!currentSessionId) {
        initializeNewSession();
    }

    const conversationTurn = {
        timestamp: Date.now(),
        transcription: transcription.trim(),
        ai_response: aiResponse.trim(),
    };

    conversationHistory.push(conversationTurn);
    console.log('Saved conversation turn:', conversationTurn);

    // Send to renderer to persist
    sendToRenderer('save-conversation-turn', {
        sessionId: currentSessionId,
        turn: conversationTurn,
        fullHistory: conversationHistory,
    });
}

function saveScreenAnalysis(prompt, response, model) {
    if (!currentSessionId) {
        initializeNewSession();
    }

    const analysisEntry = {
        timestamp: Date.now(),
        prompt: prompt,
        response: response.trim(),
        model: model,
    };

    screenAnalysisHistory.push(analysisEntry);
    console.log('Saved screen analysis:', analysisEntry);

    // Send to renderer to save
    sendToRenderer('save-screen-analysis', {
        sessionId: currentSessionId,
        analysis: analysisEntry,
        fullHistory: screenAnalysisHistory,
        profile: currentProfile,
        customPrompt: currentCustomPrompt,
    });
}

function getCurrentSessionData() {
    return {
        sessionId: currentSessionId,
        history: conversationHistory,
    };
}

async function getEnabledTools() {
    const tools = [];

    // Check if Google Search is enabled (default: true)
    const googleSearchEnabled = await getStoredSetting('googleSearchEnabled', 'true');
    console.log('Google Search enabled:', googleSearchEnabled);

    if (googleSearchEnabled === 'true') {
        tools.push({ googleSearch: {} });
        console.log('Added Google Search tool');
    } else {
        console.log('Google Search tool disabled');
    }

    return tools;
}

async function getStoredSetting(key, defaultValue) {
    try {
        const windows = BrowserWindow.getAllWindows();
        if (windows.length > 0) {
            // Wait a bit for the renderer to be ready
            await new Promise(resolve => setTimeout(resolve, 100));

            // Try to get setting from renderer process localStorage
            const value = await windows[0].webContents.executeJavaScript(`
                (function() {
                    try {
                        if (typeof localStorage === 'undefined') {
                            console.log('localStorage not available yet for ${key}');
                            return '${defaultValue}';
                        }
                        const stored = localStorage.getItem('${key}');
                        console.log('Retrieved setting ${key}:', stored);
                        return stored || '${defaultValue}';
                    } catch (e) {
                        console.error('Error accessing localStorage for ${key}:', e);
                        return '${defaultValue}';
                    }
                })()
            `);
            return value;
        }
    } catch (error) {
        console.error('Error getting stored setting for', key, ':', error.message);
    }
    console.log('Using default value for', key, ':', defaultValue);
    return defaultValue;
}

// Rough character count of a contents entry, for history trimming
function contentChars(entry) {
    return (entry.parts || []).reduce((total, part) => {
        if (part.text) return total + part.text.length;
        // Treat an inline image as a flat cost so a few screenshots can't evict all text
        if (part.inlineData) return total + 2000;
        return total;
    }, 0);
}

// Drop the oldest turns until the payload fits, keeping the newest ones
function trimModelContents(contents, maxChars = MAX_HISTORY_CHARS) {
    if (!contents || contents.length === 0) return [];

    let totalChars = 0;
    const trimmed = [];

    for (let i = contents.length - 1; i >= 0; i--) {
        const entry = contents[i];
        const entryChars = contentChars(entry);

        if (trimmed.length > 0 && totalChars + entryChars > maxChars) break;
        totalChars += entryChars;
        trimmed.unshift(entry);
    }

    // Gemini rejects a contents array that opens on a model turn
    while (trimmed.length > 0 && trimmed[0].role === 'model') {
        trimmed.shift();
    }

    return trimmed;
}

// No socket to open — a session is just prompt + model + fresh history
async function initializeGeminiSession(apiKey, customPrompt = '', profile = 'interview', model = DEFAULT_MODEL) {
    sendToRenderer('session-initializing', true);

    try {
        if (!apiKey) {
            throw new Error('No API key configured');
        }

        currentTools = await getEnabledTools();
        const googleSearchEnabled = currentTools.some(tool => tool.googleSearch);

        currentSystemPrompt = getSystemPrompt(profile, customPrompt, googleSearchEnabled);
        currentModel = model || DEFAULT_MODEL;

        initializeNewSession(profile, customPrompt);
        sessionActive = true;

        logTransportEvent('gemini.session.started', { model: currentModel, profile });
        sendToRenderer('update-status', 'Ready');
        return true;
    } catch (error) {
        console.error('Error initializing Gemini session:', error);
        sendToRenderer('update-status', 'Error: ' + error.message);
        return false;
    } finally {
        sendToRenderer('session-initializing', false);
    }
}

// The single request path. `imageBase64` is optional; when present the turn is
// treated as a screen analysis rather than a plain conversation turn.
async function sendMessageToGemini(text, imageBase64 = null) {
    if (!sessionActive) {
        return { success: false, error: 'No active session' };
    }

    const apiKey = getApiKey();
    if (!apiKey) {
        return { success: false, error: 'No API key configured' };
    }

    const parts = [];
    if (imageBase64) {
        parts.push({ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } });
    }
    parts.push({ text });

    const userEntry = { role: 'user', parts };
    modelContents.push(userEntry);
    modelContents = trimModelContents(modelContents);

    try {
        const ai = new GoogleGenAI({ apiKey });

        console.log(`Sending ${imageBase64 ? 'image + text' : 'text'} to ${currentModel} (streaming)...`);
        logTransportEvent('gemini.request', { model: currentModel, hasImage: Boolean(imageBase64) });

        const response = await ai.models.generateContentStream({
            model: currentModel,
            contents: modelContents,
            config: {
                systemInstruction: currentSystemPrompt,
                ...(currentTools.length > 0 ? { tools: currentTools } : {}),
            },
        });

        let fullText = '';
        let isFirst = true;
        for await (const chunk of response) {
            const chunkText = chunk.text;
            if (chunkText) {
                fullText += chunkText;
                sendToRenderer(isFirst ? 'new-response' : 'update-response', fullText);
                isFirst = false;
            }
        }

        if (!fullText.trim()) {
            // Nothing came back — drop the user turn so it isn't resent forever
            modelContents.pop();
            const message = 'Model returned an empty response.';
            sendToRenderer('new-response', `Error: ${message}`);
            return { success: false, error: message };
        }

        modelContents.push({ role: 'model', parts: [{ text: fullText }] });

        if (imageBase64) {
            saveScreenAnalysis(text, fullText, currentModel);
        } else {
            saveConversationTurn(text, fullText);
        }

        console.log(`Response completed from ${currentModel}`);
        sendToRenderer('update-status', 'Ready');
        return { success: true, text: fullText, model: currentModel };
    } catch (error) {
        // Keep history clean so a failed turn doesn't poison the next request
        modelContents.pop();
        console.error('Error calling Gemini:', error);
        sendToRenderer('update-status', 'Error: ' + error.message);
        return { success: false, error: error.message };
    }
}

function setupGeminiIpcHandlers() {
    ipcMain.handle('initialize-gemini', async (event, apiKey, customPrompt, profile = 'interview', model = DEFAULT_MODEL) => {
        return await initializeGeminiSession(apiKey, customPrompt, profile, model);
    });

    // Grab a single frame on demand — nothing is captured between calls
    ipcMain.handle('capture-screenshot', async (event, quality) => {
        try {
            const sources = await desktopCapturer.getSources({
                types: ['screen'],
                thumbnailSize: { width: 1280, height: 800 },
            });

            if (!sources.length) {
                return { success: false, error: 'No screen source available' };
            }

            const jpegQuality = { low: 40, medium: 65, high: 90 }[quality] ?? 65;
            const data = sources[0].thumbnail.toJPEG(jpegQuality).toString('base64');
            return { success: true, data };
        } catch (error) {
            console.error('Error capturing screenshot:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('send-image-content', async (event, { data, prompt }) => {
        try {
            if (!data || typeof data !== 'string') {
                console.error('Invalid image data received');
                return { success: false, error: 'Invalid image data' };
            }

            const buffer = Buffer.from(data, 'base64');
            if (buffer.length < 1000) {
                console.error(`Image buffer too small: ${buffer.length} bytes`);
                return { success: false, error: 'Image buffer too small' };
            }

            return await sendMessageToGemini(prompt, data);
        } catch (error) {
            console.error('Error sending image:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('send-text-message', async (event, text) => {
        if (!text || typeof text !== 'string' || text.trim().length === 0) {
            return { success: false, error: 'Invalid text message' };
        }

        return await sendMessageToGemini(text.trim());
    });

    ipcMain.handle('close-session', async event => {
        try {
            sessionActive = false;
            modelContents = [];
            currentSystemPrompt = null;
            currentTools = [];
            closeTransportLog();
            return { success: true };
        } catch (error) {
            console.error('Error closing session:', error);
            return { success: false, error: error.message };
        }
    });

    // Conversation history IPC handlers
    ipcMain.handle('get-current-session', async event => {
        try {
            return { success: true, data: getCurrentSessionData() };
        } catch (error) {
            console.error('Error getting current session:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('start-new-session', async event => {
        try {
            initializeNewSession();
            return { success: true, sessionId: currentSessionId };
        } catch (error) {
            console.error('Error starting new session:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('update-google-search-setting', async (event, enabled) => {
        try {
            console.log('Google Search setting updated to:', enabled);
            // Applies to the next session; the current one keeps the tools it started with
            return { success: true };
        } catch (error) {
            console.error('Error updating Google Search setting:', error);
            return { success: false, error: error.message };
        }
    });
}

module.exports = {
    DEFAULT_MODEL,
    initializeGeminiSession,
    sendMessageToGemini,
    getEnabledTools,
    getStoredSetting,
    sendToRenderer,
    initializeNewSession,
    saveConversationTurn,
    getCurrentSessionData,
    setupGeminiIpcHandlers,
};
