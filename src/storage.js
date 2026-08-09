const fs = require('fs');
const path = require('path');
const os = require('os');

const CONFIG_VERSION = 1;

// Bumped when a stored preference needs rewriting. `getPreferences()` merges
// saved values OVER the defaults, so changing a default alone never reaches an
// existing install — the stale saved value keeps winning.
const PREFERENCES_VERSION = 2;

// Profiles that existed before the app narrowed to Online Assessments.
const REMOVED_PROFILES = ['interview', 'sales', 'meeting', 'presentation', 'negotiation', 'exam'];

// Default values
const DEFAULT_CONFIG = {
    configVersion: CONFIG_VERSION,
    onboarded: false,
    layout: 'normal',
};

const DEFAULT_CREDENTIALS = {
    apiKey: '',
};

const DEFAULT_PREFERENCES = {
    customPrompt: '',
    // Answers, web search and typed chat. Must support image input + googleSearch.
    selectedGeminiModel: 'gemini-3.6-flash',
    // Screenshot classifier only — a cheap call, so it defaults to the lite model.
    classifierModel: 'gemini-3.5-flash-lite',
    selectedProfile: 'oa',
    selectedImageQuality: 'medium',
    advancedMode: false,
    fontSize: 'medium',
    backgroundTransparency: 0.8,
    googleSearchEnabled: true,
    preferencesVersion: PREFERENCES_VERSION,
};

const DEFAULT_KEYBINDS = null; // null means use system defaults

// Get the config directory path based on OS
function getConfigDir() {
    const platform = os.platform();
    let configDir;

    if (platform === 'win32') {
        configDir = path.join(os.homedir(), 'AppData', 'Roaming', 'onlyfaang-config');
    } else if (platform === 'darwin') {
        configDir = path.join(os.homedir(), 'Library', 'Application Support', 'onlyfaang-config');
    } else {
        configDir = path.join(os.homedir(), '.config', 'onlyfaang-config');
    }

    return configDir;
}

// Pre-rename location, kept only so existing installs can be migrated once
function getLegacyConfigDir() {
    return getConfigDir().replace(/onlyfaang-config$/, 'cheating-daddy-config');
}

// One-time move of the old config directory to the new name. Runs before any
// reads, so the API key, preferences, and session history survive the rename.
function migrateLegacyConfigDir() {
    const configDir = getConfigDir();
    const legacyDir = getLegacyConfigDir();

    if (configDir === legacyDir) return false;
    if (fs.existsSync(configDir)) return false;
    if (!fs.existsSync(legacyDir)) return false;

    try {
        fs.renameSync(legacyDir, configDir);
        console.log('Migrated config directory from cheating-daddy-config to onlyfaang-config');
        return true;
    } catch (error) {
        console.error('Could not migrate legacy config directory:', error.message);
        return false;
    }
}

// File paths
function getConfigPath() {
    return path.join(getConfigDir(), 'config.json');
}

function getCredentialsPath() {
    return path.join(getConfigDir(), 'credentials.json');
}

function getPreferencesPath() {
    return path.join(getConfigDir(), 'preferences.json');
}

function getKeybindsPath() {
    return path.join(getConfigDir(), 'keybinds.json');
}

function getHistoryDir() {
    return path.join(getConfigDir(), 'history');
}

// Helper to read JSON file safely
function readJsonFile(filePath, defaultValue) {
    try {
        if (fs.existsSync(filePath)) {
            const data = fs.readFileSync(filePath, 'utf8');
            return JSON.parse(data);
        }
    } catch (error) {
        console.warn(`Error reading ${filePath}:`, error.message);
    }
    return defaultValue;
}

// Helper to write JSON file safely
function writeJsonFile(filePath, data) {
    try {
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (error) {
        console.error(`Error writing ${filePath}:`, error.message);
        return false;
    }
}

// Check if we need to reset (no configVersion or wrong version)
function needsReset() {
    const configPath = getConfigPath();
    if (!fs.existsSync(configPath)) {
        return true;
    }

    try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        return !config.configVersion || config.configVersion !== CONFIG_VERSION;
    } catch {
        return true;
    }
}

