import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';

const DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';

const DEFAULT_CLASSIFIER_MODEL = 'gemini-3.5-flash-lite';

// Every entry below was probed against the live API and confirmed to accept
// image input AND the googleSearch tool — both are required by the screenshot
// pipeline. Models the API still lists but that now return 404 (the 2.0 line,
// gemini-2.5-pro, gemini-2.5-flash-lite, gemini-3-pro-preview) are excluded.
const GEMINI_MODELS = [
    { value: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash — balanced (recommended)' },
    { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash — stable' },
    { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite — fastest, cheapest' },
    { value: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro — most capable (preview)' },
    { value: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
    { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (preview)' },
    { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash — retires Oct 20, 2026' },
    { value: 'gemini-flash-latest', label: 'Gemini Flash — alias, tracks newest' },
    { value: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite — alias, tracks newest' },
    { value: 'gemini-pro-latest', label: 'Gemini Pro — alias, tracks newest' },
];

export class MainView extends LitElement {
    static styles = css`
        * {
            font-family: var(--font);
            cursor: default;
            user-select: none;
            box-sizing: border-box;
        }

        :host {
            height: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: var(--space-xl) var(--space-lg);
        }

        .form-wrapper {
            width: 100%;
            max-width: 420px;
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
        }

        .page-title {
            font-size: var(--font-size-xl);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
            margin-bottom: var(--space-xs);
        }

        .page-title .mode-suffix {
            opacity: 0.5;
        }

        .page-subtitle {
            font-size: var(--font-size-sm);
            color: var(--text-muted);
            margin-bottom: var(--space-md);
        }

        /* ── Form controls ── */

        .form-group {
            display: flex;
            flex-direction: column;
            gap: var(--space-xs);
        }

        .config-section {
            border: 1px solid var(--border);
            border-radius: var(--radius-md);
            background: var(--bg-surface);
            overflow: hidden;
        }

        .config-summary {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: var(--space-md);
            padding: 12px 14px;
            cursor: pointer;
            list-style: none;
        }

        .config-summary::-webkit-details-marker {
            display: none;
        }

        .config-summary-text {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .config-summary-title {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-medium);
            color: var(--text-primary);
        }

        .config-summary-description {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
        }

        .config-chevron {
            width: 16px;
            height: 16px;
            color: var(--text-muted);
            transition: transform var(--transition);
        }

        .config-section[open] .config-chevron {
            transform: rotate(180deg);
        }

        .config-content {
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
            padding: 14px;
            border-top: 1px solid var(--border);
        }

        .config-note {
            padding: 10px 12px;
            border: 1px solid rgba(212, 160, 23, 0.28);
            border-radius: var(--radius-sm);
            background: rgba(212, 160, 23, 0.08);
            color: var(--text-secondary);
            font-size: var(--font-size-xs);
            line-height: var(--line-height);
        }

        .config-checkbox {
            display: flex;
            align-items: flex-start;
            gap: var(--space-sm);
            cursor: pointer;
        }

        .config-checkbox input {
            width: 16px;
            height: 16px;
            margin-top: 2px;
            padding: 0;
            accent-color: var(--accent);
            cursor: pointer;
        }

        .config-checkbox-text {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .form-label {
            font-size: var(--font-size-xs);
            font-weight: var(--font-weight-medium);
            color: var(--text-secondary);
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }

        .form-desc {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            line-height: 1.4;
            margin-top: -2px;
        }

        input,
        select,
        textarea {
            background: var(--bg-elevated);
            color: var(--text-primary);
            border: 1px solid var(--border);
            padding: 10px 12px;
            width: 100%;
            border-radius: var(--radius-sm);
            font-size: var(--font-size-sm);
            font-family: var(--font);
            transition:
                border-color var(--transition),
                box-shadow var(--transition);
        }

        input:hover:not(:focus),
        select:hover:not(:focus),
        textarea:hover:not(:focus) {
            border-color: var(--text-muted);
        }

        input:focus,
        select:focus,
        textarea:focus {
            outline: none;
            border-color: var(--accent);
            box-shadow: 0 0 0 1px var(--accent);
        }

        input::placeholder,
        textarea::placeholder {
            color: var(--text-muted);
        }

        input.error {
            border-color: var(--danger, #ef4444);
        }

        select {
            cursor: pointer;
            appearance: none;
            background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23999' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
            background-position: right 8px center;
            background-repeat: no-repeat;
            background-size: 14px;
            padding-right: 28px;
        }

        textarea {
            resize: vertical;
            min-height: 80px;
            line-height: var(--line-height);
        }

        .form-hint {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
        }

        .form-hint a,
        .form-hint span.link,
        .config-note span.link {
            color: var(--accent);
            text-decoration: none;
            cursor: pointer;
        }

        .form-hint span.link:hover,
        .config-note span.link:hover {
            text-decoration: underline;
        }

        /* ── Start button ── */

        .help-hint {
            margin-top: var(--space-sm);
            text-align: center;
            font-size: 11px;
            color: var(--text-secondary);
        }

        .help-hint kbd {
            font-family: var(--font);
            font-size: 10px;
            line-height: 1;
            padding: 2px 5px;
            margin: 0 1px;
            border-radius: 3px;
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid var(--border-strong);
            color: var(--text-primary);
        }

        .start-button {
            position: relative;
            overflow: hidden;
            background: #e8e8e8;
            color: #111111;
            border: none;
            padding: 12px var(--space-md);
            border-radius: var(--radius-sm);
            font-size: var(--font-size-base);
            font-weight: var(--font-weight-semibold);
            cursor: pointer;
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: var(--space-sm);
        }

        .start-button canvas.btn-aurora {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            z-index: 0;
        }

        .start-button canvas.btn-dither {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            z-index: 1;
            opacity: 0.1;
            mix-blend-mode: overlay;
            pointer-events: none;
            image-rendering: pixelated;
        }

        .start-button .btn-label {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: center;
            gap: var(--space-sm);
        }

        .start-button:hover {
            opacity: 0.9;
        }

        .start-button.disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        .start-button.disabled:hover {
            opacity: 0.5;
        }






            to {
                transform: translateX(270%);
            }
        }

        .shortcut-hint {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            opacity: 0.5;
            font-family: var(--font-mono);
        }

        /* ── Divider ── */




        /* ── Mode switch links ── */




        /* ── Mode option cards ── */

        .mode-cards {
            display: flex;
            gap: var(--space-sm);
        }

        .mode-card {
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 12px 14px;
            border-radius: var(--radius-md);
            border: 1px solid var(--border);
            background: var(--bg-elevated);
            cursor: pointer;
            transition:
                border-color 0.2s,
                background 0.2s;
        }

        .mode-card:hover {
            border-color: var(--text-muted);
            background: var(--bg-hover);
        }

        .mode-card-title {
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
        }

        .mode-card-desc {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            line-height: var(--line-height);
        }

        /* ── Title row with help ── */

        .title-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: var(--space-xs);
        }

        .title-row .page-title {
            margin-bottom: 0;
        }

        .help-btn {
            background: none;
            border: none;
            color: var(--text-muted);
            cursor: pointer;
            padding: 4px;
            border-radius: var(--radius-sm);
            transition: color 0.2s;
            display: flex;
            align-items: center;
        }

        .help-btn:hover {
            color: var(--text-secondary);
        }

        .help-btn * {
            pointer-events: none;
        }





        /* ── Help content ── */

        .help-content {
            display: flex;
            flex-direction: column;
            gap: var(--space-md);
            overflow-y: auto;
        }

        .help-section {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }

        .help-section-title {
            font-size: var(--font-size-xs);
            font-weight: var(--font-weight-semibold);
            color: var(--text-primary);
        }

        .help-section-text {
            font-size: var(--font-size-xs);
            color: var(--text-secondary);
            line-height: var(--line-height);
        }

        .help-code {
            font-family: var(--font-mono);
            font-size: 11px;
            background: var(--bg-hover);
            padding: 6px 8px;
            border-radius: var(--radius-sm);
            color: var(--text-primary);
            display: block;
        }

        .help-link {
            color: var(--accent);
            cursor: pointer;
            text-decoration: none;
        }

        .help-link:hover {
            text-decoration: underline;
        }

        .help-models {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .help-model {
            font-size: var(--font-size-xs);
            color: var(--text-secondary);
            display: flex;
            justify-content: space-between;
        }

        .help-model-name {
            font-family: var(--font-mono);
            font-size: 11px;
            color: var(--text-primary);
        }

        .help-divider {
            border: none;
            border-top: 1px solid var(--border);
            margin: 0;
        }



        .help-warn {
            font-size: var(--font-size-xs);
            color: var(--warning);
            line-height: var(--line-height);
        }
    `;

    static properties = {
        onStart: { type: Function },
        onExternalLink: { type: Function },
        selectedProfile: { type: String },
        onProfileChange: { type: Function },
        isInitializing: { type: Boolean },
        onNavigate: { type: Function },
        // Internal state
        _geminiKey: { state: true },
        _geminiModel: { state: true },
        _classifierModel: { state: true },
        _keyError: { state: true },
    };

    constructor() {
        super();
        this.onStart = () => {};
        this.onExternalLink = () => {};
        this.selectedProfile = 'oa';
        this.onProfileChange = () => {};
        this.isInitializing = false;

        this.onNavigate = () => {};
        this._geminiKey = '';
        this._geminiModel = DEFAULT_GEMINI_MODEL;
        this._classifierModel = DEFAULT_CLASSIFIER_MODEL;
        this._keyError = false;

        this._animId = null;
        this._time = 0;
        this._mouseX = -1;
        this._mouseY = -1;

        this.boundKeydownHandler = this._handleKeydown.bind(this);
        this._loadFromStorage();
    }

    async _loadFromStorage() {
        try {
            const prefs = await onlyFaang.storage.getPreferences();
            this._geminiKey = (await onlyFaang.storage.getApiKey().catch(() => '')) || '';
            this._geminiModel = prefs.selectedGeminiModel || DEFAULT_GEMINI_MODEL;
            this._classifierModel = prefs.classifierModel || DEFAULT_CLASSIFIER_MODEL;
            this.requestUpdate();
        } catch (e) {
            console.error('Error loading MainView storage:', e);
        }
    }

    connectedCallback() {
        super.connectedCallback();
        document.addEventListener('keydown', this.boundKeydownHandler);
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        document.removeEventListener('keydown', this.boundKeydownHandler);
        if (this._animId) cancelAnimationFrame(this._animId);
    }

    _handleKeydown(e) {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        if ((isMac ? e.metaKey : e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            this._handleStart();
        }
    }

    // ── Persistence ──

    async _saveGeminiKey(val) {
        this._geminiKey = val;
        this._keyError = false;
        await onlyFaang.storage.setApiKey(val);
        this.requestUpdate();
    }

    async _saveGeminiModel(val) {
        this._geminiModel = val;
        await onlyFaang.storage.updatePreference('selectedGeminiModel', val);
        this.requestUpdate();
    }

    async _saveClassifierModel(val) {
        this._classifierModel = val;
        await onlyFaang.storage.updatePreference('classifierModel', val);
        this.requestUpdate();
    }

    _handleProfileChange(e) {
        this.onProfileChange(e.target.value);
    }

    // ── Start ──

    _handleStart() {
        if (this.isInitializing) return;

        if (!this._geminiKey.trim()) {
            this._keyError = true;
            this.requestUpdate();
            return;
        }

        this.onStart();
    }

    triggerApiKeyError() {
        this._keyError = true;
        this.requestUpdate();
        setTimeout(() => {
            this._keyError = false;
            this.requestUpdate();
        }, 2000);
    }

    // ── Render helpers ──

    _renderStartButton() {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;

        const cmdIcon = html`<svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path
                d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"
            />
        </svg>`;
        const ctrlIcon = html`<svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path d="M6 15l6-6 6 6" />
        </svg>`;
        const enterIcon = html`<svg
            xmlns="http://www.w3.org/2000/svg"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
        >
            <path d="M9 10l-5 5 5 5" />
            <path d="M20 4v7a4 4 0 0 1-4 4H4" />
        </svg>`;

        return html`
            <button
                class="start-button ${this.isInitializing ? 'disabled' : ''}"
                ?disabled=${this.isInitializing}
                @click=${() => this._handleStart()}
            >
                <canvas class="btn-aurora"></canvas>
                <canvas class="btn-dither"></canvas>
                <span class="btn-label">
                    Start Session
                    <span class="shortcut-hint">${isMac ? cmdIcon : ctrlIcon}${enterIcon}</span>
                </span>
            </button>
        `;
    }

    // Points at the shortcuts overlay, which is otherwise undiscoverable.
    _renderHelpHint() {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        return html`
            <div class="help-hint">Need the controls? Press <kbd>${isMac ? '⌘' : 'Ctrl'}</kbd><kbd>/</kbd> any time to show all shortcuts.</div>
        `;
    }

    _renderConfigChevron() {
        return html`
            <svg class="config-chevron" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="m5 7.5 5 5 5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
        `;
    }

    // ── Main render ──

    render() {
        return html`
            <div class="form-wrapper">
                <div class="page-title">OnlyFAANG <span class="mode-suffix">BYOK</span></div>
                <div class="page-subtitle">Bring your own Gemini API key</div>

                <details class="config-section" open>
                    <summary class="config-summary">
                        <span class="config-summary-text">
                            <span class="config-summary-title">Gemini</span>
                            <span class="config-summary-description">API key and response model</span>
                        </span>
                        ${this._renderConfigChevron()}
                    </summary>
                    <div class="config-content">
                        <div class="form-group">
                            <label class="form-label">Gemini API Key</label>
                            <input
                                type="password"
                                placeholder="Required"
                                .value=${this._geminiKey}
                                @input=${e => this._saveGeminiKey(e.target.value)}
                                class=${this._keyError ? 'error' : ''}
                            />
                            <div class="form-hint">
                                <span class="link" @click=${() => this.onExternalLink('https://aistudio.google.com/apikey')}>Get Gemini key</span>
                            </div>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Answer &amp; search</label>
                            <div class="form-desc">
                                Writes the actual answer — solves the question, searches the web, and replies to anything you type. Pick a stronger
                                model here for better answers.
                            </div>
                            <select class="control" .value=${this._geminiModel} @change=${e => this._saveGeminiModel(e.target.value)}>
                                ${GEMINI_MODELS.map(m => html`<option value=${m.value} ?selected=${m.value === this._geminiModel}>${m.label}</option>`)}
                            </select>
                        </div>

                        <div class="form-group">
                            <label class="form-label">Classifier</label>
                            <div class="form-desc">
                                Only decides whether a screenshot is a coding question or a multiple-choice one, so the right approach is used. An
                                easy job — a cheap, fast model is enough.
                            </div>
                            <select class="control" .value=${this._classifierModel} @change=${e => this._saveClassifierModel(e.target.value)}>
                                ${GEMINI_MODELS.map(
                                    m => html`<option value=${m.value} ?selected=${m.value === this._classifierModel}>${m.label}</option>`
                                )}
                            </select>
                        </div>

                        <div class="config-note">
                            Only models verified to support both image input and Google Search are listed — the pipeline needs both.
                            <span class="link" @click=${() => this.onNavigate('models')}>Check the Models tab</span>
                            to see everything your API key can access.
                        </div>

                        <div class="config-note">Nothing is captured until you send a message or press the screenshot shortcut.</div>
                    </div>
                </details>

                ${this._renderStartButton()} ${this._renderHelpHint()}
            </div>
        `;
    }
}

customElements.define('main-view', MainView);
