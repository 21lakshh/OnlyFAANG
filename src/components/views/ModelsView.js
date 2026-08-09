import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

// Models this app calls directly, so the list shows what actually matters.
const PIPELINE_MODELS = {
    'gemini-3.6-flash': 'Answers & search',
    'gemini-3.5-flash-lite': 'Classifier',
};

export class ModelsView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .toolbar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--space-md);
            }

            .btn {
                background: var(--bg-elevated);
                color: var(--text-primary);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                padding: 7px 14px;
                font-size: var(--font-size-sm);
                cursor: pointer;
                transition: border-color var(--transition);
            }

            .btn:hover:not(:disabled) {
                border-color: var(--border-strong);
            }

            .btn:disabled {
                opacity: 0.5;
                cursor: default;
            }

            .state {
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: var(--space-sm);
                padding: 48px var(--space-md);
                text-align: center;
            }

            .state-title {
                color: var(--text-primary);
                font-size: var(--font-size-md);
                font-weight: var(--font-weight-semibold);
            }

            .state-body {
                color: var(--text-muted);
                font-size: var(--font-size-sm);
                line-height: 1.5;
                max-width: 420px;
            }

            .group-label {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                text-transform: uppercase;
                letter-spacing: 0.06em;
                margin: var(--space-md) 0 var(--space-sm);
            }

            .group-label:first-child {
                margin-top: 0;
            }

            .model {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: var(--space-md);
                padding: 10px 0;
                border-bottom: 1px solid var(--border);
            }

            .model:last-child {
                border-bottom: none;
            }

            .model-main {
                min-width: 0;
                flex: 1;
            }

            .model-id {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-family: var(--font-mono);
                font-size: var(--font-size-sm);
                color: var(--text-primary);
                cursor: pointer;
                user-select: text;
                word-break: break-all;
            }

            .model-id:hover .copy-hint {
                opacity: 1;
            }

            .copy-hint {
                opacity: 0;
                font-family: var(--font);
                font-size: var(--font-size-xs);
                color: var(--text-muted);
                transition: opacity var(--transition);
                flex-shrink: 0;
            }

            .model-name {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                margin-top: 3px;
            }

            .model-meta {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-shrink: 0;
                flex-wrap: wrap;
                justify-content: flex-end;
            }

            .tokens {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                font-family: var(--font-mono);
                white-space: nowrap;
            }

            .badge {
                border-radius: 999px;
                padding: 2px 9px;
                font-size: var(--font-size-xs);
                white-space: nowrap;
                border: 1px solid var(--accent);
                color: var(--accent);
            }

            .badge-dead {
                border-color: var(--danger);
                color: var(--danger);
            }

            .badge-warn {
                border-color: rgba(212, 160, 23, 0.6);
                color: #d4a017;
            }

            .replacement {
                color: var(--text-muted);
            }

            .replacement code {
                font-family: var(--font-mono);
            }

            .model.unavailable .model-id,
            .model.unavailable .model-name,
            .model.unavailable .tokens {
                opacity: 0.45;
                text-decoration: line-through;
            }

            .model.unavailable .tokens {
                text-decoration: none;
            }

            .search-input {
                width: 260px;
            }

            @media (max-width: 640px) {
                .model {
                    flex-direction: column;
                    gap: 6px;
                }
                .model-meta {
                    justify-content: flex-start;
                }
                .search-input {
                    width: 100%;
                }
            }
        `,
    ];

    static properties = {
        onNavigate: { type: Function },
        _models: { state: true },
        _loading: { state: true },
        _error: { state: true },
        _needsApiKey: { state: true },
        _filter: { state: true },
        _copied: { state: true },
    };

    constructor() {
        super();
        this.onNavigate = () => {};
        this._models = [];
        this._loading = false;
        this._error = '';
        this._needsApiKey = false;
        this._filter = '';
        this._copied = '';
    }

    connectedCallback() {
        super.connectedCallback();
        this._load();
    }

    async _load() {
        this._loading = true;
        this._error = '';
        this._needsApiKey = false;

        try {
            const result = await onlyFaang.listAvailableModels();
            if (result.success) {
                this._models = result.models || [];
            } else {
                this._models = [];
                this._needsApiKey = Boolean(result.needsApiKey);
                this._error = result.error || 'Could not load models';
            }
        } catch (error) {
            this._models = [];
            this._error = error.message || 'Could not load models';
        } finally {
            this._loading = false;
        }
    }

    async _copy(modelId) {
        try {
            await navigator.clipboard.writeText(modelId);
            this._copied = modelId;
            setTimeout(() => {
                if (this._copied === modelId) this._copied = '';
            }, 1200);
        } catch (error) {
            console.error('Could not copy model id:', error);
        }
    }

    _formatTokens(n) {
        if (typeof n !== 'number') return '—';
        if (n >= 1000000) return `${Math.round(n / 1000000)}M`;
        if (n >= 1000) return `${Math.round(n / 1000)}K`;
        return String(n);
    }

    _matches(model) {
        const q = this._filter.trim().toLowerCase();
        if (!q) return true;
        return model.id.toLowerCase().includes(q) || model.displayName.toLowerCase().includes(q);
    }

    // Lifecycle badge, from Google's published retirement dates.
    _lifecycleBadge(lifecycle) {
        if (!lifecycle) return null;
        switch (lifecycle.status) {
            case 'retired':
                return { cls: 'badge-dead', text: `Retired ${lifecycle.date}`, title: 'Past its retirement date — calls return 404' };
            case 'restricted':
                return {
                    cls: 'badge-dead',
                    text: 'Closed to new keys',
                    title: `Not retired until ${lifecycle.date}, but only keys that already had access can call it`,
                };
            case 'elsewhere':
                return { cls: 'badge-dead', text: 'Interactions API only', title: 'Works, but not on the generateContent API this app uses' };
            case 'scheduled':
                return { cls: 'badge-warn', text: `Retires ${lifecycle.date}`, title: 'Callable today, but scheduled for retirement' };
            default:
                return null;
        }
    }

    _renderModel(model) {
        const role = PIPELINE_MODELS[model.id];
        const badge = this._lifecycleBadge(model.lifecycle);
        const dead = !model.available;
        const replacement = model.lifecycle && model.lifecycle.replacement;

        return html`
            <div class="model ${dead ? 'unavailable' : ''}">
                <div class="model-main">
                    <span class="model-id" title="Click to copy" @click=${() => this._copy(model.id)}>
                        ${model.id}
                        <span class="copy-hint">${this._copied === model.id ? 'copied' : 'copy'}</span>
                    </span>
                    <div class="model-name">
                        ${model.displayName}${replacement ? html`<span class="replacement"> · use <code>${replacement}</code></span>` : ''}
                    </div>
                </div>
                <div class="model-meta">
                    ${badge ? html`<span class="badge ${badge.cls}" title=${badge.title}>${badge.text}</span>` : ''}
                    ${role ? html`<span class="badge">${role}</span>` : ''}
                    <span class="tokens" title="Input / output token limits">
                        ${this._formatTokens(model.inputTokenLimit)} in · ${this._formatTokens(model.outputTokenLimit)} out
                    </span>
                </div>
            </div>
        `;
    }

    _renderBody() {
        if (this._needsApiKey) {
            return html`
                <section class="surface">
                    <div class="state">
                        <div class="state-title">Add your API key first</div>
                        <div class="state-body">
                            This list comes from Google, using your key to see which models it can access. Add your Gemini API key on the Home tab,
                            then come back.
                        </div>
                        <button class="btn" @click=${() => this.onNavigate('main')}>Go to Home</button>
                    </div>
                </section>
            `;
        }

        if (this._loading) {
            return html`
                <section class="surface">
                    <div class="state"><div class="state-body">Checking what your key can access…</div></div>
                </section>
            `;
        }

        if (this._error) {
            return html`
                <section class="surface">
                    <div class="state">
                        <div class="state-title danger">Could not load models</div>
                        <div class="state-body">${this._error}</div>
                        <button class="btn" @click=${() => this._load()}>Try again</button>
                    </div>
                </section>
            `;
        }

        const shown = this._models.filter(m => this._matches(m));
        const groups = [
            { key: 'chat', label: 'Chat models', hint: 'text and vision — use these here' },
            { key: 'other', label: 'Other', hint: 'image, audio, Gemma and specialised models' },
            { key: 'unusable', label: 'Not usable here', hint: 'embeddings, video and live-only models' },
        ];

        if (!shown.length) {
            return html`
                <section class="surface">
                    <div class="state">
                        <div class="state-body">${this._filter.trim() ? 'No models match that search.' : 'Your key returned no models.'}</div>
                    </div>
                </section>
            `;
        }

        return html`
            <section class="surface">
                ${groups.map(group => {
                    const items = shown.filter(m => m.category === group.key);
                    if (!items.length) return '';
                    return html`
                        <div class="group-label">${group.label} · ${items.length} — ${group.hint}</div>
                        ${items.map(m => this._renderModel(m))}
                    `;
                })}
            </section>
        `;
    }

    render() {
        const showToolbar = !this._needsApiKey && !this._error;

        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div>
                        <div class="page-title">Models</div>
                        <div class="page-subtitle">
                            What your Gemini API key can access. Click any ID to copy it. Struck-through entries are still advertised by the API but
                            reject real requests.
                        </div>
                    </div>

                    ${
                        showToolbar
                            ? html`
                                  <div class="toolbar">
                                      <input
                                          class="control search-input"
                                          type="text"
                                          placeholder="Filter models…"
                                          .value=${this._filter}
                                          @input=${e => (this._filter = e.target.value)}
                                      />
                                      <button class="btn" ?disabled=${this._loading} @click=${() => this._load()}>
                                          ${this._loading ? 'Refreshing…' : 'Refresh'}
                                      </button>
                                  </div>
                              `
                            : ''
                    }
                    ${this._renderBody()}
                </div>
            </div>
        `;
    }
}

customElements.define('models-view', ModelsView);
