const CUSTOM_EXERCISES_KEY = 'learningapp.customExercises';

const el = {
  titleInput: document.getElementById('titleInput'),
  codeFiles: document.getElementById('codeFiles'),
  codeText: document.getElementById('codeText'),
  startBtn: document.getElementById('startBtn'),
  statusArea: document.getElementById('statusArea'),
  savedList: document.getElementById('savedList'),
};

function init() {
  el.startBtn.addEventListener('click', handleStart);
  renderSavedList();
}

async function handleStart() {
  const files = Array.from(el.codeFiles.files || []);
  const pasted = el.codeText.value.trim();

  if (files.length === 0 && !pasted) {
    return setStatus('코드 파일을 올리거나 직접 붙여넣어주세요.', 'error');
  }

  setStatus('코드를 읽는 중...', 'loading');

  const blocks = [];
  for (const file of files) {
    const content = await file.text();
    if (!content.trim()) continue;
    blocks.push(makeBlock(file.name, content));
  }
  if (pasted) {
    blocks.push(makeBlock('붙여넣은 코드', pasted));
  }

  if (blocks.length === 0) {
    return setStatus('비어 있지 않은 코드가 없습니다.', 'error');
  }

  const title = el.titleInput.value.trim() || (files[0] ? files[0].name : '내가 올린 코드');
  const id = slugify(title) + '-' + Date.now().toString(36);
  const data = { title, blocks };

  const list = loadCustomExercises();
  list.push({ id, title, data });
  window.localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(list));

  window.location.href = `index.html?ex=custom:${encodeURIComponent(id)}`;
}

function makeBlock(name, content) {
  const normalized = content.replace(/\r\n/g, '\n');
  return {
    id: slugify(name),
    lectureRef: name,
    explanation: `${name} 전체를 처음부터 끝까지 따라 입력해보세요. 막히면 "힌트 보기"로 원본 코드를 옅은 회색으로 띄워놓고 그 위에 그대로 따라 칠 수 있습니다.`,
    template: normalized.split('\n').map(() => '').join('\n'),
    solution: normalized,
  };
}

function loadCustomExercises() {
  try {
    return JSON.parse(window.localStorage.getItem(CUSTOM_EXERCISES_KEY) || '[]');
  } catch {
    return [];
  }
}

function renderSavedList() {
  const list = loadCustomExercises();
  if (list.length === 0) {
    el.savedList.innerHTML = '<li class="saved-list__empty">아직 저장된 코드가 없습니다.</li>';
    return;
  }
  el.savedList.innerHTML = list
    .map(
      (item) => `
        <li>
          <span>
            <span class="saved-list__name">${escapeHtml(item.title)}</span>
            <span class="saved-list__meta"> · 블록 ${item.data.blocks.length}개</span>
          </span>
          <span class="saved-list__actions">
            <button class="btn btn-outline" type="button" data-practice="${item.id}">연습하기</button>
            <button class="btn btn-outline" type="button" data-delete="${item.id}">삭제</button>
          </span>
        </li>`
    )
    .join('');

  el.savedList.querySelectorAll('[data-practice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.location.href = `index.html?ex=custom:${encodeURIComponent(btn.dataset.practice)}`;
    });
  });
  el.savedList.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delete;
      const next = loadCustomExercises().filter((item) => item.id !== id);
      window.localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(next));
      renderSavedList();
    });
  });
}

function setStatus(message, kind) {
  el.statusArea.textContent = message;
  el.statusArea.className = 'status-area' + (kind ? ` is-${kind}` : '');
}

function slugify(text) {
  return (
    text
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[^a-z0-9가-힣]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'code'
  );
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

init();
