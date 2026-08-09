const { GoogleGenAI } = require('@google/genai');
const { BrowserWindow, ipcMain, desktopCapturer } = require('electron');
const { getSystemPrompt } = require('./prompts');
const { getApiKey, getPreferences } = require('../storage');
const { startTransportLog, logTransportEvent, closeTransportLog } = require('./transportLogger');

const DEFAULT_MODEL = 'gemini-3.6-flash';

// Keep the resent context bounded — HTTP calls resend the whole history each turn
const MAX_HISTORY_CHARS = 42000;

// Screenshots the user may attach to one turn. Enough for a scrolled problem
// statement or a judge panel plus the failing code, without ballooning the
// payload on every debug round.
const MAX_ATTACHED_IMAGES = 3;

// Used when a screenshot is sent with no accompanying text.
const MANUAL_ANALYSIS_PROMPT = 'Answer the question shown in these screenshots.';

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

// A session is a list of independent questions rather than one running
// conversation. Each question owns its own contents, so answering question 3
// never sees question 1 — which is how an OA actually works, and keeps the
// resent payload small. Follow-ups attach to whichever question is active.
// Shape: [{ id, contents: [{ role: 'user' | 'model', parts: [...] }] }]
let questions = [];
let activeQuestionIndex = -1;

// Starts a fresh, empty context and makes it active. Returns its index.
//
// `phase` drives which pipeline a send goes to:
//   fresh     — not analysed yet; the full question pipeline runs (once)
//   debugging — a coding question was answered; sends go to the debugger
//   answered  — an MCQ was answered; sends are plain follow-ups
function startNewQuestion() {
    questions.push({ id: `q${Date.now()}`, contents: [], phase: 'fresh', questionType: null });
    activeQuestionIndex = questions.length - 1;
    console.log(`[question] new question ${activeQuestionIndex + 1} of ${questions.length} — phase: fresh`);
    return activeQuestionIndex;
}

// Follow-ups and screenshots land on the question the user is viewing, so
// navigating back and asking again continues that question's context.
function setActiveQuestion(index) {
    if (index < 0 || index >= questions.length) return false;
    activeQuestionIndex = index;
    return true;
}

function getActiveQuestion() {
    if (activeQuestionIndex < 0) startNewQuestion();
    return questions[activeQuestionIndex];
}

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
    questions = [];
    activeQuestionIndex = -1;
    startNewQuestion();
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

function isSessionActive() {
    return sessionActive;
}

// Records a finished screenshot turn. The OA pipeline runs its own multi-step
// flow instead of sendMessageToGemini, so it calls this to land the result in
// the same history and persistence path every other turn uses.
function recordScreenTurn(images, questionText, finalAnswer, model, questionType = null) {
    const parts = toImageParts(images);
    parts.push({ text: questionText });

    const question = getActiveQuestion();
    question.contents.push({ role: 'user', parts });
    question.contents = trimModelContents(question.contents);
    question.contents.push({ role: 'model', parts: [{ text: finalAnswer }] });

    // The analysis pipeline runs once per question. Recording its result is
    // what closes that door and opens the debugger.
    if (questionType) {
        question.questionType = questionType;
        question.phase = questionType === 'coding' ? 'debugging' : 'answered';
        console.log(`[question] question ${activeQuestionIndex + 1} -> phase: ${question.phase} (${questionType})`);
        sendToRenderer('question-phase-changed', { index: activeQuestionIndex, phase: question.phase, questionType });
    }

    saveScreenAnalysis(questionText, finalAnswer, model);
}

// Records a finished repair turn. Mirrors recordScreenTurn but keeps the
// question in debugging phase and uses the pinned-anchor trim, so the original
// problem statement survives however many rounds it takes.
function recordDebugTurn(images, userText, finalAnswer, model) {
    const parts = toImageParts(images);
    parts.push({ text: userText });

    const question = getActiveQuestion();
    question.contents.push({ role: 'user', parts });
    question.contents = trimDebugContents(question.contents);
    question.contents.push({ role: 'model', parts: [{ text: finalAnswer }] });

    saveScreenAnalysis(userText, finalAnswer, model);
}

function getActiveQuestionPhase() {
    return activeQuestionIndex < 0 ? 'fresh' : questions[activeQuestionIndex].phase;
}

