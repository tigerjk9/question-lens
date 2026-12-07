import { LEVELS, levelById, classify, cueText, splitQuestions, cleanLine, dupKey } from './classify.js';
import { countQuestionWords, topTerms, fontSizes } from './words.js';
import { SAMPLES } from './samples.js';
import { downloadCsv, drawBoardPng, drawPairsPng } from './export.js';

const KEY = 'question-lens:v1';
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
};
const uid = () => Math.random().toString(36).slice(2, 9);

// ---------- 상태 ----------
let state = load() || { step: 1, focus: '', questions: [], selected: null, big: false };

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY));
    if (s && Array.isArray(s.questions)) return s;
  } catch { /* 저장 공간이 없거나 깨졌으면 새로 시작 */ }
  return null;
}
function save() {
  try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 개인 정보 보호 모드 등: 화면은 계속 동작 */ }
}

function makeQuestion(text) {
  const r = classify(text);
  return { id: uid(), text, level: r.level, auto: r.level, cue: r.cue, note: r.note || '', star: false, rewrites: [] };
}

function addQuestions(lines) {
  const before = state.questions.length;
  const fresh = splitQuestions(lines.join('\n'), state.questions.map((q) => q.text));
  for (const t of fresh) state.questions.push(makeQuestion(t));
  save();
  return { added: state.questions.length - before, skipped: lines.filter((l) => cleanLine(l)).length - fresh.length };
}

// ---------- 공통 ----------
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
function setMsg(id, msg) { $(id).textContent = msg; }
const levelStyle = (id) => `--c: var(--${id}); --bg: var(--${id}-bg);`;

function goStep(n, { focus = true } = {}) {
  if (n > 1 && !state.questions.length) n = 1;
  state.step = n;
  save();
  render();
  if (focus) {
    const h = $(`#h-step${n}`);
    h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

// ---------- 그리기 ----------
function render() {
  document.documentElement.classList.toggle('big', !!state.big);
  $('#bigText').setAttribute('aria-pressed', String(!!state.big));
  for (const n of [1, 2, 3]) $(`#step${n}`).hidden = state.step !== n;
  document.querySelectorAll('.steps button').forEach((b) => {
    const n = Number(b.dataset.step);
    if (n === state.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.disabled = n > 1 && !state.questions.length;
  });
  if (state.step === 1) renderCollect();
  if (state.step === 2) renderSpread();
  if (state.step === 3) renderDeepen();
}

function renderCollect() {
  if (document.activeElement !== $('#focus')) $('#focus').value = state.focus;
  const list = $('#collected');
  list.replaceChildren(...state.questions.map((q) => el('li', {},
    el('div', { class: 'q' },
      el('span', {}, q.text),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': `"${q.text}" 지우기`, title: '지우기', onclick: () => removeQuestion(q.id) }, '×'),
    ),
  )));
  $('#count').textContent = `${state.questions.length}개`;
  $('#emptyCollected').hidden = state.questions.length > 0;
  $('#toSpread').disabled = state.questions.length === 0;
}

function removeQuestion(id) {
  const q = state.questions.find((x) => x.id === id);
  state.questions = state.questions.filter((x) => x.id !== id);
  if (state.selected === id) state.selected = null;
  save();
  render();
  setMsg('#collectMsg', q ? `"${q.text}" 질문을 지웠어요.` : '');
}

function renderSpread() {
  const qs = state.questions;
  $('#focusShow').hidden = !state.focus;
  $('#focusShow').textContent = state.focus;

  const total = qs.length || 1;
  $('#ratio').replaceChildren(...LEVELS.map((l) => {
    const n = qs.filter((q) => q.level === l.id).length;
    return el('span', { style: `flex-grow:${n}; background: var(--${l.id});`, title: `${l.name} ${n}개` });
  }));
  $('#ratio').setAttribute('aria-label', LEVELS.map((l) => `${l.name} ${qs.filter((q) => q.level === l.id).length}개`).join(', '));

  const board = $('#board');
  board.replaceChildren(...LEVELS.map((l, li) => {
    const mine = qs.filter((q) => q.level === l.id);
    const ul = el('ul', { 'aria-label': `${l.name} 질문 ${mine.length}개` });
    if (!mine.length) ul.append(el('li', { class: 'drop-hint' }, '여기로 카드를 옮길 수 있어요'));
    for (const q of mine) ul.append(cardFor(q, li));
    const col = el('section', { class: 'col', style: levelStyle(l.id), 'data-level': l.id },
      el('header', { class: 'col-head' },
        el('div', { class: 'name' }, el('h3', {}, l.name), el('span', { class: 'cnt', 'aria-hidden': 'true' }, String(mine.length))),
        el('p', { class: 'kind' }, `${l.kind} · ${l.hint}`),
      ),
      ul,
    );
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('over'); });
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain');
      moveTo(id, l.id);
    });
    return col;
  }));

  // 물음말 막대
  const rows = countQuestionWords(qs.map((q) => q.text));
  const max = Math.max(1, ...rows.map((r) => r.n));
  $('#qwords').replaceChildren(...rows.flatMap((r) => [
    el('span', { class: 'w' }, r.word),
    el('span', { class: 'track', role: 'img', 'aria-label': `${r.word} ${r.n}개` }, el('span', { class: 'fill', style: `width:${(r.n / max) * 100}%` })),
    el('span', { class: 'n' }, String(r.n)),
  ]));

  // 낱말 구름
  const terms = fontSizes(topTerms(qs.map((q) => q.text)));
  const cloud = $('#cloud');
  cloud.replaceChildren(...(terms.length
    ? terms.map((t) => el('span', { style: `font-size:${t.size}rem`, title: `${t.n}번` }, t.term))
    : [el('p', { class: 'empty' }, '질문이 더 모이면 여기에 낱말이 보여요.')]));
  cloud.setAttribute('aria-label', terms.map((t) => `${t.term} ${t.n}번`).join(', '));
}

