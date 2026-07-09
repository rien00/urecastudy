// 버전을 고정하지 않으면(esm.run/@mlc-ai/web-llm) 최신 배포판의 모델 설정 버그
// (WindowSizeConfigurationError: context_window_size/sliding_window_size 충돌)로
// Gemma 등 다수 모델이 아예 로드되지 않는 문제가 있어 안정 버전으로 고정한다.
import { CreateMLCEngine } from 'https://esm.run/@mlc-ai/web-llm@0.2.77';

const CUSTOM_EXERCISES_KEY = 'learningapp.customExercises';
const MAX_CHUNKS_PER_FILE = 12;

const el = {
  titleInput: document.getElementById('titleInput'),
  codeFiles: document.getElementById('codeFiles'),
  codeText: document.getElementById('codeText'),
  aiToggle: document.getElementById('aiToggle'),
  aiOptions: document.getElementById('aiOptions'),
  modelSelect: document.getElementById('modelSelect'),
  webgpuWarning: document.getElementById('webgpuWarning'),
  startBtn: document.getElementById('startBtn'),
  statusArea: document.getElementById('statusArea'),
  savedList: document.getElementById('savedList'),
};

let engine = null;
let engineModelId = null;

function init() {
  if (!('gpu' in navigator)) {
    el.aiToggle.disabled = true;
    el.webgpuWarning.hidden = false;
  }

  el.aiToggle.addEventListener('change', () => {
    el.aiOptions.hidden = !el.aiToggle.checked;
  });
  el.startBtn.addEventListener('click', handleStart);
  renderSavedList();
}

async function handleStart() {
  const files = Array.from(el.codeFiles.files || []);
  const pasted = el.codeText.value.trim();

  if (files.length === 0 && !pasted) {
    return setStatus('코드 파일을 올리거나 직접 붙여넣어주세요.', 'error');
  }

  const useAi = el.aiToggle.checked && !el.aiToggle.disabled;

  setStatus('코드를 읽는 중...', 'loading');
  const sources = [];
  for (const file of files) {
    const content = await file.text();
    if (content.trim()) sources.push({ name: file.name, content });
  }
  if (pasted) sources.push({ name: '붙여넣은 코드', content: pasted });

  if (sources.length === 0) {
    return setStatus('비어 있지 않은 코드가 없습니다.', 'error');
  }

  el.startBtn.disabled = true;
  let blocks;
  try {
    blocks = useAi ? await buildBlocksWithAi(sources) : buildBlocksPlain(sources);
  } catch (err) {
    console.error(err);
    el.startBtn.disabled = false;
    return setStatus(
      `AI 처리에 실패했습니다: ${err.message}\n` +
        'AI 체크박스를 끄고 다시 시도하면 AI 없이(코드 전체를 하나의 빈칸으로) 바로 진행할 수 있습니다.',
      'error'
    );
  }
  el.startBtn.disabled = false;

  const title = el.titleInput.value.trim() || sources[0].name;
  const id = slugify(title) + '-' + Date.now().toString(36);
  const data = { title, blocks };

  const list = loadCustomExercises();
  list.push({ id, title, data });
  window.localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(list));

  window.location.href = `index.html?ex=custom:${encodeURIComponent(id)}`;
}

function buildBlocksPlain(sources) {
  return sources.map((source) => makeWholeFileBlock(source.name, source.content));
}

function makeWholeFileBlock(name, content) {
  const normalized = content.replace(/\r\n/g, '\n');
  return {
    id: slugify(name),
    lectureRef: name,
    explanation: `${name} 전체를 처음부터 끝까지 따라 입력해보세요. 막히면 "힌트 보기"로 원본 코드를 옅은 회색으로 띄워놓고 그 위에 그대로 따라 칠 수 있습니다.`,
    template: normalized.split('\n').map(() => '').join('\n'),
    solution: normalized,
  };
}

