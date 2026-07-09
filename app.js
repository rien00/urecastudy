const state = {
  manifest: [],
  exercise: null,
  blockIndex: 0,
  hintVisible: false,
};

const el = {
  exerciseSelect: document.getElementById('exerciseSelect'),
  progressText: document.getElementById('progressText'),
  progressFill: document.getElementById('progressFill'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  hintBtn: document.getElementById('hintBtn'),
  lectureRefBadge: document.getElementById('lectureRefBadge'),
  ghost: document.getElementById('ghost'),
  editor: document.getElementById('editor'),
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
  el.editor.addEventListener('scroll', syncGhostScroll);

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

  el.editor.value = block.template;
  el.ghost.textContent = block.solution;
  el.editor.scrollTop = 0;
  el.editor.scrollLeft = 0;
  syncGhostScroll();

  applyHintVisibility();
}

function toggleHint() {
  state.hintVisible = !state.hintVisible;
  applyHintVisibility();
}

function syncGhostScroll() {
  el.ghost.scrollTop = el.editor.scrollTop;
  el.ghost.scrollLeft = el.editor.scrollLeft;
}

function applyHintVisibility() {
  el.ghost.classList.toggle('is-visible', state.hintVisible);
  el.hintBtn.classList.toggle('is-active', state.hintVisible);
  el.hintBtn.textContent = state.hintVisible ? '힌트 숨기기' : '힌트 보기';
}

init().catch((err) => {
  console.error(err);
  el.explanationText.textContent = `데이터를 불러오지 못했습니다: ${err.message}`;
});