function cardFor(q, li) {
  const lv = levelById(q.level);
  const moved = q.level !== q.auto;
  const left = LEVELS[li - 1];
  const right = LEVELS[li + 1];
  const card = el('li', {
    class: `qcard${q.star ? ' starred' : ''}`, draggable: 'true', 'data-id': q.id, style: levelStyle(q.level),
  },
  el('p', { class: 'text' }, q.text),
  el('div', { class: 'meta' },
    el('span', { class: `chip${moved ? ' moved' : ''}`, title: q.note || '' }, moved ? '함께 옮김' : cueText(q)),
    el('span', { class: 'tools' },
      el('button', { type: 'button', class: 'icon-btn mv', disabled: !left, 'aria-label': left ? `"${q.text}" ${left.name}으로 옮기기` : `${lv.name}이 첫 칸이에요`, title: left ? `${left.name}으로` : '', onclick: () => left && moveTo(q.id, left.id, 0) }, '◀'),
      el('button', { type: 'button', class: 'icon-btn mv', disabled: !right, 'aria-label': right ? `"${q.text}" ${right.name}으로 옮기기` : `${lv.name}이 끝 칸이에요`, title: right ? `${right.name}으로` : '', onclick: () => right && moveTo(q.id, right.id, 1) }, '▶'),
      el('button', { type: 'button', class: 'icon-btn star', 'aria-pressed': String(q.star), 'aria-label': `"${q.text}" 더 탐구해 볼 질문으로 고르기`, title: '더 탐구해 볼 질문', onclick: () => toggleStar(q.id) }, q.star ? '★' : '☆'),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': `"${q.text}" 깊게 바꾸기`, title: '깊게 바꾸기', onclick: () => { state.selected = q.id; goStep(3); } }, '✎'),
    ),
  ));
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', q.id);
    e.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  return card;
}

// dir: 단추로 옮겼을 때 0(◀) 또는 1(▶). 끌어서 옮겼으면 null
function moveTo(id, level, dir = null) {
  const q = state.questions.find((x) => x.id === id);
  if (!q || q.level === level) return;
  q.level = level;
  save();
  renderSpread();
  const card = document.querySelector(`.qcard[data-id="${id}"]`);
  if (card) {
    card.classList.add('flash');
    if (dir !== null) {
      // 단추로 옮겼으면 같은 카드의 같은 방향 단추에 초점을 남겨 연달아 옮길 수 있게 한다(끝 칸이면 반대쪽)
      const arrows = card.querySelectorAll('.tools .mv');
      const btn = !arrows[dir].disabled ? arrows[dir] : arrows[1 - dir];
      btn.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest' });
    }
  }
  setMsg('#spreadMsg', `"${q.text}" → ${levelById(level).name} 칸으로 옮겼어요.`);
}

function toggleStar(id) {
  const q = state.questions.find((x) => x.id === id);
  if (!q) return;
  q.star = !q.star;
  save();
  renderSpread();
  document.querySelector(`.qcard[data-id="${id}"] .star`)?.focus({ preventScroll: true });
}

