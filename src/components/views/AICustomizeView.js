import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class AICustomizeView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .unified-page {
                height: 100%;
            }
            .unified-wrap {
                height: 100%;
            }
            section.surface {
                flex: 1;
                display: flex;
                flex-direction: column;
            }
            .form-grid {
                flex: 1;
                display: flex;
                flex-direction: column;
            }
            .form-group.vertical {
                flex: 1;
                display: flex;
                flex-direction: column;
            }
            textarea.control {
                flex: 1;
                resize: none;
                overflow-y: auto;
                min-height: 0;
            }
        `,
    ];

    static properties = {
        _context: { state: true },
    };

    constructor() {
        super();
        this._context = '';
        this._loadFromStorage();
    }

    async _loadFromStorage() {
        try {
            const prefs = await onlyFaang.storage.getPreferences();
            this._context = prefs.customPrompt || '';
            this.requestUpdate();
        } catch (error) {
            console.error('Error loading AI customize storage:', error);
        }
    }

    async _saveContext(val) {
        this._context = val;
        await onlyFaang.storage.updatePreference('customPrompt', val);
    }

    render() {
        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div>
                        <div class="page-title">AI Context</div>
                    </div>

                    <section class="surface">
                        <div class="form-grid">
                            <div class="form-group vertical">
                                <label class="form-label">Custom Instructions</label>
                                <textarea
                                    class="control"
                                    placeholder=${[
                                        'Describe the assessment so answers match it. For example:',
                                        '',
                                        'Amazon OA, SDE-1 role.',
                                        'MCQs lean towards Generative AI, system design and OOP.',
                                        'Prefer iterative solutions over recursion.',
                                        'Explain time and space complexity for every solution.',
                                    ].join('\n')}
                                    .value=${this._context}
                                    @input=${e => this._saveContext(e.target.value)}
                                ></textarea>
                                <div class="form-help">
                                    Sent as context at session start, so put here what stays true for the whole assessment — the company, the role,
                                    the language, the topics, and how you want answers written. Do not paste individual questions here; ask those in
                                    the session. Keep it short — a few lines works better than a wall of text.
                                </div>
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('ai-customize-view', AICustomizeView);