async function buildBlocksWithAi(sources) {
  const modelId = el.modelSelect.value;
  await ensureEngine(modelId);

  const blocks = [];
  for (const source of sources) {
    setStatus(`"${source.name}" 코드를 분석해서 설명을 만드는 중...`, 'loading');
    const normalized = source.content.replace(/\r\n/g, '\n');
    const chunks = splitIntoChunks(normalized, MAX_CHUNKS_PER_FILE);
    const explanations = await generateExplanations(source.name, chunks);

    chunks.forEach((chunk, i) => {
      const generated = explanations[i];
      blocks.push({
        id: `${slugify(source.name)}-${i + 1}`,
        lectureRef: generated?.title ? `${source.name} · ${generated.title}` : `${source.name} · ${i + 1}`,
        explanation:
          generated?.explanation ||
          `${source.name}의 ${i + 1}번째 부분입니다. 아래 코드를 따라 입력해보세요.`,
        template: chunk.split('\n').map(() => '').join('\n'),
        solution: chunk,
      });
    });
  }
  return blocks;
}

async function ensureEngine(modelId) {
  if (engine && engineModelId === modelId) return engine;
  setStatus('AI 모델을 준비하는 중... (처음이면 다운로드 때문에 시간이 걸립니다)', 'loading');
  engine = await CreateMLCEngine(modelId, {
    initProgressCallback: (report) => {
      setStatus(`AI 모델 준비 중: ${report.text || Math.round((report.progress || 0) * 100) + '%'}`, 'loading');
    },
  });
  engineModelId = modelId;
  return engine;
}

function splitIntoChunks(content, maxChunks) {
  const rawChunks = content.split(/\n{2,}/).map((c) => c.replace(/^\n+|\n+$/g, ''));
  const meaningful = rawChunks.filter((c) => {
    const lines = c.split('\n').filter((l) => l.trim());
    if (lines.length === 0) return false;
    if (lines.length === 1 && /^[}\])\];,]*$/.test(lines[0].trim())) return false;
    return true;
  });
  if (meaningful.length === 0) return [content];
  if (meaningful.length <= maxChunks) return meaningful;
  const head = meaningful.slice(0, maxChunks - 1);
  const tail = meaningful.slice(maxChunks - 1).join('\n\n');
  head.push(tail);
  return head;
}

async function generateExplanations(fileName, chunks) {
  const system = `너는 프로그래밍 학습 자료를 만드는 도우미다. 사용자가 준 코드 조각들을 순서대로 보고,
각 조각이 무엇을 하는지와 그 안에 담긴 핵심 개념/원리가 무엇인지 한국어로 설명한다.
반드시 JSON 배열만 출력해라. 다른 설명, 마크다운 코드 펜스, 그 어떤 부가 텍스트도 출력하지 마라.
배열의 길이는 입력된 코드 조각 개수와 정확히 같아야 하고 순서도 같아야 한다.
각 원소는 {"title": "10자 내외 짧은 제목", "explanation": "2~4문장, 한국어"} 형태다.`;

  const user = `파일명: ${fileName}\n\n` + chunks.map((c, i) => `[${i + 1}]\n${c}`).join('\n\n');

  const reply = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.3,
    max_tokens: 2048,
  });

  const text = reply.choices?.[0]?.message?.content || '';
  const parsed = parseExplanationArray(text);
  if (!parsed || parsed.length !== chunks.length) {
    throw new Error('AI 응답 형식이 예상과 달라 이 파일은 기본 설명으로 대체합니다.');
  }
  return parsed;
}

function parseExplanationArray(text) {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    const data = JSON.parse(cleaned);
    if (Array.isArray(data)) return data;
  } catch {
    // fall through to bracket extraction
  }
  const match = cleaned.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      const data = JSON.parse(match[0]);
      if (Array.isArray(data)) return data;
    } catch {
      return null;
    }
  }
  return null;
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