// ---------- 3. 깊게 바꾸기 ----------
const FRAMES = [
  { title: '왜 그럴까?', hint: '까닭을 묻는 열린 질문으로', make: () => '왜 ' },
  { title: '만약 ~라면?', hint: '상황을 바꿔 상상해 보기', make: () => '만약 ○○라면 ' },
  { title: '어느 쪽이 더 ~할까?', hint: '둘을 견주어 판단하기', make: () => '○○와(과) ○○ 중 어느 쪽이 더 ○○할까?' },
  { title: '어떻게 ~할 수 있을까?', hint: '방법과 과정을 묻기', make: () => '어떻게 ' },
  { title: '닫힌 질문으로 좁히기', hint: '예·아니오로 답하게 바꾸기 (거꾸로 연습)', make: () => '○○은(는) ○○일까?' },
];

function pickDefault() {
  const qs = state.questions;
  if (qs.some((q) => q.id === state.selected)) return;
  state.selected = (qs.find((q) => q.star) || qs.find((q) => q.level === 'fact') || qs[0] || {}).id ?? null;
}

function renderDeepen() {
  pickDefault();
  const sel = $('#pick');
  sel.replaceChildren(...LEVELS.map((l) => {
    const mine = state.questions.filter((q) => q.level === l.id);
    return el('optgroup', { label: `${l.name} (${mine.length})` },
      ...mine.map((q) => el('option', { value: q.id, selected: q.id === state.selected }, `${q.star ? '★ ' : ''}${q.text}`)));
  }));
  const q = state.questions.find((x) => x.id === state.selected);
  const orig = $('#original');
  if (q) {
    const lv = levelById(q.level);
    orig.setAttribute('style', levelStyle(q.level));
    orig.replaceChildren(
      el('span', { class: 'badge' }, `${lv.name} · ${lv.kind}`),
      el('p', { class: 'text' }, q.text),
      el('p', { class: 'note' }, q.level === 'fact'
        ? '답이 하나로 모이는 질문이에요. "왜", "만약", "어느 쪽이 더"를 붙여 생각을 넓혀 보세요.'
        : '이미 열린 질문이에요. 다른 틀로 바꾸거나, 닫힌 질문으로 좁혀 보는 연습도 해 보세요.'),
    );
  } else {
    orig.removeAttribute('style');
    orig.replaceChildren(el('p', { class: 'empty' }, '먼저 질문을 모아 주세요.'));
  }
  $('#frames').replaceChildren(...FRAMES.map((f) => el('button', {
    type: 'button', class: 'frame', disabled: !q,
    onclick: () => useFrame(f, q),
  }, el('strong', {}, f.title), el('span', {}, f.hint))));
  updatePreview();
  renderPairs();
}

function useFrame(f, q) {
  if (!q) return;
  const ta = $('#rewrite');
  ta.value = f.make(q);
  ta.focus();
  const i = ta.value.indexOf('○○');
  if (i >= 0) ta.setSelectionRange(i, i + 2); else ta.setSelectionRange(ta.value.length, ta.value.length);
  updatePreview();
}

function updatePreview() {
  const t = cleanLine($('#rewrite').value);
  if (!t) { $('#preview').textContent = ''; return; }
  const r = classify(t);
  const lv = levelById(r.level);
  $('#preview').textContent = t.includes('○○')
    ? '○○ 자리를 채워 주세요.'
    : `지금 이 질문은 → ${lv.name} (${lv.kind}) · ${cueText(r)}`;
}

