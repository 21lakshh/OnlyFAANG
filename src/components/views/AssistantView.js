import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';

export class AssistantView extends LitElement {
    static styles = css`
        :host {
            height: 100%;
            display: flex;
            flex-direction: column;
        }

        * {
            font-family: var(--font);
            cursor: default;
        }

        /* ── Response area ── */

        .response-container {
            flex: 1;
            overflow-y: auto;
            font-size: var(--response-font-size, 15px);
            line-height: var(--line-height);
            background: var(--bg-app);
            padding: var(--space-sm) var(--space-md);
            scroll-behavior: smooth;
            user-select: text;
            cursor: text;
            color: var(--text-primary);
        }

        .response-container * {
            user-select: text;
            cursor: text;
        }

        .response-container a {
            cursor: pointer;
        }

        .response-container [data-word] {
            display: inline-block;
        }

        /* ── Markdown ── */

        .response-container h1,
        .response-container h2,
        .response-container h3,
        .response-container h4,
        .response-container h5,
        .response-container h6 {
            margin: 1em 0 0.5em 0;
            color: var(--text-primary);
            font-weight: var(--font-weight-semibold);
        }

        .response-container h1 {
            font-size: 1.5em;
        }
        .response-container h2 {
            font-size: 1.3em;
        }
        .response-container h3 {
            font-size: 1.15em;
        }
        .response-container h4 {
            font-size: 1.05em;
        }
        .response-container h5,
        .response-container h6 {
            font-size: 1em;
        }

        .response-container p {
            margin: 0.6em 0;
            color: var(--text-primary);
        }

        .response-container ul,
        .response-container ol {
            margin: 0.6em 0;
            padding-left: 1.5em;
            color: var(--text-primary);
        }

        .response-container li {
            margin: 0.3em 0;
        }

        .response-container blockquote {
            margin: 0.8em 0;
            padding: 0.5em 1em;
            border-left: 2px solid var(--border-strong);
            background: var(--bg-surface);
            border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
        }

        .response-container code {
            background: var(--bg-elevated);
            padding: 0.15em 0.4em;
            border-radius: var(--radius-sm);
            font-family: var(--font-mono);
            font-size: 0.85em;
        }

        .response-container pre {
            background: var(--bg-surface);
            border: 1px solid var(--border);
            border-radius: var(--radius-md);
            padding: var(--space-md);
            overflow-x: auto;
            margin: 0.8em 0;
        }

        .response-container pre code {
            background: none;
            padding: 0;
        }

        .response-container a {
            color: var(--accent);
            text-decoration: underline;
            text-underline-offset: 2px;
        }

        .response-container strong,
        .response-container b {
            font-weight: var(--font-weight-semibold);
        }

        .response-container hr {
            border: none;
            border-top: 1px solid var(--border);
            margin: 1.5em 0;
        }

        .response-container table {
            border-collapse: collapse;
            width: 100%;
            margin: 0.8em 0;
        }

        .response-container th,
        .response-container td {
            border: 1px solid var(--border);
            padding: var(--space-sm);
            text-align: left;
        }

        .response-container th {
            background: var(--bg-surface);
            font-weight: var(--font-weight-semibold);
        }

        .response-container::-webkit-scrollbar {
            width: 6px;
        }

        .response-container::-webkit-scrollbar-track {
            background: transparent;
        }

        .response-container::-webkit-scrollbar-thumb {
            background: var(--border-strong);
            border-radius: 3px;
        }

        .response-container::-webkit-scrollbar-thumb:hover {
            background: #444444;
        }

        /* ── Thread turns ── */

        .response-container .turn + .turn {
            margin-top: var(--space-md);
        }

        /* Echo of what you sent, so a message is visibly acknowledged. Aligned
           right and tinted to read as yours at a glance. */
        .response-container .turn.user-turn {
            margin-left: auto;
            width: fit-content;
            max-width: 80%;
            padding: var(--space-xs) var(--space-md);
            border-radius: var(--radius-md);
            background: var(--bg-elevated);
            border: 1px solid var(--border);
            color: var(--text-secondary);
            font-size: 0.92em;
            white-space: pre-wrap;
            overflow-wrap: anywhere;
        }

        /* A model answer that follows your message reads as a reply, so it gets
           breathing room rather than a divider. */
        .response-container .turn.user-turn + .turn {
            margin-top: var(--space-sm);
        }

        /* Screenshots that were actually sent with a turn */
        .response-container .turn-images {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            margin-top: 6px;
            justify-content: flex-end;
        }

        .response-container .turn-images img {
            height: 44px;
            width: auto;
            max-width: 90px;
            object-fit: cover;
            border-radius: var(--radius-sm);
            border: 1px solid var(--border);
        }

        /* ── Staging tray ── */

        .stage-tray {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            padding: var(--space-sm) var(--space-md) 0;
            background: var(--bg-app);
        }

        .stage-items {
            display: flex;
            gap: var(--space-sm);
            flex-wrap: wrap;
        }

        .stage-item {
            position: relative;
            border-radius: var(--radius-sm);
            overflow: hidden;
            border: 1px solid var(--border-strong);
            line-height: 0;
        }

        .stage-item img {
            height: 54px;
            width: auto;
            max-width: 110px;
            object-fit: cover;
            cursor: zoom-in;
            display: block;
        }

        .stage-remove {
            position: absolute;
            top: 2px;
            right: 2px;
            width: 16px;
            height: 16px;
            border: none;
            border-radius: 50%;
            background: rgba(0, 0, 0, 0.72);
            color: #fff;
            font-size: 11px;
            line-height: 1;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0;
        }

        .stage-remove:hover {
            background: var(--danger, #ef4444);
        }

        .stage-count {
            font-family: var(--font-mono);
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            white-space: nowrap;
        }

        .stage-hint {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
        }

        /* ── Lightbox ── */

        .lightbox {
            position: fixed;
            inset: 0;
            z-index: 1200;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 32px;
            background: rgba(0, 0, 0, 0.82);
            cursor: zoom-out;
        }

        .lightbox img {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
            border-radius: var(--radius-sm);
        }

        /* ── Question navigation strip ── */

        .new-question-btn {
            display: flex;
            align-items: center;
            gap: 2px;
            /* Pinned right so it does not shift the centred question counter */
            position: absolute;
            right: var(--space-md);
            background: none;
            border: 1px solid var(--border);
            border-radius: 100px;
            color: var(--text-muted);
            font-family: var(--font);
            font-size: var(--font-size-xs);
            padding: 3px 10px;
            cursor: pointer;
            transition:
                color var(--transition),
                border-color var(--transition);
        }

        .new-question-btn:hover {
            color: var(--text-primary);
            border-color: var(--accent);
        }

        .response-nav {
            position: relative;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: var(--space-sm);
            padding: var(--space-xs) var(--space-md);
            border-top: 1px solid var(--border);
            background: var(--bg-app);
        }

        .nav-btn {
            background: none;
            border: none;
            color: var(--text-muted);
            cursor: pointer;
            padding: var(--space-xs);
            border-radius: var(--radius-sm);
            display: flex;
            align-items: center;
            justify-content: center;
            transition: color var(--transition);
        }

        .nav-btn:hover:not(:disabled) {
            color: var(--text-primary);
        }

        .nav-btn:disabled {
            opacity: 0.25;
            cursor: default;
        }

        .nav-btn svg {
            width: 14px;
            height: 14px;
        }

        .response-counter {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            font-family: var(--font-mono);
            min-width: 40px;
            text-align: center;
        }

        /* ── Bottom input bar ── */

        .input-bar {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            padding: var(--space-md);
            background: var(--bg-app);
        }

        .input-bar-inner {
            display: flex;
            align-items: center;
            flex: 1;
            background: var(--bg-elevated);
            border: 1px solid var(--border);
            border-radius: 100px;
            padding: 0 var(--space-md);
            height: 32px;
            transition: border-color var(--transition);
        }

        .input-bar-inner:focus-within {
            border-color: var(--accent);
        }

        .input-bar-inner input {
            flex: 1;
            background: none;
            color: var(--text-primary);
            border: none;
            padding: 0;
            font-size: var(--font-size-sm);
            font-family: var(--font);
            height: 100%;
            outline: none;
        }

        .input-bar-inner input::placeholder {
            color: var(--text-muted);
        }

        .analyze-btn {
            position: relative;
            background: var(--bg-elevated);
            border: 1px solid var(--border);
            color: var(--text-primary);
            cursor: pointer;
            font-size: var(--font-size-xs);
            font-family: var(--font-mono);
            white-space: nowrap;
            padding: var(--space-xs) var(--space-md);
            border-radius: 100px;
            height: 32px;
            display: flex;
            align-items: center;
            gap: 4px;
            transition:
                border-color 0.4s ease,
                background var(--transition);
            flex-shrink: 0;
            overflow: hidden;
        }

        .analyze-btn:hover:not(.analyzing) {
            border-color: var(--accent);
            background: var(--bg-surface);
        }

        .analyze-btn.analyzing {
            cursor: default;
            border-color: transparent;
        }

        .analyze-btn-content {
            display: flex;
            align-items: center;
            gap: 4px;
            transition: opacity 0.4s ease;
            z-index: 1;
            position: relative;
        }

        .analyze-btn.analyzing .analyze-btn-content {
            opacity: 0;
        }

        .analyze-btn-keys {
            display: flex;
            align-items: center;
            gap: 2px;
            margin-left: 4px;
            opacity: 0.65;
        }

        .analyze-btn-keys kbd {
            font-family: var(--font-mono);
            font-size: 10px;
            line-height: 1;
            padding: 2px 4px;
            border-radius: 3px;
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid var(--border);
            color: inherit;
        }

        .analyze-canvas {
            position: absolute;
            inset: -1px;
            width: calc(100% + 2px);
            height: calc(100% + 2px);
            pointer-events: none;
        }
    `;

