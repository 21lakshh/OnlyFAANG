import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class HowItWorksView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .step {
                display: flex;
                gap: var(--space-md);
                padding: var(--space-md);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-elevated);
            }

            .step + .step {
                margin-top: var(--space-sm);
            }

            .step-num {
                flex-shrink: 0;
                width: 22px;
                height: 22px;
                border-radius: 50%;
                background: var(--bg-surface);
                border: 1px solid var(--border-strong);
                color: var(--text-primary);
                font-size: var(--font-size-xs);
                font-family: var(--font-mono);
                display: flex;
                align-items: center;
                justify-content: center;
            }

            .step-body {
                display: grid;
                gap: 4px;
            }

            .step-title {
                color: var(--text-primary);
                font-size: var(--font-size-sm);
                font-weight: var(--font-weight-semibold);
            }

            .step-text {
                color: var(--text-secondary);
                font-size: var(--font-size-xs);
                line-height: 1.55;
            }

            .diagram {
                margin: 0;
                padding: var(--space-md);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-elevated);
                color: var(--text-secondary);
                font-family: var(--font-mono);
                font-size: 11px;
                line-height: 1.5;
                overflow-x: auto;
                white-space: pre;
            }

            .rule {
                display: flex;
                align-items: baseline;
                gap: var(--space-sm);
                padding: var(--space-sm) 0;
                border-bottom: 1px solid var(--border);
                font-size: var(--font-size-xs);
                line-height: 1.5;
            }

            .rule:last-child {
                border-bottom: none;
            }

            .rule-keys {
                flex-shrink: 0;
                width: 110px;
                display: flex;
                gap: 3px;
                flex-wrap: wrap;
            }

            .rule-text {
                color: var(--text-secondary);
            }

            .rule-text b {
                color: var(--text-primary);
                font-weight: var(--font-weight-semibold);
            }

            kbd {
                border: 1px solid var(--border-strong);
                border-bottom-width: 2px;
                border-radius: 4px;
                padding: 2px 6px;
                font-size: 10px;
                font-family: var(--font-mono);
                color: var(--text-primary);
                background: rgba(255, 255, 255, 0.06);
            }

            .callout {
                padding: 10px 12px;
                border: 1px solid rgba(212, 160, 23, 0.28);
                border-radius: var(--radius-sm);
                background: rgba(212, 160, 23, 0.08);
                color: var(--text-secondary);
                font-size: var(--font-size-xs);
                line-height: 1.55;
            }

            .classes {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                font-family: var(--font-mono);
                line-height: 1.6;
            }
        `,
    ];

    get _isMac() {
        return Boolean(window.onlyFaang?.isMacOS) || navigator.platform.includes('Mac');
    }

    _keys(...keys) {
        return keys.map(key => html`<kbd>${key}</kbd>`);
    }

    render() {
        const mod = this._isMac ? '⌘' : 'Ctrl';
        const shift = this._isMac ? '⇧' : 'Shift';

        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">How it works</div>

                    <section class="surface">
                        <div class="surface-title">One question at a time</div>
                        <div class="step-text">
                            A session holds several <b>questions</b>, and each one is a sealed context. Question 3 never sees question 1, so answers
                            can't be contaminated by an earlier problem — and later questions stay fast and cheap.
                        </div>
                        <pre class="diagram">
${mod}+N ── new question ──┐
                      ▼
              ┌── Step 1: Analyze ──┐
              │  runs ONCE only     │
              └──────────┬──────────┘
                         │
          ┌──────────────┴──────────────┐
       coding                          MCQ
          │                             │
          ▼                             ▼
  Step 2: Debugger mode          Follow-up chat
  attach → classify → fix        ask anything
          │
          └── repeat as often as you need</pre>
                    </section>

                    <section class="surface">
                        <div class="surface-title">Step 1 — Analyze (runs once per question)</div>

                        <div class="step">
                            <div class="step-num">1</div>
                            <div class="step-body">
                                <div class="step-title">It reads the screenshot and decides what it is</div>
                                <div class="step-text">A cheap model classifies the question as coding or multiple-choice.</div>
                            </div>
                        </div>

                        <div class="step">
                            <div class="step-num">2</div>
                            <div class="step-body">
                                <div class="step-title">Multiple-choice takes the fast path</div>
                                <div class="step-text">One direct call. Speed matters more than deliberation here.</div>
                            </div>
                        </div>

                        <div class="step">
                            <div class="step-num">3</div>
                            <div class="step-body">
                                <div class="step-title">Coding runs two things at once</div>
                                <div class="step-text">
                                    One call searches LeetCode, Codeforces and Stack Exchange for the exact problem; another solves it from scratch,
                                    working through the edge cases the samples don't cover. If the search found something genuinely relevant, the two
                                    are reconciled. If it didn't, the derived solution ships as-is — which is the common case, and roughly halves the
                                    wait.
                                </div>
                            </div>
                        </div>
                    </section>

                    <section class="surface">
                        <div class="surface-title">Step 2 — Debugger mode</div>
                        <div class="step-text">
                            Once a coding question has been answered, that question switches to <b>debugger mode</b> and the analysis never runs
                            again. Asking blindly for "another solution" tends to make things worse — with no new information the model just
                            resamples, and often trades a nearly-correct answer for a differently-wrong one. So instead you show it what actually
                            happened: attach the judge output, the compiler error, or the failing test.
                        </div>
                        <div class="step-text">
                            The failure gets classified first, because these need genuinely different fixes — a syntax error must not touch the
                            algorithm, while a timeout means the algorithm has to change:
                        </div>
                        <div class="classes">syntax_error · runtime_error · wrong_answer · all_wrong · time_limit · wrong_format · clarification</div>
                        <div class="step-text">
                            Your original problem screenshot stays pinned in context no matter how many rounds it takes, so the fix is always checked
                            against the real constraints and signature.
                        </div>
                        <div class="callout">
                            Got a totally different problem, or the first read was wrong? Press <kbd>${mod}</kbd><kbd>N</kbd> for a new question
                            rather than fighting it in debugger mode.
                        </div>
                    </section>

                    <section class="surface">
                        <div class="surface-title">Screenshots: who decides what gets sent</div>
                        <div class="step-text">
                            Nothing is ever captured in the background. A frame is grabbed only when you send, and you can always take that choice
                            yourself.
                        </div>

                        <div class="rule">
                            <span class="rule-keys">${this._keys(mod, shift, 'A')}</span>
                            <span class="rule-text"
                                ><b>Attach</b> the current screen — up to 3. Nothing is sent yet, and you see each thumbnail before it goes.</span
                            >
                        </div>
                        <div class="rule">
                            <span class="rule-keys">${this._keys(mod, '↵')}</span>
                            <span class="rule-text"
                                ><b>Send with a screenshot.</b> Sends what you attached — or captures one for you if you attached nothing.</span
                            >
                        </div>
                        <div class="rule">
                            <span class="rule-keys">${this._keys('↵')}</span>
                            <span class="rule-text"
                                ><b>Send.</b> Sends your attachments plus your text, and <b>never captures on its own</b> — so text-only works.</span
                            >
                        </div>

                        <div class="callout">
                            Both keys reach the debugger once a question is in debugger mode. The only difference is whether a frame gets captured for
                            you — not where the message goes.
                        </div>
                    </section>

                    <section class="surface">
                        <div class="surface-title">Moving around</div>
                        <div class="rule">
                            <span class="rule-keys">${this._keys(mod, 'N')}</span>
                            <span class="rule-text">New question — fresh, empty context</span>
                        </div>
                        <div class="rule">
                            <span class="rule-keys">${this._keys(mod, '[')} ${this._keys(mod, ']')}</span>
                            <span class="rule-text">Previous / next question</span>
                        </div>
                        <div class="rule">
                            <span class="rule-keys">${this._keys(mod, '/')}</span>
                            <span class="rule-text">Show every shortcut, any time</span>
                        </div>
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('how-it-works-view', HowItWorksView);