function renderPairs() {
  const withRw = state.questions.filter((q) => q.rewrites.length);
  $('#emptyPairs').hidden = withRw.length > 0;
  $('#pngPairs').disabled = withRw.length === 0;
  $('#pairs').replaceChildren(...withRw.map((q) => {
    const lv = levelById(q.level);
    return el('li', { class: 'pair' },
      el('div', { class: 'from' }, el('span', { class: 'badge light', style: levelStyle(q.level) }, lv.name), el('p', { class: 'text' }, q.text)),
      el('div', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      el('div', { class: 'to' }, el('ul', {}, ...q.rewrites.map((r) => {
        const rl = levelById(r.level);
        return el('li', {},
          el('div', {}, el('span', { class: 'badge', style: levelStyle(r.level) }, rl.name), el('p', { class: 'text' }, r.text)),
          el('button', { type: 'button', class: 'icon-btn', 'aria-label': `"${r.text}" 지우기`, title: '지우기', onclick: () => removeRewrite(q.id, r.id) }, '×'),
        );
      }))),
    );
  }));
}

function removeRewrite(qid, rid) {
  const q = state.questions.find((x) => x.id === qid);
  if (!q) return;
  q.rewrites = q.rewrites.filter((r) => r.id !== rid);
  save();
  renderPairs();
  setMsg('#deepenMsg', '바꾼 질문 하나를 지웠어요.');
}

// ---------- 이벤트 ----------
function wire() {
  document.querySelectorAll('.steps button').forEach((b) => b.addEventListener('click', () => goStep(Number(b.dataset.step))));
  $('#bigText').addEventListener('click', () => { state.big = !state.big; save(); render(); });
  $('#reset').addEventListener('click', () => {
    if (state.questions.length && !confirm('모은 질문과 바꾼 질문을 모두 지우고 새로 시작할까요?')) return;
    state = { step: 1, focus: '', questions: [], selected: null, big: state.big };
    save();
    $('#paste').value = '';
    $('#rewrite').value = '';
    goStep(1);
    toast('새로 시작해요.');
  });

  $('#focus').addEventListener('input', (e) => { state.focus = e.target.value.trim(); save(); });

  $('#addPaste').addEventListener('click', () => {
    const lines = $('#paste').value.split(/\r?\n/);
    if (!lines.some((l) => cleanLine(l))) { setMsg('#collectMsg', '붙여 넣은 질문이 없어요. 한 줄에 하나씩 적어 주세요.'); $('#paste').focus(); return; }
    const { added, skipped } = addQuestions(lines);
    $('#paste').value = '';
    render();
    setMsg('#collectMsg', `${added}개를 넣었어요.${skipped ? ` 같은 질문 ${skipped}개는 하나로 합쳤어요.` : ''}`);
  });

  $('#samples').replaceChildren(...SAMPLES.map((s) => el('button', {
    type: 'button', class: 'btn sm',
    onclick: () => {
      const { added, skipped } = addQuestions(s.questions);
      if (!state.focus) state.focus = s.focus;
      save();
      render();
      setMsg('#collectMsg', added
        ? `예시 "${s.title}" 질문 ${added}개를 넣었어요.${skipped ? ` 이미 있던 ${skipped}개는 뺐어요.` : ''}`
        : `예시 "${s.title}" 질문은 이미 다 들어 있어요.`);
    },
  }, s.title)));

  $('#oneForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = cleanLine($('#one').value);
    if (!v) { setMsg('#collectMsg', '질문을 먼저 써 주세요.'); return; }
    const { added } = addQuestions([v]);
    $('#one').value = '';
    render();
    setMsg('#collectMsg', added ? `"${v}" 질문을 더했어요.` : '이미 있는 질문이에요.');
    $('#one').focus();
  });

  $('#toSpread').addEventListener('click', () => goStep(2));
  $('#toDeepen').addEventListener('click', () => goStep(3));

  $('#pick').addEventListener('change', (e) => { state.selected = e.target.value; save(); renderDeepen(); });
  $('#rewrite').addEventListener('input', updatePreview);
  $('#rewrite').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#rewriteForm').requestSubmit(); }
  });
  $('#rewriteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = state.questions.find((x) => x.id === state.selected);
    const t = cleanLine($('#rewrite').value);
    if (!q) { setMsg('#deepenMsg', '바꿀 질문을 먼저 골라 주세요.'); return; }
    if (!t) { setMsg('#deepenMsg', '고친 질문을 써 주세요.'); $('#rewrite').focus(); return; }
    if (t.includes('○○')) { setMsg('#deepenMsg', '○○ 자리를 채워 주세요.'); $('#rewrite').focus(); return; }
    if (dupKey(t) === dupKey(q.text) || q.rewrites.some((r) => dupKey(r.text) === dupKey(t))) {
      setMsg('#deepenMsg', '처음 질문이나 이미 둔 질문과 같아요. 조금 바꿔 보세요.');
      return;
    }
    const r = classify(t);
    q.rewrites.push({ id: uid(), text: t, level: r.level });
    save();
    $('#rewrite').value = '';
    updatePreview();
    renderPairs();
    const from = levelById(q.level).name;
    const to = levelById(r.level).name;
    setMsg('#deepenMsg', from === to ? `나란히 두었어요 (${to}).` : `나란히 두었어요: ${from} → ${to}`);
    $('#rewrite').focus();
  });

  document.querySelectorAll('.csv').forEach((b) => b.addEventListener('click', () => {
    downloadCsv(state);
    toast('표(CSV)를 저장했어요. 엑셀에서 열 수 있어요.');
  }));
  $('#pngBoard').addEventListener('click', () => savePng(drawBoardPng, '펼친결과', '#spreadMsg'));
  $('#pngPairs').addEventListener('click', () => savePng(drawPairsPng, '전후', '#deepenMsg'));
}

async function savePng(draw, label, msgId) {
  try {
    setMsg(msgId, '그림을 만드는 중이에요…');
    await draw(state, label);
    setMsg(msgId, '');
    toast('그림(PNG)을 저장했어요.');
  } catch (err) {
    console.error(err);
    setMsg(msgId, '그림을 만들지 못했어요. 다른 브라우저(크롬·엣지·사파리 최신판)에서 다시 해 보세요.');
  }
}

wire();
render();
