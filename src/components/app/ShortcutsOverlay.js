import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';

// Grouped so the overlay reads as a cheat sheet rather than a flat dump.
// Keys match the keybind names in window.js / CustomizeView.
const SHORTCUT_GROUPS = [
    {
        title: 'Questions',
        items: [
            { key: 'nextStep', label: 'Send (captures if nothing attached)' },
            { key: 'attachScreenshot', label: 'Attach a screenshot (max 3)' },
            { key: 'newQuestion', label: 'New question (fresh context)' },
            { key: 'previousQuestion', label: 'Previous question' },
            { key: 'nextQuestion', label: 'Next question' },
            { key: 'scrollUp', label: 'Scroll answer up' },
            { key: 'scrollDown', label: 'Scroll answer down' },
        ],
    },
    {
        title: 'Window',
        items: [
            { key: 'toggleVisibility', label: 'Show / hide window' },
            { key: 'toggleClickThrough', label: 'Click-through mode' },
            { key: 'moveUp', label: 'Move window up' },
            { key: 'moveDown', label: 'Move window down' },
            { key: 'moveLeft', label: 'Move window left' },
            { key: 'moveRight', label: 'Move window right' },
        ],
    },
    {
        title: 'This overlay',
        items: [
            { key: 'toggleShortcuts', label: 'Show / hide shortcuts' },
            { key: 'emergencyErase', label: 'Emergency erase & quit', danger: true },
        ],
    },
];

// Electron accelerator -> what the key actually looks like on this platform.
const MAC_SYMBOLS = {
    cmd: '⌘',
    command: '⌘',
    ctrl: '⌃',
    control: '⌃',
    alt: '⌥',
    option: '⌥',
    shift: '⇧',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
    enter: '↵',
    return: '↵',
};

const WIN_NAMES = {
    cmd: 'Win',
    command: 'Win',
    ctrl: 'Ctrl',
    control: 'Ctrl',
    alt: 'Alt',
    option: 'Alt',
    shift: 'Shift',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
    enter: 'Enter',
    return: 'Enter',
};

export class ShortcutsOverlay extends LitElement {
    static styles = css`
        :host {
            /* Fixed rather than absolute so it does not depend on an ancestor
               establishing a containing block — it always covers the window. */
            position: fixed;
            inset: 0;
            z-index: 1000;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            /* The backdrop swallows clicks so the overlay is modal while open */
            background: rgba(0, 0, 0, 0.55);
            backdrop-filter: blur(3px);
            -webkit-backdrop-filter: blur(3px);
            font-family: var(--font);
            user-select: none;
            animation: fade-in 120ms ease-out;
        }

        @keyframes fade-in {
            from {
                opacity: 0;
            }
            to {
                opacity: 1;
            }
        }

        .panel {
            width: 100%;
            max-width: 620px;
            max-height: 100%;
            overflow-y: auto;
            background: var(--bg-app, #141414);
            border: 1px solid var(--border-strong, #2e2e2e);
            border-radius: 12px;
            padding: 20px 22px;
            box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
            color: var(--text-primary, #e8e8e8);
        }

        .head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 16px;
        }

        .title {
            font-size: 15px;
            font-weight: 600;
        }

        .dismiss {
            font-size: 11px;
            color: var(--text-secondary, #8a8a8a);
        }

        .groups {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
            gap: 18px 28px;
        }

        .group-title {
            font-size: 10px;
            font-weight: 600;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: var(--text-secondary, #8a8a8a);
            margin-bottom: 8px;
        }

        .row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 5px 0;
            font-size: 12px;
        }

        .row.danger .label {
            color: #e0776b;
        }

        .label {
            color: var(--text-primary, #e8e8e8);
        }

        .combo {
            display: flex;
            align-items: center;
            gap: 3px;
            flex-shrink: 0;
        }

        kbd {
            font-family: var(--font);
            font-size: 11px;
            line-height: 1;
            padding: 3px 6px;
            min-width: 20px;
            text-align: center;
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid var(--border-strong, #2e2e2e);
            border-bottom-width: 2px;
            color: var(--text-primary, #e8e8e8);
        }

        .unset {
            font-size: 11px;
            color: var(--text-secondary, #8a8a8a);
        }

        .foot {
            margin-top: 16px;
            padding-top: 12px;
            border-top: 1px solid var(--border-strong, #2e2e2e);
            font-size: 11px;
            color: var(--text-secondary, #8a8a8a);
        }
    `;

    static properties = {
        keybinds: { type: Object },
        isMac: { type: Boolean },
    };

    constructor() {
        super();
        this.keybinds = {};
        this.isMac = false;
    }

    // 'Cmd+Shift+Up' -> ['⌘', '⇧', '↑'] on macOS, ['Ctrl', 'Shift', '↑'] on Windows
    _formatCombo(accelerator) {
        const map = this.isMac ? MAC_SYMBOLS : WIN_NAMES;
        return accelerator.split('+').map(part => {
            const token = part.trim();
            return map[token.toLowerCase()] || token;
        });
    }

    _renderRow(item) {
        const accelerator = this.keybinds[item.key];
        return html`
            <div class="row ${item.danger ? 'danger' : ''}">
                <span class="label">${item.label}</span>
                ${
                    accelerator
                        ? html`<span class="combo">${this._formatCombo(accelerator).map(k => html`<kbd>${k}</kbd>`)}</span>`
                        : html`<span class="unset">not set</span>`
                }
            </div>
        `;
    }

    render() {
        const toggleKey = this.keybinds.toggleShortcuts;
        return html`
            <div class="panel" @click=${e => e.stopPropagation()}>
                <div class="head">
                    <span class="title">Keyboard shortcuts</span>
                    <span class="dismiss">${toggleKey ? `${this._formatCombo(toggleKey).join(' ')} or Esc to close` : 'Esc to close'}</span>
                </div>
                <div class="groups">
                    ${SHORTCUT_GROUPS.map(
                        group => html`
                            <div class="group">
                                <div class="group-title">${group.title}</div>
                                ${group.items.map(item => this._renderRow(item))}
                            </div>
                        `
                    )}
                </div>
                <div class="foot">Enter sends a message. Change any of these under Settings → Keybinds.</div>
            </div>
        `;
    }
}

customElements.define('shortcuts-overlay', ShortcutsOverlay);
