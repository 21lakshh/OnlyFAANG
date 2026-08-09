const { GoogleGenAI } = require('@google/genai');
const { Annotation, StateGraph, START, END } = require('@langchain/langgraph');
const { getApiKey, getPreferences } = require('../storage');
const {
    CLASSIFY_PROMPT,
    MCQ_ANSWER_PROMPT,
    WEB_SEARCH_PROMPT,
    REVERSE_ENGINEER_PROMPT,
    MERGE_INTRO,
    MERGE_INSTRUCTIONS,
    DEBUG_CLASSIFY_PROMPT,
    DEBUG_PROMPTS,
    DEBUG_CLASSES,
} = require('./prompts');

// Fallbacks only — both are user-configurable on the Home tab. Every model
// offered there is verified to support image input and googleSearch.
const DEFAULT_CLASSIFY_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_ANSWER_MODEL = 'gemini-3.6-flash';

// Thinking budget per stage. Set explicitly rather than left to the model's
// default, which is both undocumented and model-dependent — gemini-3.6-flash
// defaults to roughly HIGH, which cost ~30s per coding question.
//
// Benchmarked on gemini-3.6-flash (Aug 2026), scoring by executing generated
// code against brute-force references over 200 random inputs per problem:
//
//   level     novel coding    latency   thought tokens
//   MINIMAL   600/600         4.9s      0
//   LOW       600/600        12.4s      1,532
//   MEDIUM    600/600        42.9s      7,174
//   HIGH      600/600        73.3s     14,704
//
// Accuracy never separated, so MEDIUM/HIGH buy nothing measurable while
// costing latency and — on a free-tier key — token quota.
//
// LOW rather than MINIMAL for the reasoning stages: the budget is a ceiling,
// not a fixed spend. At LOW the model used 289 thought tokens on easy problems
// and 1,532 on novel ones, i.e. it still scales effort with difficulty. MINIMAL
// pins it at zero with no adaptation, which removes the headroom that would
// cover problems harder than the benchmark set.
const THINKING = {
    // Coding-or-MCQ from a screenshot. Nothing to deliberate about, and the
    // lite model already spends zero here by default.
    classify: 'MINIMAL',
    // Judging whether a search hit is really the same problem. Benchmarked at
    // 8/8 with zero false accepts even at MINIMAL, but that test used clean
    // pre-summarised results; live grounded output is messier, so keep headroom.
    webSearch: 'LOW',
    // The answer itself whenever search finds nothing, which is the common case.
    // The most consequential stage in the pipeline.
    reverseEngineer: 'LOW',
    // Reconciling two already-worked-out inputs, not deriving from scratch.
    merge: 'LOW',
    // Speed matters most here and accuracy held at every level.
    mcq: 'LOW',
    // Labelling a failure from an error message or judge panel. Same shape of
    // task as `classify` — recognition, not deliberation.
    classifyError: 'MINIMAL',
    // The repair itself. time_limit is the one class where a bigger budget might
    // plausibly help, since it requires deriving a better complexity class — but
    // that is exactly what the benchmark above tested (novel coding), and LOW
    // matched HIGH at 600/600. Raise this first if repairs start coming up short.
    debug: 'LOW',
};

function thinkingConfig(stage) {
    return { thinkingConfig: { thinkingLevel: THINKING[stage] } };
}

// State for a single screenshot analysis run.
//
// web_search and reverse_engineer run concurrently, so they MUST write to
// different keys — LangGraph's default LastValue channel rejects two updates
// to the same key in one step (InvalidUpdateError).
const PipelineState = Annotation.Root({
    images: Annotation(),
    apiKey: Annotation(),
    customPrompt: Annotation(),
    searchEnabled: Annotation(),
    classifyModel: Annotation(),
    answerModel: Annotation(),
    questionType: Annotation(),
    webSearchResult: Annotation(),
    draftSolution: Annotation(),
    finalAnswer: Annotation(),
    model: Annotation(),
});

const NO_SEARCH_RESULT = { useful: false, summary: null, sources: [] };

// Up to MAX_ATTACHED_IMAGES frames per turn — a problem statement often needs
// more than one screen, so this returns an array to be spread into `parts`.
function imageParts(state) {
    return (state.images || []).map(data => ({ inlineData: { mimeType: 'image/jpeg', data } }));
}

