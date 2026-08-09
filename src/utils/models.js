const { ipcMain } = require('electron');
const { getApiKey } = require('../storage');

const LIST_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

// The API pages results; walk every page so the user sees the full list.
const MAX_PAGES = 10;
const PAGE_SIZE = 100;

// Strips the "models/" prefix the API returns, leaving the id you actually pass
// as `model:` in a request.
function toModelId(name) {
    return typeof name === 'string' ? name.replace(/^models\//, '') : '';
}

// Supporting generateContent isn't enough to be useful here — music, image,
// speech, robotics and computer-use models all support it too. These are the
// specialisations that can't answer a screenshotted question.
const NOT_A_CHAT_MODEL = /(-tts|-image|-live|native-audio|computer-use|robotics|translate)/;

// Nothing in the ListModels response reveals a model's lifecycle — a retired
// model is still advertised and only fails when you actually call it. This map
// combines Google's published retirement dates with direct probing.
//
// Dates are from Google's model-versions table (Agent Platform); the Developer
// API's own deprecation page lists the same retirements but has not yet
// published a shutdown date for the 2.5 line.
// Last verified: 2026-08-09.
//
//   retired    — past its retirement date, calls return 404
//   restricted — not retired, but closed to keys that didn't already have access
//   elsewhere  — works, just not on the generateContent API this app uses
//   scheduled  — callable today, with a published retirement date ahead
const MODEL_LIFECYCLE = {
    'gemini-2.0-flash': { status: 'retired', date: 'June 1, 2026', replacement: 'gemini-3.1-flash-lite' },
    'gemini-2.0-flash-001': { status: 'retired', date: 'June 1, 2026', replacement: 'gemini-3.1-flash-lite' },
    'gemini-2.0-flash-lite': { status: 'retired', date: 'June 1, 2026', replacement: 'gemini-3.1-flash-lite' },
    'gemini-2.0-flash-lite-001': { status: 'retired', date: 'June 1, 2026', replacement: 'gemini-3.1-flash-lite' },
    'gemini-3-pro-preview': { status: 'retired', date: 'March 9, 2026', replacement: 'gemini-3.1-pro-preview' },

    'gemini-2.5-pro': { status: 'restricted', date: 'October 20, 2026', replacement: 'gemini-3.5-flash' },
    'gemini-2.5-flash-lite': { status: 'restricted', date: 'October 20, 2026', replacement: 'gemini-3.1-flash-lite' },

    'gemini-omni-flash-preview': { status: 'elsewhere', date: null, replacement: null },

    // Still callable on this API — flagged so the retirement isn't a surprise.
    'gemini-2.5-flash': { status: 'scheduled', date: 'October 20, 2026', replacement: 'gemini-3.5-flash-lite' },
};

// Only these statuses mean "you cannot call it today"
const BLOCKED_STATUSES = new Set(['retired', 'restricted', 'elsewhere']);

// 'chat'  — a Gemini text/vision model; what you'd actually put in the picker
// 'other' — generates content, but for some other purpose (image, audio, Gemma…)
// 'unusable' — can't generateContent at all (embeddings, video, live-only)
function categorize(id, methods) {
    if (!methods.includes('generateContent')) return 'unusable';
    if (!id.startsWith('gemini-') || NOT_A_CHAT_MODEL.test(id)) return 'other';
    return 'chat';
}

// Sort key: newer Gemini generations first. Unversioned "-latest" aliases track
// the newest release, so they lead.
function versionRank(id) {
    const match = id.match(/^gemini-(\d+(?:\.\d+)?)/);
    if (!match) return Number.POSITIVE_INFINITY;
    return parseFloat(match[1]);
}

function normalizeModel(raw) {
    const methods = Array.isArray(raw.supportedGenerationMethods) ? raw.supportedGenerationMethods : [];
    const id = toModelId(raw.name);
    const category = categorize(id, methods);
    const lifecycle = MODEL_LIFECYCLE[id] || null;
    const blocked = Boolean(lifecycle && BLOCKED_STATUSES.has(lifecycle.status));
    return {
        id,
        displayName: raw.displayName || id,
        description: raw.description || '',
        inputTokenLimit: typeof raw.inputTokenLimit === 'number' ? raw.inputTokenLimit : null,
        outputTokenLimit: typeof raw.outputTokenLimit === 'number' ? raw.outputTokenLimit : null,
        methods,
        category,
        lifecycle,
        // Listed by the API but rejects real requests today
        available: !blocked,
        usable: category !== 'unusable' && !blocked,
    };
}

// Surfaces Google's own error text — "API key not valid" is far more useful
// than a bare status code when someone is debugging their key.
async function readApiError(response) {
    try {
        const body = await response.json();
        if (body && body.error && body.error.message) return body.error.message;
    } catch {
        // fall through to the status line
    }
    return `Request failed (HTTP ${response.status})`;
}

async function listAvailableModels() {
    const apiKey = getApiKey();
    if (!apiKey || !apiKey.trim()) {
        // Flagged separately so the view can prompt for a key instead of
        // showing this as a failure.
        return { success: false, needsApiKey: true, error: 'Add your Gemini API key first.' };
    }

    try {
        const collected = [];
        let pageToken = '';

        for (let page = 0; page < MAX_PAGES; page++) {
            const url = new URL(LIST_MODELS_URL);
            url.searchParams.set('key', apiKey);
            url.searchParams.set('pageSize', String(PAGE_SIZE));
            if (pageToken) url.searchParams.set('pageToken', pageToken);

            const response = await fetch(url, { method: 'GET' });
            if (!response.ok) {
                return { success: false, error: await readApiError(response) };
            }

            const body = await response.json();
            for (const raw of body.models || []) {
                collected.push(normalizeModel(raw));
            }

            pageToken = body.nextPageToken || '';
            if (!pageToken) break;
        }

        // Chat models first and newest-first within them, so the list opens on
        // what you'd actually pick rather than on music and robotics models.
        const order = { chat: 0, other: 1, unusable: 2 };
        collected.sort((a, b) => {
            if (order[a.category] !== order[b.category]) return order[a.category] - order[b.category];
            // Dead models sink below working ones inside their group
            if (a.available !== b.available) return a.available ? -1 : 1;
            const rank = versionRank(b.id) - versionRank(a.id);
            if (rank) return rank;
            return a.id.localeCompare(b.id, undefined, { numeric: true });
        });

        return { success: true, models: collected, fetchedAt: Date.now() };
    } catch (error) {
        console.error('Error listing models:', error);
        return { success: false, error: error.message || 'Could not reach the Gemini API' };
    }
}

function setupModelsIpcHandlers() {
    ipcMain.handle('list-available-models', async () => listAvailableModels());
}

module.exports = {
    listAvailableModels,
    setupModelsIpcHandlers,
    toModelId,
    normalizeModel,
    categorize,
    versionRank,
    MODEL_LIFECYCLE,
};