// Wipe and reinitialize the config directory
function resetConfigDir() {
    const configDir = getConfigDir();

    console.log('Resetting config directory...');

    // Remove existing directory if it exists
    if (fs.existsSync(configDir)) {
        fs.rmSync(configDir, { recursive: true, force: true });
    }

    // Create fresh directory structure
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(getHistoryDir(), { recursive: true });

    // Initialize with defaults
    writeJsonFile(getConfigPath(), DEFAULT_CONFIG);
    writeJsonFile(getCredentialsPath(), DEFAULT_CREDENTIALS);
    writeJsonFile(getPreferencesPath(), DEFAULT_PREFERENCES);

    console.log('Config directory initialized with defaults');
}

// One-time rewrite of preferences left behind by older versions. Returns the
// list of changes made, so startup can report them.
function migratePreferences() {
    const saved = readJsonFile(getPreferencesPath(), null);
    if (!saved) return []; // fresh install — defaults already correct

    if (saved.preferencesVersion >= PREFERENCES_VERSION) return [];

    const changes = [];
    const updated = { ...saved };

    // The profile system collapsed to a single 'oa' profile. A stale value here
    // still answered questions (getSystemPrompt falls back to 'oa'), but it was
    // recorded in session history and shown in the UI as an unknown label.
    if (REMOVED_PROFILES.includes(updated.selectedProfile)) {
        changes.push(`selectedProfile '${updated.selectedProfile}' -> 'oa'`);
        updated.selectedProfile = 'oa';
    }

    // googleSearchEnabled used to default to false here while gemini.js
    // defaulted the same setting to true, so a stored false is far more likely
    // to be that inconsistency than a deliberate choice. The pipeline's whole
    // web-search branch is dead while it is off. Migrated once only — turning
    // it off in Settings afterwards sticks, because the version is stamped.
    if (updated.googleSearchEnabled === false) {
        changes.push('googleSearchEnabled false -> true (was an inconsistent default)');
        updated.googleSearchEnabled = true;
    }

    updated.preferencesVersion = PREFERENCES_VERSION;
    writeJsonFile(getPreferencesPath(), updated);
    return changes;
}

// Initialize storage - call this on app startup
function initializeStorage() {
    // Must run before needsReset() reads config.json from the new location
    migrateLegacyConfigDir();

    if (needsReset()) {
        resetConfigDir();
    } else {
        // Ensure history directory exists
        const historyDir = getHistoryDir();
        if (!fs.existsSync(historyDir)) {
            fs.mkdirSync(historyDir, { recursive: true });
        }
    }

    const changes = migratePreferences();
    changes.forEach(change => console.log('Migrated preference:', change));
}

// ============ CONFIG ============

function getConfig() {
    const saved = readJsonFile(getConfigPath(), {});
    return { ...DEFAULT_CONFIG, ...saved };
}

function setConfig(config) {
    const current = getConfig();
    const updated = { ...current, ...config, configVersion: CONFIG_VERSION };
    return writeJsonFile(getConfigPath(), updated);
}

function updateConfig(key, value) {
    const config = getConfig();
    config[key] = value;
    return writeJsonFile(getConfigPath(), config);
}

// ============ CREDENTIALS ============

function getCredentials() {
    return readJsonFile(getCredentialsPath(), DEFAULT_CREDENTIALS);
}

function setCredentials(credentials) {
    const current = getCredentials();
    const updated = { ...current, ...credentials };
    return writeJsonFile(getCredentialsPath(), updated);
}

function getApiKey() {
    return getCredentials().apiKey || '';
}

function setApiKey(apiKey) {
    return setCredentials({ apiKey });
}

// ============ PREFERENCES ============

function getPreferences() {
    const saved = readJsonFile(getPreferencesPath(), {});
    return { ...DEFAULT_PREFERENCES, ...saved };
}

function setPreferences(preferences) {
    const current = getPreferences();
    const updated = { ...current, ...preferences };
    return writeJsonFile(getPreferencesPath(), updated);
}