function withUserContext(prompt, customPrompt) {
    if (!customPrompt || !customPrompt.trim()) return prompt;
    return `${prompt}\n\nUser-provided context\n-----\n${customPrompt}\n-----`;
}

function sendStatus(text) {
    require('./gemini').sendToRenderer('update-status', text);
}

// ── Terminal logging ──
// Stage-by-stage trace so a run can be judged from the terminal: whether search
// found anything, whether merge ran, and whether it actually changed the code.

const LOG_PREFIX = '[pipeline]';

function log(line) {
    console.log(`${LOG_PREFIX} ${line}`);
}

function secs(startedAt) {
    return `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
}

// First fenced code block, used to tell a real code change from reformatting.
function extractCode(text) {
    const match = (text || '').match(/```[\w-]*\n([\s\S]*?)```/);
    return match ? match[1].trim() : null;
}

// ── Nodes ──

async function classifyNode(state) {
    sendStatus('Reading question…');
    const startedAt = Date.now();

    const ai = new GoogleGenAI({ apiKey: state.apiKey });
    const response = await ai.models.generateContent({
        model: state.classifyModel,
        contents: [{ role: 'user', parts: [...imageParts(state), { text: CLASSIFY_PROMPT }] }],
        config: {
            ...thinkingConfig('classify'),
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'object',
                properties: { questionType: { type: 'string', enum: ['coding', 'mcq'] } },
                required: ['questionType'],
            },
        },
    });

    const parsed = JSON.parse(response.text);
    const questionType = parsed.questionType === 'coding' ? 'coding' : 'mcq';
    log(`classify      -> ${questionType}   (${state.classifyModel}, ${THINKING.classify}, ${secs(startedAt)})`);
    return { questionType };
}

function routeAfterClassify(state) {
    // Returning an array fans out to both nodes in parallel.
    return state.questionType === 'coding' ? ['web_search', 'reverse_engineer'] : ['answer_mcq'];
}

async function answerMcqNode(state) {
    sendStatus('Multiple choice — answering…');
    const startedAt = Date.now();

    const ai = new GoogleGenAI({ apiKey: state.apiKey });
    const finalAnswer = await streamAnswer(
        ai,
        state.answerModel,
        withUserContext(MCQ_ANSWER_PROMPT, state.customPrompt),
        [{ role: 'user', parts: [...imageParts(state), { text: 'Answer the question in this screenshot.' }] }],
        'mcq'
    );

    log(`answer_mcq    -> answered   (${state.answerModel}, ${THINKING.mcq}, ${secs(startedAt)})`);
    return { finalAnswer, model: state.answerModel };
}

async function webSearchNode(state) {
    if (!state.searchEnabled) {
        log('web_search    -> SKIPPED (Google Search disabled in Settings)');
        return { webSearchResult: NO_SEARCH_RESULT };
    }

    sendStatus('Coding question — searching for references…');
    const startedAt = Date.now();

    // A failed search must not sink the run; the derived solution still stands.
    try {
        const ai = new GoogleGenAI({ apiKey: state.apiKey });
        const response = await ai.models.generateContent({
            model: state.answerModel,
            contents: [{ role: 'user', parts: [...imageParts(state), { text: WEB_SEARCH_PROMPT }] }],
            config: { ...thinkingConfig('webSearch'), tools: [{ googleSearch: {} }] },
        });

        const result = parseWebSearchResult(response.text || '');
        if (result.useful) {
            log(`web_search    -> USEFUL, ${result.sources.length} source(s)   (${state.answerModel}, ${THINKING.webSearch}, ${secs(startedAt)})`);
            result.sources.forEach(url => log(`                 · ${url}`));
            log(`                 summary: ${result.summary.replace(/\s+/g, ' ').slice(0, 160)}${result.summary.length > 160 ? '…' : ''}`);
        } else {
            log(`web_search    -> nothing relevant found   (${state.answerModel}, ${THINKING.webSearch}, ${secs(startedAt)})`);
        }
        return { webSearchResult: result };
    } catch (error) {
        log(`web_search    -> FAILED (${error.message}) — continuing without a reference`);
        return { webSearchResult: NO_SEARCH_RESULT };
    }
}

// Parses the USEFUL / SOURCES / SUMMARY block. Anything malformed or empty is
// treated as "not useful" — a bad reference is worse than none.
function parseWebSearchResult(text) {
    const useful = /USEFUL:\s*yes/i.test(text);
    if (!useful) return NO_SEARCH_RESULT;

    const summaryMatch = text.match(/SUMMARY:\s*([\s\S]*)/i);
    const summary = summaryMatch ? summaryMatch[1].trim() : '';
    if (!summary || /^N\/A$/i.test(summary)) return NO_SEARCH_RESULT;

    const sourcesMatch = text.match(/SOURCES:\s*(.+)/i);
    const sources = sourcesMatch
        ? sourcesMatch[1]
              .split(',')
              .map(s => s.trim())
              .filter(s => s && !/^none$/i.test(s))
        : [];

    return { useful: true, summary, sources };
}

async function reverseEngineerNode(state) {
    sendStatus('Working through edge cases…');
    const startedAt = Date.now();

    const ai = new GoogleGenAI({ apiKey: state.apiKey });
    const response = await ai.models.generateContent({
        model: state.answerModel,
        contents: [{ role: 'user', parts: [...imageParts(state), { text: 'Solve the coding question in this screenshot.' }] }],
        config: {
            ...thinkingConfig('reverseEngineer'),
            systemInstruction: withUserContext(REVERSE_ENGINEER_PROMPT, state.customPrompt),
        },
    });

    const draftSolution = response.text || '';
    const draftCode = extractCode(draftSolution);
    log(
        `reverse_eng   -> draft ready, ${draftCode ? `${draftCode.split('\n').length} lines of code` : 'NO code block'}   ` +
            `(${state.answerModel}, ${THINKING.reverseEngineer}, ${secs(startedAt)})`
    );
    return { draftSolution };
}

// Passthrough junction. Exists so the useful/useless decision is a visible edge
// in the graph rather than a hidden branch inside another node.
async function awaitParallelNode() {
    return {};
}

function routeAfterParallel(state) {
    const search = state.webSearchResult;
    // Nothing worth reconciling — skip a whole generation and emit the
    // derived solution as-is. This is the common case for real OA questions.
    return search && search.useful ? 'merge_and_finalize' : 'emit_draft';
}

async function emitDraftNode(state) {
    const draft = state.draftSolution || '';
    log('merge         -> SKIPPED (no useful reference) — derived solution shipped unchanged');
    if (draft.trim()) {
        // Already fully generated, so this lands instantly rather than streaming.
        require('./gemini').sendToRenderer('new-response', draft);
    }
    return { finalAnswer: draft, model: state.answerModel };
}

async function mergeAndFinalizeNode(state) {
    sendStatus('Cross-checking against reference…');
    const startedAt = Date.now();

    const search = state.webSearchResult;
    const systemInstruction = withUserContext([MERGE_INTRO, MERGE_INSTRUCTIONS].join('\n\n'), state.customPrompt);

    const userText = [
        'Solution derived from the problem statement and its edge cases:',
        state.draftSolution || '(none produced)',
        '',
        'Reference found online for this problem:',
        search.summary,
        search.sources.length ? `\nSources: ${search.sources.join(', ')}` : '',
    ].join('\n');

    const ai = new GoogleGenAI({ apiKey: state.apiKey });
    const finalAnswer = await streamAnswer(
        ai,
        state.answerModel,
        systemInstruction,
        [{ role: 'user', parts: [...imageParts(state), { text: userText }] }],
        'merge'
    );

    // The question this logging exists to answer: did the reference actually
    // change the code, or did merge just reword the surrounding prose?
    const draftCode = extractCode(state.draftSolution);
    const finalCode = extractCode(finalAnswer);
    let verdict;
    if (!draftCode || !finalCode) {
        verdict = 'could not compare (missing code block)';
    } else if (draftCode === finalCode) {
        verdict = 'code UNCHANGED — reference agreed with the derived solution';
    } else {
        verdict = `code CHANGED by reference (${draftCode.split('\n').length} -> ${finalCode.split('\n').length} lines)`;
    }
    log(`merge         -> ran, ${verdict}   (${state.answerModel}, ${THINKING.merge}, ${secs(startedAt)})`);

    return { finalAnswer, model: state.answerModel };
}

// Streams to the renderer on the existing contract: 'new-response' for the
// first chunk, 'update-response' after, each carrying the full accumulated
// text rather than a delta. AssistantView depends on this exact shape.
async function streamAnswer(ai, model, systemInstruction, contents, stage) {
    const { sendToRenderer } = require('./gemini');

    const response = await ai.models.generateContentStream({
        model,
        contents,
        config: { ...thinkingConfig(stage), systemInstruction },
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

    return fullText;
}

// ── Graph ──

let compiledGraph = null;

function getCompiledGraph() {
    if (compiledGraph) return compiledGraph;

    compiledGraph = new StateGraph(PipelineState)
        .addNode('classify', classifyNode)
        .addNode('answer_mcq', answerMcqNode)
        .addNode('web_search', webSearchNode)
        .addNode('reverse_engineer', reverseEngineerNode)
        .addNode('await_parallel', awaitParallelNode)
        .addNode('emit_draft', emitDraftNode)
        .addNode('merge_and_finalize', mergeAndFinalizeNode)
        .addEdge(START, 'classify')
        .addConditionalEdges('classify', routeAfterClassify, ['answer_mcq', 'web_search', 'reverse_engineer'])
        .addEdge('answer_mcq', END)
        .addEdge('web_search', 'await_parallel')
        .addEdge('reverse_engineer', 'await_parallel')
        .addConditionalEdges('await_parallel', routeAfterParallel, ['emit_draft', 'merge_and_finalize'])
        .addEdge('emit_draft', END)
        .addEdge('merge_and_finalize', END)
        .compile();

    return compiledGraph;
}

// ── Debugger mode ──
//
// Runs on every send after a coding question has been analysed. The question's
// own contents already hold the original problem screenshot and the previous
// solution, so a repair turn is cheap: classify what broke, then apply the
// prompt written for that specific kind of break.
//
// Two nodes rather than seven: the seven classes select a system prompt, which
// does not need seven near-identical graph nodes.

const DebugState = Annotation.Root({
    images: Annotation(),
    userText: Annotation(),
    apiKey: Annotation(),
    customPrompt: Annotation(),
    classifyModel: Annotation(),
    answerModel: Annotation(),
    priorContents: Annotation(),
    errorClass: Annotation(),
    finalAnswer: Annotation(),
    model: Annotation(),
});

const DEBUG_LOG_PREFIX = '[debug]';

function debugLog(line) {
    console.log(`${DEBUG_LOG_PREFIX} ${line}`);
}

// What the user sees while each class is being worked on.
const DEBUG_STATUS = {
    syntax_error: 'Compile error — fixing…',
    runtime_error: 'Crash — tracing the cause…',
    wrong_answer: 'Wrong answer — finding the bug…',
    all_wrong: 'All tests failed — re-reading the problem…',
    time_limit: 'Too slow — finding a faster algorithm…',
    wrong_format: 'Output format — matching the expected shape…',
    clarification: 'Answering…',
};

// One-line reminder of the strategy each class enforces, so the terminal trace
// explains *why* a given repair behaved the way it did.
const DEBUG_STRATEGY = {
    syntax_error: 'mechanical fix only, algorithm must not change',
    runtime_error: 'guard the throwing operation, keep the approach',
    wrong_answer: 'minimal change, keep the approach',
    all_wrong: 're-read the problem and the I/O contract first',
    time_limit: 'approach MUST change to a better complexity class',
    wrong_format: 'output contract only, algorithm must not change',
    clarification: 'answer the question, no code change expected',
};

async function classifyErrorNode(state) {
    sendStatus('Reading what went wrong…');
    const startedAt = Date.now();

    // Only the new evidence is needed to tell a syntax error from a timeout —
    // the problem statement would just make this call more expensive.
    const parts = [...imageParts(state)];
    parts.push({ text: state.userText ? `${DEBUG_CLASSIFY_PROMPT}\n\nWhat the user said:\n${state.userText}` : DEBUG_CLASSIFY_PROMPT });

    try {
        const ai = new GoogleGenAI({ apiKey: state.apiKey });
        const response = await ai.models.generateContent({
            model: state.classifyModel,
            contents: [{ role: 'user', parts }],
            config: {
                ...thinkingConfig('classifyError'),
                responseMimeType: 'application/json',
                responseSchema: {
                    type: 'object',
                    properties: { errorClass: { type: 'string', enum: DEBUG_CLASSES } },
                    required: ['errorClass'],
                },
            },
        });

        const parsed = JSON.parse(response.text);
        const errorClass = DEBUG_CLASSES.includes(parsed.errorClass) ? parsed.errorClass : 'wrong_answer';
        debugLog(`classify_error -> ${errorClass}   (${state.classifyModel}, ${THINKING.classifyError}, ${secs(startedAt)})`);
        debugLog(`                  strategy: ${DEBUG_STRATEGY[errorClass]}`);
        return { errorClass };
    } catch (error) {
        // Never block a repair on a failed label — wrong_answer is the most
        // common case and its prompt is the least destructive.
        debugLog(`classify_error -> FAILED (${error.message}) — defaulting to wrong_answer`);
        return { errorClass: 'wrong_answer' };
    }
}

async function debugNode(state) {
    const errorClass = state.errorClass;
    sendStatus(DEBUG_STATUS[errorClass] || 'Debugging…');
    const startedAt = Date.now();

    const parts = [...imageParts(state)];
    parts.push({ text: state.userText || 'This is what happened when I ran your solution. Fix it.' });

    // The question's existing contents carry the original problem screenshot and
    // the previous solution, so the repair has everything it needs to be targeted.
    const contents = [...(state.priorContents || []), { role: 'user', parts }];

    const ai = new GoogleGenAI({ apiKey: state.apiKey });
    const finalAnswer = await streamAnswer(ai, state.answerModel, withUserContext(DEBUG_PROMPTS[errorClass], state.customPrompt), contents, 'debug');

    // The question this trace exists to answer: did the repair actually change
    // the code, and did it respect the strategy its class was supposed to enforce?
    const priorCode = extractCode(lastModelText(state.priorContents));
    const newCode = extractCode(finalAnswer);
    let verdict;
    if (!newCode) {
        verdict = errorClass === 'clarification' ? 'no code block (expected — clarification)' : 'NO code block returned';
    } else if (!priorCode) {
        verdict = `${newCode.split('\n').length} lines (no prior code to compare)`;
    } else if (priorCode === newCode) {
        verdict = 'code UNCHANGED';
    } else {
        verdict = `code CHANGED (${priorCode.split('\n').length} -> ${newCode.split('\n').length} lines)`;
    }
    debugLog(`debug          -> ${verdict}   (${state.answerModel}, ${THINKING.debug}, ${secs(startedAt)})`);

    // Flag the cases where the model ignored what its class demanded.
    const mustNotChange = errorClass === 'syntax_error' || errorClass === 'wrong_format';
    if (mustNotChange && verdict.startsWith('code CHANGED')) {
        const delta = Math.abs(newCode.split('\n').length - priorCode.split('\n').length);
        if (delta > 5) {
            debugLog(`                  ⚠ ${errorClass} rewrote ${delta} lines — expected a targeted fix, not a rewrite`);
        }
    }
    if (errorClass === 'time_limit' && verdict === 'code UNCHANGED') {
        debugLog('                  ⚠ time_limit produced identical code — the algorithm was supposed to change');
    }

    return { finalAnswer, model: state.answerModel };
}

// Text of the most recent model turn, used to diff the previous solution
// against the repaired one.
function lastModelText(contents) {
    if (!contents) return null;
    for (let i = contents.length - 1; i >= 0; i--) {
        if (contents[i].role === 'model') {
            const textPart = (contents[i].parts || []).find(part => part.text);
            return textPart ? textPart.text : null;
        }
    }
    return null;
}

let compiledDebugGraph = null;

function getCompiledDebugGraph() {
    if (compiledDebugGraph) return compiledDebugGraph;

    compiledDebugGraph = new StateGraph(DebugState)
        .addNode('classify_error', classifyErrorNode)
        .addNode('debug', debugNode)
        .addEdge(START, 'classify_error')
        .addEdge('classify_error', 'debug')
        .addEdge('debug', END)
        .compile();

    return compiledDebugGraph;
}

// ── Entry point ──

// The first analysis of a question. Runs exactly once per question — every
// later send goes to runDebugPipeline instead. `fallbackPrompt` is the original
// prompt, used only if the pipeline itself fails.
async function runQuestionPipeline(images, fallbackPrompt) {
    const { isSessionActive, sendToRenderer, recordScreenTurn, sendMessageToGemini } = require('./gemini');

    if (!isSessionActive()) {
        return { success: false, error: 'No active session' };
    }

    const apiKey = getApiKey();
    if (!apiKey) {
        return { success: false, error: 'No API key configured' };
    }

    const runStartedAt = Date.now();

    try {
        const prefs = await getPreferences();
        log(`── run start   ${images.length} screenshot(s), search ${prefs.googleSearchEnabled !== false ? 'on' : 'off'}`);

        const result = await getCompiledGraph().invoke({
            images,
            apiKey,
            customPrompt: prefs.customPrompt || '',
            searchEnabled: prefs.googleSearchEnabled !== false,
            classifyModel: prefs.classifierModel || DEFAULT_CLASSIFY_MODEL,
            answerModel: prefs.selectedGeminiModel || DEFAULT_ANSWER_MODEL,
        });

        if (!result.finalAnswer || !result.finalAnswer.trim()) {
            throw new Error('Pipeline produced no answer');
        }

        const label = result.questionType === 'coding' ? 'Screenshot: coding question' : 'Screenshot: multiple-choice question';
        recordScreenTurn(images, label, result.finalAnswer, result.model, result.questionType);

        // Coding questions now accept repair turns; MCQs fall back to plain
        // follow-up chat, which is what the phase change encodes.
        log(`── run done    ${result.questionType}, ${secs(runStartedAt)} total`);
        log(
            `── phase       -> ${result.questionType === 'coding' ? 'debugging (next send goes to the debugger)' : 'answered (next send is a plain follow-up)'}`
        );
        sendToRenderer('update-status', 'Ready');
        return { success: true, text: result.finalAnswer, model: result.model };
    } catch (error) {
        // Never leave the UI waiting on a stage that died — fall back to the
        // original single-call behavior, which reports its own errors.
        log(`── run FAILED after ${secs(runStartedAt)}: ${error.message} — falling back to single call`);
        return await sendMessageToGemini(fallbackPrompt, images[0]);
    }
}

// Every send after a coding question has been analysed. Repairs the previous
// solution using the evidence the user just attached.
async function runDebugPipeline(images, userText) {
    const { isSessionActive, sendToRenderer, recordDebugTurn, sendMessageToGemini, getActiveQuestionContents } = require('./gemini');

    if (!isSessionActive()) {
        return { success: false, error: 'No active session' };
    }

    const apiKey = getApiKey();
    if (!apiKey) {
        return { success: false, error: 'No API key configured' };
    }

    const runStartedAt = Date.now();
    const label = userText || '(screenshots only)';

    try {
        const prefs = await getPreferences();
        debugLog(
            `── debug start ${images.length} screenshot(s), ${userText ? `"${userText.slice(0, 60)}${userText.length > 60 ? '…' : ''}"` : 'no text'}`
        );

        const priorContents = getActiveQuestionContents();
        debugLog(`               context: ${priorContents.length} prior turn(s), problem statement pinned`);

        const result = await getCompiledDebugGraph().invoke({
            images,
            userText,
            apiKey,
            priorContents,
            customPrompt: prefs.customPrompt || '',
            classifyModel: prefs.classifierModel || DEFAULT_CLASSIFY_MODEL,
            answerModel: prefs.selectedGeminiModel || DEFAULT_ANSWER_MODEL,
        });

        if (!result.finalAnswer || !result.finalAnswer.trim()) {
            throw new Error('Debugger produced no answer');
        }

        recordDebugTurn(images, label, result.finalAnswer, result.model);

        debugLog(`── debug done  ${result.errorClass}, ${secs(runStartedAt)} total`);
        sendToRenderer('update-status', 'Ready');
        return { success: true, text: result.finalAnswer, model: result.model, errorClass: result.errorClass };
    } catch (error) {
        // Stay in the same question rather than dead-ending: a plain follow-up
        // still sees the problem and the previous solution.
        debugLog(`── debug FAILED after ${secs(runStartedAt)}: ${error.message} — falling back to a plain follow-up`);
        return await sendMessageToGemini(userText || 'This is what happened when I ran your solution. Fix it.', images);
    }
}

module.exports = {
    runQuestionPipeline,
    runDebugPipeline,
    parseWebSearchResult,
    routeAfterClassify,
    routeAfterParallel,
    lastModelText,
    DEBUG_STRATEGY,
};
