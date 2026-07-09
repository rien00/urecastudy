const state = {
  manifest: [],
  exercise: null,
  blockIndex: 0,
  hintVisible: false,
  mode: 'freeform', // 'freeform' | 'segmented' — which UI the current block uses
  blanks: [], // segmented mode only: [{ ghostEl, inputEl }]
};

const el = {
  exerciseSelect: document.getElementById('exerciseSelect'),
  progressText: document.getElementById('progressText'),
  progressFill: document.getElementById('progressFill'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  hintBtn: document.getElementById('hintBtn'),
  lectureRefBadge: document.getElementById('lectureRefBadge'),
  codeWrap: document.querySelector('.code-wrap'),
  ghost: document.getElementById('ghost'),
  highlight: document.getElementById('highlight'),
  editor: document.getElementById('editor'),
  segmented: document.getElementById('segmented'),
  explanationText: document.getElementById('explanationText'),
};

const CUSTOM_EXERCISES_KEY = 'learningapp.customExercises';

async function init() {
  state.manifest = await fetchJson('exercises/manifest.json');
  const customExercises = loadCustomExercises();

  const builtInOptions = state.manifest
    .map((item) => `<option value="${item.file}">${item.title}</option>`)
    .join('');
  const customOptions = customExercises
    .map((item) => `<option value="custom:${item.id}">(내가 만든) ${item.title}</option>`)
    .join('');
  el.exerciseSelect.innerHTML = builtInOptions + customOptions;

  el.exerciseSelect.addEventListener('change', () => {
    loadExercise(el.exerciseSelect.value);
  });
  el.prevBtn.addEventListener('click', () => goTo(state.blockIndex - 1));
  el.nextBtn.addEventListener('click', () => goTo(state.blockIndex + 1));
  el.hintBtn.addEventListener('click', toggleHint);
  el.editor.addEventListener('scroll', syncHorizontalScroll);
  el.editor.addEventListener('input', () => {
    renderHighlight();
    autosizeEditor();
  });

  const requested = new URLSearchParams(window.location.search).get('ex');
  if (requested && (state.manifest.some((item) => item.file === requested) || requested.startsWith('custom:'))) {
    await loadExercise(requested);
  } else if (state.manifest.length > 0) {
    await loadExercise(state.manifest[0].file);
  }
}

async function fetchJson(path) {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`${path} 로드 실패 (${res.status})`);
  }
  return res.json();
}

function loadCustomExercises() {
  try {
    return JSON.parse(window.localStorage.getItem(CUSTOM_EXERCISES_KEY) || '[]');
  } catch {
    return [];
  }
}

async function loadExercise(value) {
  if (value.startsWith('custom:')) {
    const id = value.slice('custom:'.length);
    const found = loadCustomExercises().find((item) => item.id === id);
    if (!found) {
      throw new Error('저장된 강의를 찾을 수 없습니다. 삭제되었을 수 있습니다.');
    }
    state.exercise = found.data;
  } else {
    state.exercise = await fetchJson(`exercises/${value}`);
  }
  el.exerciseSelect.value = value;
  goTo(0);
}

function goTo(index) {
  const total = state.exercise.blocks.length;
  state.blockIndex = Math.min(Math.max(index, 0), total - 1);
  state.hintVisible = false;
  renderBlock();
}

function renderBlock() {
  const blocks = state.exercise.blocks;
  const total = blocks.length;
  const block = blocks[state.blockIndex];

  el.progressText.textContent = `${state.blockIndex + 1} / ${total}`;
  el.progressFill.style.width = `${((state.blockIndex + 1) / total) * 100}%`;
  el.prevBtn.disabled = state.blockIndex === 0;
  el.nextBtn.disabled = state.blockIndex === total - 1;

  el.lectureRefBadge.textContent = block.lectureRef;
  el.explanationText.textContent = block.explanation;

  // Blocks authored with underscore blanks (built-in exercises) get the
  // fill-in-the-blank UI, where only the blanks are editable. Blocks with no
  // underscores (the "upload my whole file" typing-practice mode) have
  // nothing that counts as "given" code to protect, so they keep the free
  // typing surface instead.
  state.mode = block.template.includes('_') ? 'segmented' : 'freeform';
  el.codeWrap.hidden = state.mode !== 'freeform';
  el.segmented.hidden = state.mode !== 'segmented';

  if (state.mode === 'segmented') {
    renderSegmented(block);
  } else {
    renderFreeform(block);
  }

  applyHintVisibility();
}

function renderFreeform(block) {
  el.editor.value = block.template;
  el.ghost.textContent = block.solution;
  el.editor.scrollLeft = 0;
  el.codeWrap.scrollTop = 0;

  renderHighlight();
  autosizeEditor();
  syncHorizontalScroll();
}