// The debugger reads the question's history to build its request; it does not
// mutate it (recordDebugTurn does that once an answer is in hand).
function getActiveQuestionContents() {
    return getActiveQuestion().contents;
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

// Debugger-mode trimming. trimModelContents keeps the NEWEST turns and drops
// the oldest, which in a debug thread means the original problem screenshot —
// the one thing the debugger must never lose — is evicted first. A few repair
// rounds in, the model would be fixing code whose requirements it can no longer
// see.
//
// So: pin the first user turn, fill the rest of the budget from the newest
// turns backwards, and strip images from everything in between. That bounds a
// request at 1 problem screenshot + MAX_ATTACHED_IMAGES current ones, however
// many rounds have happened.
function trimDebugContents(contents, maxChars = MAX_HISTORY_CHARS) {
    if (!contents || contents.length <= 2) return contents || [];

    const anchor = contents[0];
    const rest = contents.slice(1);

    let totalChars = contentChars(anchor);
    const kept = [];

    for (let i = rest.length - 1; i >= 0; i--) {
        const entry = rest[i];
        const entryChars = contentChars(entry);
        if (kept.length > 0 && totalChars + entryChars > maxChars) break;
        totalChars += entryChars;
        kept.unshift(entry);
    }

    // Only the anchor and the newest user turn keep their images.
    const lastUserIndex = kept.map(entry => entry.role).lastIndexOf('user');
    const trimmed = kept.map((entry, i) => (i === lastUserIndex ? entry : stripImages(entry)));

    const dropped = rest.length - kept.length;
    if (dropped > 0) {
        console.log(`[debug] context: pinned the problem statement, dropped ${dropped} older turn(s) to fit the budget`);
    }

    return [anchor, ...trimmed];
}

function stripImages(entry) {
    const textParts = (entry.parts || []).filter(part => !part.inlineData);
    // A turn that was nothing but images still needs a part, or the API rejects it
    if (textParts.length === 0) return { role: entry.role, parts: [{ text: '(screenshot from an earlier turn)' }] };
    return { role: entry.role, parts: textParts };
}

function toImageParts(images) {
    return (images || []).filter(Boolean).map(data => ({ inlineData: { mimeType: 'image/jpeg', data } }));
}

// Renderer input crosses the IPC boundary, so it is validated rather than
// trusted: strings only, big enough to be a real frame, capped at the limit.
function validateImages(images) {
    if (!Array.isArray(images)) return [];
    const valid = [];
    for (const data of images) {
        if (typeof data !== 'string' || data.length < 100) {
            console.warn('[route] dropped an invalid image attachment');
            continue;
        }
        if (Buffer.from(data, 'base64').length < 1000) {
            console.warn('[route] dropped an image attachment that was too small to be a real frame');
            continue;
        }
        valid.push(data);
        if (valid.length === MAX_ATTACHED_IMAGES) break;
    }
    return valid;
}

// No socket to open — a session is just prompt + model + fresh history
async function initializeGeminiSession(apiKey, customPrompt = '', profile = 'oa', model = DEFAULT_MODEL) {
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

// The plain single-call path: MCQ follow-ups, text-only sends on a fresh
// question, and the fallback whenever a pipeline fails. `images` accepts a
// single base64 string or an array; when present the turn is treated as a
// screen analysis rather than a plain conversation turn.
async function sendMessageToGemini(text, images = null) {
    if (!sessionActive) {
        return { success: false, error: 'No active session' };
    }

    const apiKey = getApiKey();
    if (!apiKey) {
        return { success: false, error: 'No API key configured' };
    }

    const imageList = Array.isArray(images) ? images : images ? [images] : [];
    const parts = toImageParts(imageList);
    parts.push({ text });

    const question = getActiveQuestion();
    question.contents.push({ role: 'user', parts });
    // Debug threads must keep the problem statement pinned; everything else can
    // use the plain newest-wins trim.
    question.contents = question.phase === 'debugging' ? trimDebugContents(question.contents) : trimModelContents(question.contents);

    try {
        const ai = new GoogleGenAI({ apiKey });

        console.log(`[chat] sending ${imageList.length} image(s) + text to ${currentModel} (streaming)...`);
        logTransportEvent('gemini.request', { model: currentModel, imageCount: imageList.length });

        const response = await ai.models.generateContentStream({
            model: currentModel,
            contents: question.contents,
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
            question.contents.pop();
            const message = 'Model returned an empty response.';
            sendToRenderer('new-response', `Error: ${message}`);
            return { success: false, error: message };
        }

        question.contents.push({ role: 'model', parts: [{ text: fullText }] });

        if (imageList.length > 0) {
            saveScreenAnalysis(text, fullText, currentModel);
        } else {
            saveConversationTurn(text, fullText);
        }

        console.log(`[chat] response completed from ${currentModel}`);
        sendToRenderer('update-status', 'Ready');
        return { success: true, text: fullText, model: currentModel };
    } catch (error) {
        // Keep history clean so a failed turn doesn't poison the next request
        question.contents.pop();
        console.error('Error calling Gemini:', error);
        sendToRenderer('update-status', 'Error: ' + error.message);
        return { success: false, error: error.message };
    }
}

function setupGeminiIpcHandlers() {
    ipcMain.handle('initialize-gemini', async (event, apiKey, customPrompt, profile = 'oa', model = DEFAULT_MODEL) => {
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

    // The single send path. Which pipeline runs is decided here, from the active
    // question's phase — the renderer never chooses.
    //
    //   fresh     + image(s) -> runQuestionPipeline   (the one full analysis)
    //   fresh     + text     -> sendMessageToGemini   (nothing to classify)
    //   debugging + anything -> runDebugPipeline
    //   answered  + anything -> sendMessageToGemini   (MCQ follow-up)
    ipcMain.handle('send-question-input', async (event, { images = [], text = '' } = {}) => {
        try {
            if (!sessionActive) {
                return { success: false, error: 'No active session' };
            }

            const valid = validateImages(images);
            const trimmedText = typeof text === 'string' ? text.trim() : '';

            if (valid.length === 0 && !trimmedText) {
                return { success: false, error: 'Nothing to send' };
            }

            const question = getActiveQuestion();
            console.log(
                `[route] question ${activeQuestionIndex + 1}, phase '${question.phase}', ` +
                    `${valid.length} image(s), ${trimmedText ? `${trimmedText.length} chars of text` : 'no text'}`
            );

            if (question.phase === 'debugging') {
                console.log('[route] -> debugger');
                const { runDebugPipeline } = require('./pipeline');
                return await runDebugPipeline(valid, trimmedText);
            }

            if (question.phase === 'fresh' && valid.length > 0) {
                console.log('[route] -> question pipeline (first and only analysis for this question)');
                const { runQuestionPipeline } = require('./pipeline');
                return await runQuestionPipeline(valid, trimmedText || MANUAL_ANALYSIS_PROMPT);
            }

            console.log(`[route] -> plain follow-up (${question.phase === 'answered' ? 'MCQ answered' : 'no screenshot to analyse yet'})`);
            return await sendMessageToGemini(trimmedText || 'Explain what is on this screen.', valid);
        } catch (error) {
            console.error('[route] send failed:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('close-session', async event => {
        try {
            sessionActive = false;
            questions = [];
            activeQuestionIndex = -1;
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

    // Drops the current question's context and opens an empty one. The session,
    // system prompt and model all stay as they are.
    ipcMain.handle('start-new-question', async event => {
        try {
            if (!sessionActive) {
                return { success: false, error: 'No active session' };
            }
            const index = startNewQuestion();
            return { success: true, index, total: questions.length };
        } catch (error) {
            console.error('Error starting new question:', error);
            return { success: false, error: error.message };
        }
    });

    // Called when the user navigates between questions, so a follow-up typed
    // while viewing an older question continues that question.
    ipcMain.handle('set-active-question', async (event, index) => {
        if (!Number.isInteger(index)) {
            return { success: false, error: 'Invalid question index' };
        }
        return { success: setActiveQuestion(index) };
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
    isSessionActive,
    recordScreenTurn,
    recordDebugTurn,
    getActiveQuestionPhase,
    getActiveQuestionContents,
    startNewQuestion,
    setActiveQuestion,
    trimDebugContents,
    validateImages,
    MAX_ATTACHED_IMAGES,
};