    static properties = {
        // [{ id, responses: [] }] — one entry per isolated question
        questions: { type: Array },
        currentQuestionIndex: { type: Number },
        selectedProfile: { type: String },
        onSendText: { type: Function },
        onNewQuestion: { type: Function },
        onRemoveStaged: { type: Function },
        // Base64 frames the user attached but has not sent yet
        stagedImages: { type: Array },
        maxStagedImages: { type: Number },
        shouldAnimateResponse: { type: Boolean },
        isAnalyzing: { type: Boolean, state: true },
        _lightboxSrc: { state: true },
    };

    constructor() {
        super();
        this.questions = [];
        this.currentQuestionIndex = -1;
        this.selectedProfile = 'oa';
        this.onSendText = () => {};
        this.onNewQuestion = () => {};
        this.onRemoveStaged = () => {};
        this.stagedImages = [];
        this.maxStagedImages = 3;
        this.isAnalyzing = false;
        this._lightboxSrc = null;
        this._animFrame = null;
    }

    // 'fresh' until the one analysis has run, then 'debugging' (coding) or
    // 'answered' (mcq). Drives the button label and the input placeholder.
    get phase() {
        const question = this.getCurrentQuestion();
        return question ? question.phase || 'fresh' : 'fresh';
    }

    getCurrentQuestion() {
        if (this.currentQuestionIndex < 0) return null;
        return this.questions[this.currentQuestionIndex] || null;
    }