function renderSegmented(block) {
  const segments = splitBlankSegments(block.template);
  const answers = extractAnswers(segments, block.solution);

  state.blanks = [];
  el.segmented.innerHTML = '';
  let blankIndex = 0;

  for (const segment of segments) {
    if (segment.type === 'fixed') {
      if (segment.text === '') continue;
      const span = document.createElement('span');
      span.innerHTML = highlightCode(segment.text);
      el.segmented.appendChild(span);
      continue;
    }

    const answer = answers[blankIndex++];
    const wrap = document.createElement('span');
    wrap.className = 'blank-wrap';

    const ghost = document.createElement('span');
    ghost.className = 'blank-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.textContent = answer;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'blank-input';
    input.spellcheck = false;
    input.autocapitalize = 'off';
    input.autocomplete = 'off';
    input.style.width = `${Math.max(answer.length, 2)}ch`;
    input.addEventListener('input', () => {
      input.style.width = `${Math.max(answer.length, input.value.length, 2)}ch`;
    });

    wrap.append(ghost, input);
    el.segmented.appendChild(wrap);
    state.blanks.push({ ghostEl: ghost, inputEl: input });
  }

  el.segmented.scrollTop = 0;
}

// A blank is any maximal run of underscores in the template. Because blanks
// are always authored confined to a single line (no underscore run ever
// crosses a newline), each one maps to exactly one inline input — no need to
// merge runs across lines.
function splitBlankSegments(template) {
  const pattern = /_+/g;
  const segments = [];
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(template))) {
    segments.push({ type: 'fixed', text: template.slice(lastIndex, match.index) });
    segments.push({ type: 'blank' });
    lastIndex = match.index + match[0].length;
  }
  segments.push({ type: 'fixed', text: template.slice(lastIndex) });
  return segments;
}

// template and solution share identical fixed text around each blank, but
// the underscore run's length doesn't necessarily match the real answer's
// length — so answers are recovered by locating each fixed segment inside
// `solution` in order, and taking whatever falls between two such anchors.
function extractAnswers(segments, solution) {
  const answers = [];
  let cursor = 0;
  let pendingBlankStart = null;

  for (const segment of segments) {
    if (segment.type === 'blank') {
      if (pendingBlankStart === null) pendingBlankStart = cursor;
      continue;
    }
    if (segment.text === '') continue;
    const foundAt = solution.indexOf(segment.text, cursor);
    if (foundAt === -1) {
      throw new Error('template과 solution의 구조가 일치하지 않습니다.');
    }
    if (pendingBlankStart !== null) {
      answers.push(solution.slice(pendingBlankStart, foundAt));
      pendingBlankStart = null;
    }
    cursor = foundAt + segment.text.length;
  }
  if (pendingBlankStart !== null) {
    answers.push(solution.slice(pendingBlankStart));
  }
  return answers;
}

function toggleHint() {
  state.hintVisible = !state.hintVisible;
  applyHintVisibility();
}

// The textarea sits in normal document flow and grows to fit its content, so
// the wrapping .code-wrap (not the textarea) is what scrolls. That keeps the
// ghost/highlight layers (position:absolute; inset:0) locked to the same
// height with zero JS — see the comment above .code-wrap in style.css.
function autosizeEditor() {
  el.editor.style.height = 'auto';
  el.editor.style.height = `${el.editor.scrollHeight}px`;
}

function syncHorizontalScroll() {
  el.ghost.scrollLeft = el.editor.scrollLeft;
  el.highlight.scrollLeft = el.editor.scrollLeft;
}

function renderHighlight() {
  el.highlight.innerHTML = highlightCode(el.editor.value);
}

const TOKEN_PATTERN = new RegExp(
  [
    '(?<comment>//.*|/\\*[\\s\\S]*?\\*/)',
    "(?<string>\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*'|`(?:[^`\\\\]|\\\\.)*`)",
    '(?<tag></?[A-Za-z][\\w-]*(?:\\s[^<>]*)?>)',
    '(?<annotation>@[A-Za-z_]\\w*)',
    '(?<number>\\b\\d+(?:\\.\\d+)?\\b)',
    '(?<keyword>\\b(?:public|private|protected|static|final|abstract|void|class|interface|extends|implements|package|import|new|return|if|else|for|while|do|switch|case|default|break|continue|try|catch|finally|throw|throws|this|super|true|false|null|const|let|var|function|async|await|export|from|as|type|typeof|instanceof|in|of|delete|yield)\\b)',
  ].join('|'),
  'g'
);

function highlightCode(code) {
  let html = '';
  let lastIndex = 0;
  for (const match of code.matchAll(TOKEN_PATTERN)) {
    html += escapeHtml(code.slice(lastIndex, match.index));
    const [type, text] = Object.entries(match.groups).find(([, value]) => value !== undefined);
    html += `<span class="tok-${type}">${escapeHtml(text)}</span>`;
    lastIndex = match.index + match[0].length;
  }
  html += escapeHtml(code.slice(lastIndex));
  return html;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function applyHintVisibility() {
  el.ghost.classList.toggle('is-visible', state.hintVisible);
  for (const blank of state.blanks) {
    blank.ghostEl.classList.toggle('is-visible', state.hintVisible);
  }
  el.hintBtn.classList.toggle('is-active', state.hintVisible);
  el.hintBtn.textContent = state.hintVisible ? '힌트 숨기기' : '힌트 보기';
}

init().catch((err) => {
  console.error(err);
  el.explanationText.textContent = `데이터를 불러오지 못했습니다: ${err.message}`;
});
