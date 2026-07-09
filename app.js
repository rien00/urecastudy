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

async function init() {
  state.manifest = await fetchJson('exercises/manifest.json');
  el.exerciseSelect.innerHTML = state.manifest
    .map((item) => `<option value="${item.file}">${item.title}</option>`)
    .join('');

  el.exerciseSelect.addEventListener('change', () => {
    loadExercise(el.exerciseSelect.value);
  });
  el.prevBtn.addEventListener('click', () => goTo(state.blockIndex - 1));
  el.nextBtn.addEventListener('click', () => goTo(state.blockIndex + 1));
  el.hintBtn.addEventListener('click', toggleHint);
  el.editor.addEventListener('scroll', syncGhostScroll);

  if (state.manifest.length > 0) {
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

async function loadExercise(file) {
  state.exercise = await fetchJson(`exercises/${file}`);
  el.exerciseSelect.value = file;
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