    // Every turn of the current question, oldest first, as { role, text }.
    // Other questions are not shown here at all — that isolation is the point.
    getCurrentTurns() {
        const question = this.getCurrentQuestion();
        return question ? question.turns : [];
    }

    // isAnalyzing clears when a MODEL turn arrives; echoing the user's own turn
    // must not be mistaken for the answer.
    _modelTurnCount() {
        return this.getCurrentTurns().filter(turn => turn.role === 'model').length;
    }

    renderMarkdown(content) {
        if (typeof window !== 'undefined' && window.marked) {
            try {
                window.marked.setOptions({
                    breaks: true,
                    gfm: true,
                    sanitize: false,
                });
                let rendered = window.marked.parse(content);
                rendered = this.wrapWordsInSpans(rendered);
                return rendered;
            } catch (error) {
                console.warn('Error parsing markdown:', error);
                return content;
            }
        }
        return content;
    }

    wrapWordsInSpans(html) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const tagsToSkip = ['PRE'];

        function wrap(node) {
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim() && !tagsToSkip.includes(node.parentNode.tagName)) {
                const words = node.textContent.split(/(\s+)/);
                const frag = document.createDocumentFragment();
                words.forEach(word => {
                    if (word.trim()) {
                        const span = document.createElement('span');
                        span.setAttribute('data-word', '');
                        span.textContent = word;
                        frag.appendChild(span);
                    } else {
                        frag.appendChild(document.createTextNode(word));
                    }
                });
                node.parentNode.replaceChild(frag, node);
            } else if (node.nodeType === Node.ELEMENT_NODE && !tagsToSkip.includes(node.tagName)) {
                Array.from(node.childNodes).forEach(wrap);
            }
        }
        Array.from(doc.body.childNodes).forEach(wrap);
        return doc.body.innerHTML;
    }

    navigateToPreviousQuestion() {
        if (this.currentQuestionIndex > 0) {
            this._changeQuestion(this.currentQuestionIndex - 1);
        }
    }

    navigateToNextQuestion() {
        if (this.currentQuestionIndex < this.questions.length - 1) {
            this._changeQuestion(this.currentQuestionIndex + 1);
        }
    }

    // The app shell tells the main process, so a follow-up typed after
    // navigating continues the question now on screen rather than the newest.
    _changeQuestion(index) {
        this.currentQuestionIndex = index;
        this.dispatchEvent(new CustomEvent('question-index-changed', { detail: { index } }));
        this.requestUpdate();
    }

    scrollResponseUp() {
        const container = this.shadowRoot.querySelector('.response-container');
        if (container) {
            const scrollAmount = container.clientHeight * 0.3;
            container.scrollTop = Math.max(0, container.scrollTop - scrollAmount);
        }
    }

    scrollResponseDown() {
        const container = this.shadowRoot.querySelector('.response-container');
        if (container) {
            const scrollAmount = container.clientHeight * 0.3;
            container.scrollTop = Math.min(container.scrollHeight - container.clientHeight, container.scrollTop + scrollAmount);
        }
    }

    connectedCallback() {
        super.connectedCallback();

        if (window.require) {
            const { ipcRenderer } = window.require('electron');

            this.handlePreviousQuestion = () => this.navigateToPreviousQuestion();
            this.handleNextQuestion = () => this.navigateToNextQuestion();
            this.handleScrollUp = () => this.scrollResponseUp();
            this.handleScrollDown = () => this.scrollResponseDown();

            ipcRenderer.on('navigate-previous-question', this.handlePreviousQuestion);
            ipcRenderer.on('navigate-next-question', this.handleNextQuestion);
            ipcRenderer.on('scroll-response-up', this.handleScrollUp);
            ipcRenderer.on('scroll-response-down', this.handleScrollDown);
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._stopWaveformAnimation();

        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            if (this.handlePreviousQuestion) ipcRenderer.removeListener('navigate-previous-question', this.handlePreviousQuestion);
            if (this.handleNextQuestion) ipcRenderer.removeListener('navigate-next-question', this.handleNextQuestion);
            if (this.handleScrollUp) ipcRenderer.removeListener('scroll-response-up', this.handleScrollUp);
            if (this.handleScrollDown) ipcRenderer.removeListener('scroll-response-down', this.handleScrollDown);
        }
    }

    // Enter: send staged images + typed text. Never captures on its own — that
    // is the whole difference between Enter and the Analyze action.
    async handleSendText() {
        const textInput = this.shadowRoot.querySelector('#textInput');
        const message = textInput ? textInput.value.trim() : '';
        if (!message && this.stagedImages.length === 0) return;
        if (textInput) textInput.value = '';

        this.isAnalyzing = true;
        this._responseCountWhenStarted = this._modelTurnCount();
        await this.onSendText(message, { autoCapture: false });
    }

    handleTextKeydown(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            this.handleSendText();
        }
    }

    // The Analyze action (button / Cmd+Enter): always sends an image. If nothing
    // is staged it captures one for you; if something is staged it sends exactly
    // that and captures nothing.
    async handleScreenAnswer() {
        if (this.isAnalyzing) return;
        const textInput = this.shadowRoot.querySelector('#textInput');
        const message = textInput ? textInput.value.trim() : '';
        if (textInput) textInput.value = '';

        this.isAnalyzing = true;
        this._responseCountWhenStarted = this._modelTurnCount();
        await this.onSendText(message, { autoCapture: true });
    }

    _openLightbox(src) {
        this._lightboxSrc = src;
    }

    _startWaveformAnimation() {
        const canvas = this.shadowRoot.querySelector('.analyze-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;

        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        const dangerColor = getComputedStyle(this).getPropertyValue('--danger').trim() || '#EF4444';
        const startTime = performance.now();
        const FADE_IN = 0.5; // seconds
        const PARTICLE_SPREAD = 4; // px inward from border
        const PARTICLE_COUNT = 250;

        // Pill perimeter helpers
        const w = rect.width;
        const h = rect.height;
        const r = h / 2; // pill radius = half height
        const straightLen = w - 2 * r;
        const arcLen = Math.PI * r;
        const perimeter = 2 * straightLen + 2 * arcLen;

        // Given a distance along the perimeter, return {x, y, nx, ny} (position + inward normal)
        const pointOnPerimeter = d => {
            d = ((d % perimeter) + perimeter) % perimeter;
            // Top straight: left to right
            if (d < straightLen) {
                return { x: r + d, y: 0, nx: 0, ny: 1 };
            }
            d -= straightLen;
            // Right arc
            if (d < arcLen) {
                const angle = -Math.PI / 2 + (d / arcLen) * Math.PI;
                return {
                    x: w - r + Math.cos(angle) * r,
                    y: r + Math.sin(angle) * r,
                    nx: -Math.cos(angle),
                    ny: -Math.sin(angle),
                };
            }
            d -= arcLen;
            // Bottom straight: right to left
            if (d < straightLen) {
                return { x: w - r - d, y: h, nx: 0, ny: -1 };
            }
            d -= straightLen;
            // Left arc
            const angle = Math.PI / 2 + (d / arcLen) * Math.PI;
            return {
                x: r + Math.cos(angle) * r,
                y: r + Math.sin(angle) * r,
                nx: -Math.cos(angle),
                ny: -Math.sin(angle),
            };
        };

        // Pre-seed random offsets for stable particles
        const seeds = [];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            seeds.push({ pos: Math.random(), drift: Math.random(), depthSeed: Math.random() });
        }

        const draw = now => {
            const elapsed = (now - startTime) / 1000;
            const fade = Math.min(1, elapsed / FADE_IN);

            ctx.clearRect(0, 0, w, h);

            // ── Particle border ──
            ctx.fillStyle = dangerColor;
            for (let i = 0; i < PARTICLE_COUNT; i++) {
                const s = seeds[i];
                const along = (s.pos + s.drift * elapsed * 0.03) * perimeter;
                const depth = s.depthSeed * PARTICLE_SPREAD;
                const density = 1 - depth / PARTICLE_SPREAD;

                if (Math.random() > density) continue;

                const p = pointOnPerimeter(along);
                const px = p.x + p.nx * depth;
                const py = p.y + p.ny * depth;
                const size = 0.8 + density * 0.6;

                ctx.globalAlpha = fade * density * 0.85;
                ctx.beginPath();
                ctx.arc(px, py, size, 0, Math.PI * 2);
                ctx.fill();
            }

            // ── Waveform ──
            const midY = h / 2;
            const waves = [
                { freq: 3, amp: 0.35, speed: 2.5, opacity: 0.9, width: 1.8 },
                { freq: 5, amp: 0.2, speed: 3.5, opacity: 0.5, width: 1.2 },
                { freq: 7, amp: 0.12, speed: 5, opacity: 0.3, width: 0.8 },
            ];

            for (const wave of waves) {
                ctx.beginPath();
                ctx.strokeStyle = dangerColor;
                ctx.globalAlpha = wave.opacity * fade;
                ctx.lineWidth = wave.width;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';

                for (let x = 0; x <= w; x++) {
                    const norm = x / w;
                    const envelope = Math.sin(norm * Math.PI);
                    const y = midY + Math.sin(norm * Math.PI * 2 * wave.freq + elapsed * wave.speed) * (midY * wave.amp) * envelope;
                    if (x === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }

            ctx.globalAlpha = 1;
            this._animFrame = requestAnimationFrame(draw);
        };

        this._animFrame = requestAnimationFrame(draw);
    }

    _stopWaveformAnimation() {
        if (this._animFrame) {
            cancelAnimationFrame(this._animFrame);
            this._animFrame = null;
        }
        const canvas = this.shadowRoot.querySelector('.analyze-canvas');
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }

    scrollToBottom() {
        setTimeout(() => {
            const container = this.shadowRoot.querySelector('.response-container');
            if (container) {
                container.scrollTop = container.scrollHeight;
            }
        }, 0);
    }

    firstUpdated() {
        super.firstUpdated();
        this.updateResponseContent();
    }

    updated(changedProperties) {
        super.updated(changedProperties);
        if (changedProperties.has('questions') || changedProperties.has('currentQuestionIndex')) {
            this.updateResponseContent();
        }

        if (changedProperties.has('isAnalyzing')) {
            if (this.isAnalyzing) {
                this._startWaveformAnimation();
            } else {
                this._stopWaveformAnimation();
            }
        }

        if (changedProperties.has('questions') && this.isAnalyzing) {
            if (this._modelTurnCount() > this._responseCountWhenStarted) {
                this.isAnalyzing = false;
            }
        }
    }

    // User text is echoed verbatim, never parsed as markdown, so it has to be
    // escaped before it reaches innerHTML.
    _escapeHtml(text) {
        return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
    }

    updateResponseContent() {
        const container = this.shadowRoot.querySelector('#responseContainer');
        if (!container) return;

        const turns = this.getCurrentTurns();

        if (turns.length === 0) {
            // Nothing is captured until you ask, so the empty state says what to
            // do rather than implying the app is already watching.
            const attachKey = navigator.platform.toUpperCase().indexOf('MAC') >= 0 ? '⌘⇧A' : 'Ctrl+Shift+A';
            container.innerHTML = this.renderMarkdown(
                `Press **Analyze Question** to send what is on screen, or attach your own frames with \`${attachKey}\` first.`
            );
            return;
        }

        // The whole thread for this question, oldest first: what you sent and
        // what came back, so a sent message is visibly acknowledged.
        container.innerHTML = turns
            .map(turn => {
                if (turn.role === 'user') {
                    // Thumbnails of exactly what was sent, so there is never any
                    // doubt about which frames the model actually received.
                    const images = (turn.images || []).map(data => `<img src="data:image/jpeg;base64,${data}" alt="attached screenshot" />`).join('');
                    const text = turn.text ? this._escapeHtml(turn.text) : '';
                    const gallery = images ? `<div class="turn-images">${images}</div>` : '';
                    return `<div class="turn user-turn">${text}${gallery}</div>`;
                }
                return `<div class="turn">${this.renderMarkdown(turn.text)}</div>`;
            })
            .join('');

        if (this.shouldAnimateResponse) {
            this.dispatchEvent(new CustomEvent('response-animation-complete', { bubbles: true, composed: true }));
        }
    }

    render() {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const total = this.questions.length;

        return html`
            <div class="response-container" id="responseContainer"></div>

            <div class="response-nav">
                <button
                    class="nav-btn"
                    @click=${this.navigateToPreviousQuestion}
                    ?disabled=${this.currentQuestionIndex <= 0}
                    title="Previous question (${isMac ? '⌘' : 'Ctrl'}+[)"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                        <path
                            fill-rule="evenodd"
                            d="M11.78 5.22a.75.75 0 0 1 0 1.06L8.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06l-4.25-4.25a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z"
                            clip-rule="evenodd"
                        />
                    </svg>
                </button>
                <span class="response-counter">Question ${Math.max(this.currentQuestionIndex + 1, 1)} of ${Math.max(total, 1)}</span>
                <button
                    class="nav-btn"
                    @click=${this.navigateToNextQuestion}
                    ?disabled=${this.currentQuestionIndex >= total - 1}
                    title="Next question (${isMac ? '⌘' : 'Ctrl'}+])"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                        <path
                            fill-rule="evenodd"
                            d="M8.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 0 1 0-1.06Z"
                            clip-rule="evenodd"
                        />
                    </svg>
                </button>
                <button class="new-question-btn" @click=${() => this.onNewQuestion()} title="Start a new question with fresh context">
                    New question
                    <span class="analyze-btn-keys"><kbd>${isMac ? '⌘' : 'Ctrl'}</kbd><kbd>N</kbd></span>
                </button>
            </div>

            ${this._renderStageTray(isMac)}

            <div class="input-bar">
                <div class="input-bar-inner">
                    <input type="text" id="textInput" placeholder=${this._placeholder()} @keydown=${this.handleTextKeydown} />
                </div>
                <button
                    class="analyze-btn ${this.isAnalyzing ? 'analyzing' : ''}"
                    @click=${this.handleScreenAnswer}
                    title=${
                        this.stagedImages.length > 0
                            ? `Send ${this.stagedImages.length} attached screenshot(s)`
                            : 'Capture the screen now and send it'
                    }
                >
                    <canvas class="analyze-canvas"></canvas>
                    <span class="analyze-btn-content">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24">
                            <path
                                fill="none"
                                stroke="currentColor"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                stroke-width="2"
                                d="M13 3v7h6l-8 11v-7H5z"
                            />
                        </svg>
                        ${this._analyzeLabel()}
                        <span class="analyze-btn-keys"> <kbd>${isMac ? '⌘' : 'Ctrl'}</kbd><kbd>↵</kbd> </span>
                    </span>
                </button>
            </div>

            ${
                this._lightboxSrc
                    ? html`
                          <div class="lightbox" @click=${() => (this._lightboxSrc = null)}>
                              <img src=${this._lightboxSrc} alt="attached screenshot" />
                          </div>
                      `
                    : ''
            }
        `;
    }

    // The label states what the button will actually do, because "Analyze" means
    // something different once a question is in debugger mode.
    _analyzeLabel() {
        const staged = this.stagedImages.length;
        if (this.phase === 'debugging') return staged > 0 ? `Debug with ${staged}` : 'Debug this screen';
        if (this.phase === 'answered') return staged > 0 ? `Ask with ${staged}` : 'Ask about screen';
        return staged > 0 ? `Analyze ${staged} attached` : 'Analyze Question';
    }

    _placeholder() {
        if (this.phase === 'debugging') return 'What went wrong? (or just attach the error)';
        if (this.phase === 'answered') return 'Ask a follow-up...';
        return 'Type a message...';
    }

    // Visible proof of what is attached — the requirement is that the user never
    // has to guess whether their screenshot landed.
    _renderStageTray(isMac) {
        const attachKey = isMac ? '⌘⇧A' : 'Ctrl+Shift+A';

        if (this.stagedImages.length === 0) {
            if (this.phase !== 'debugging') return '';
            // In debugger mode the attach key is the main tool, so keep it on screen.
            return html`
                <div class="stage-tray">
                    <span class="stage-hint">Press <b>${attachKey}</b> to attach what the judge said — up to ${this.maxStagedImages}.</span>
                </div>
            `;
        }

        return html`
            <div class="stage-tray">
                <div class="stage-items">
                    ${this.stagedImages.map(
                        (data, i) => html`
                            <div class="stage-item">
                                <img
                                    src="data:image/jpeg;base64,${data}"
                                    alt="attached screenshot ${i + 1}"
                                    @click=${() => this._openLightbox(`data:image/jpeg;base64,${data}`)}
                                />
                                <button class="stage-remove" @click=${() => this.onRemoveStaged(i)} title="Remove">✕</button>
                            </div>
                        `
                    )}
                </div>
                <span class="stage-count">${this.stagedImages.length}/${this.maxStagedImages} attached</span>
                <span class="stage-hint">${attachKey} to add · sent on your next message</span>
            </div>
        `;
    }
}

customElements.define('assistant-view', AssistantView);