function updatePreference(key, value) {
    const preferences = getPreferences();
    preferences[key] = value;
    return writeJsonFile(getPreferencesPath(), preferences);
}

// ============ KEYBINDS ============

function getKeybinds() {
    return readJsonFile(getKeybindsPath(), DEFAULT_KEYBINDS);
}

function setKeybinds(keybinds) {
    return writeJsonFile(getKeybindsPath(), keybinds);
}

// ============ HISTORY ============

function getSessionPath(sessionId) {
    return path.join(getHistoryDir(), `${sessionId}.json`);
}

function saveSession(sessionId, data) {
    const sessionPath = getSessionPath(sessionId);

    // Load existing session to preserve metadata
    const existingSession = readJsonFile(sessionPath, null);

    const sessionData = {
        sessionId,
        createdAt: existingSession?.createdAt || parseInt(sessionId),
        lastUpdated: Date.now(),
        // Profile context - set once when session starts
        profile: data.profile || existingSession?.profile || null,
        customPrompt: data.customPrompt || existingSession?.customPrompt || null,
        // Conversation data
        conversationHistory: data.conversationHistory || existingSession?.conversationHistory || [],
        screenAnalysisHistory: data.screenAnalysisHistory || existingSession?.screenAnalysisHistory || [],
    };
    return writeJsonFile(sessionPath, sessionData);
}

function getSession(sessionId) {
    return readJsonFile(getSessionPath(sessionId), null);
}

function getAllSessions() {
    const historyDir = getHistoryDir();

    try {
        if (!fs.existsSync(historyDir)) {
            return [];
        }

        const files = fs
            .readdirSync(historyDir)
            .filter(f => f.endsWith('.json'))
            .sort((a, b) => {
                // Sort by timestamp descending (newest first)
                const tsA = parseInt(a.replace('.json', ''));
                const tsB = parseInt(b.replace('.json', ''));
                return tsB - tsA;
            });

        return files
            .map(file => {
                const sessionId = file.replace('.json', '');
                const data = readJsonFile(path.join(historyDir, file), null);
                if (data) {
                    return {
                        sessionId,
                        createdAt: data.createdAt,
                        lastUpdated: data.lastUpdated,
                        messageCount: data.conversationHistory?.length || 0,
                        screenAnalysisCount: data.screenAnalysisHistory?.length || 0,
                        profile: data.profile || null,
                        customPrompt: data.customPrompt || null,
                    };
                }
                return null;
            })
            .filter(Boolean);
    } catch (error) {
        console.error('Error reading sessions:', error.message);
        return [];
    }
}

function deleteSession(sessionId) {
    const sessionPath = getSessionPath(sessionId);
    try {
        if (fs.existsSync(sessionPath)) {
            fs.unlinkSync(sessionPath);
            return true;
        }
    } catch (error) {
        console.error('Error deleting session:', error.message);
    }
    return false;
}

function deleteAllSessions() {
    const historyDir = getHistoryDir();
    try {
        if (fs.existsSync(historyDir)) {
            const files = fs.readdirSync(historyDir).filter(f => f.endsWith('.json'));
            files.forEach(file => {
                fs.unlinkSync(path.join(historyDir, file));
            });
        }
        return true;
    } catch (error) {
        console.error('Error deleting all sessions:', error.message);
        return false;
    }
}

// ============ CLEAR ALL DATA ============

function clearAllData() {
    resetConfigDir();
    return true;
}

module.exports = {
    // Initialization
    initializeStorage,
    getConfigDir,

    // Config
    getConfig,
    setConfig,
    updateConfig,

    // Credentials
    getCredentials,
    setCredentials,
    getApiKey,
    setApiKey,

    // Preferences
    getPreferences,
    setPreferences,
    updatePreference,

    // Keybinds
    getKeybinds,
    setKeybinds,

    // History
    saveSession,
    getSession,
    getAllSessions,
    deleteSession,
    deleteAllSessions,

    // Clear all
    clearAllData,
};
