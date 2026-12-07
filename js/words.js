// 질문들에서 자주 나온 낱말과 물음말 수를 센다.
// 글눈(voyant-tools)은 형태소 분석기(Kiwi, 약 35MB)를 쓰지만, 교실 와이파이에서 가볍게 돌도록
// 여기서는 조사 떼기 규칙만 쓴다. 그래서 '고양이가'·'고양이는'은 '고양이'로 모이지만 완벽하지는 않다.

// 길이가 긴 조사부터 뗀다
const PARTICLES = [
  '에서는', '에게서', '으로는', '이라는', '에서도', '까지는', '부터는', '한테서',
  '에서', '에게', '한테', '으로', '이랑', '까지', '부터', '처럼', '보다', '라는', '이나', '이란', '에는', '와는', '과는', '하고',
  '은', '는', '을', '를', '에', '의', '와', '과', '도', '만', '로', '랑',
];
// '이'·'가'·'나'는 명사 끝 글자(고양이, 휴가)와 겹친다. 받침 규칙(받침 뒤 '이', 받침 없는 말 뒤 '가')을 따르되,
// 'ㅇ받침+이'(고양이·원숭이·호랑이)와 한 글자로 줄어드는 경우는 뗀 꼴이 다른 질문에도 나올 때만 뗀다.
const hasBatchim = (ch) => {
  const c = ch.charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0;
};
const batchimIsNg = (ch) => (ch.charCodeAt(0) - 0xac00) % 28 === 21;
function stripWeak(t, known) {
  if (t.length < 2) return t;
  const last = t[t.length - 1];
  const stem = t.slice(0, -1);
  const prev = stem[stem.length - 1];
  if (known.has(stem)) return ['이', '가', '나'].includes(last) ? stem : t;
  if (stem.length < 2) return t;
  if (last === '이' && hasBatchim(prev) && !batchimIsNg(prev)) return stem;
  if (last === '가' && !hasBatchim(prev)) return stem;
  return t;
}

// 물음말·흔한 말·서술어 조각은 낱말 구름에서 뺀다
const STOP = new Set([
  '왜', '어떻게', '무엇', '무엇을', '무엇이', '뭐', '뭘', '누가', '누구', '언제', '어디', '어디서', '어디에', '몇', '얼마',
  '어느', '어떤', '무슨', '만약', '만일', '것', '수', '더', '그', '저', '이', '그것', '이것', '저것', '우리', '나', '내가', '너',
  '정말', '진짜', '때', '때문', '등', '및', '또', '그리고', '그런데', '하지만', '가장', '제일', '많이', '좀', '잘', '안', '못',
  '쪽', '쪽이', '개', '개나', '중', '있을까', '없을까', '할까', '일까', '했을까', '됐을까', '되었을까', '생각', '사람들', '사람', '이유', '까닭', '방법',
]);
// 서술어 덩어리(탔을까, 만들었나요, 이동하는 …)는 낱말로 세지 않는다.
// 질문 끝 낱말은 거의 늘 서술어라 넓게, 가운데 낱말은 명사(바다·도서)를 지키려고 좁게 거른다.
const PREDICATE_END = /(까|요|니|냐|죠|다|지|나|가|는지|던|었|았|였|면|서|고|게|며|한|할|된|될)$/;
const PREDICATE_MID = /(을까|ㄹ까|까요|나요|니까|는지|을지|었|았|였|했|하는|하던|했던|되는|있는|없는|싶은|같은|만든|한다|된다|하고|해서|하면|하게|하여|인가|일까|다면|라면|으면|기면|위해|아야|어야|여야|해야)$/;

const QWORDS = [
  ['누가', /(누가|누구)/],
  ['언제', /언제/],
  ['어디', /어디/],
  ['무엇', /(무엇|뭐|뭘|무슨)/],
  ['왜', /(^|[\s"'(])왜|어째서|까닭|이유/],
  ['어떻게', /어떻게/],
  ['만약', /만약|만일|라면(?=[\s,?!.]|$)|다면(?=[\s,?!.]|$)/],
  ['어느 쪽', /어느\s*(쪽|것|게|편)|더\s*(좋|낫|중요|옳)/],
];

/** 물음말별 질문 수 (한 질문에 둘 이상 있으면 둘 다 센다). 하나도 없으면 '물음말 없음' */
export function countQuestionWords(questions) {
  const counts = new Map(QWORDS.map(([k]) => [k, 0]));
  let none = 0;
  for (const q of questions) {
    let hit = false;
    for (const [k, re] of QWORDS) if (re.test(q)) { counts.set(k, counts.get(k) + 1); hit = true; }
    if (!hit) none++;
  }
  const rows = [...counts].map(([word, n]) => ({ word, n }));
  rows.push({ word: '물음말 없음', n: none });
  return rows;
}

function tokens(q) {
  return q.split(/[^0-9A-Za-z가-힣]+/).filter(Boolean);
}

function stripStrong(t) {
  for (const p of PARTICLES) {
    if (t.length > p.length && t.endsWith(p)) return t.slice(0, -p.length);
  }
  return t;
}

/** 자주 나온 낱말 [{ term, n }] — 많이 나온 순 */
export function topTerms(questions, limit = 24) {
  const raw = [];
  const last = [];
  for (const q of questions) {
    const ts = tokens(q);
    ts.forEach((t, i) => { raw.push(t); last.push(i === ts.length - 1); });
  }
  // 1차: 확실한 조사만 뗀 꼴을 모은다 (이·가 판정에 쓴다)
  const strong = raw.map(stripStrong);
  const known = new Set(strong);
  const counts = new Map();
  for (let i = 0; i < raw.length; i++) {
    let t = strong[i];
    if (t === raw[i]) t = stripWeak(t, known);
    if (STOP.has(t) || STOP.has(raw[i])) continue;
    if (raw[i].length > 1 && (last[i] ? PREDICATE_END : PREDICATE_MID).test(raw[i])) continue;
    if (/^\d+$/.test(t)) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  let rows = [...counts].map(([term, n]) => ({ term, n }));
  // 한 글자 낱말은 두 번 이상 나왔을 때만(조사를 잘못 뗀 '높' 같은 조각 거르기)
  rows = rows.filter((r) => r.term.length > 1 || r.n > 1);
  rows.sort((a, b) => b.n - a.n || a.term.localeCompare(b.term, 'ko'));
  // 두 번 이상 나온 낱말이 넉넉하면 한 번 나온 것은 뺀다
  const repeated = rows.filter((r) => r.n > 1);
  if (repeated.length >= 8) rows = repeated;
  return rows.slice(0, limit);
}

/** 빈도 → 글자 크기(rem). 글눈처럼 크기가 곧 빈도가 되게, 면적이 빈도에 비례하도록 제곱근으로 */
export function fontSizes(rows, min = 0.95, max = 2.4) {
  if (!rows.length) return [];
  const top = rows[0].n;
  const low = rows[rows.length - 1].n;
  return rows.map((r) => {
    const t = top === low ? 0.5 : (Math.sqrt(r.n) - Math.sqrt(low)) / (Math.sqrt(top) - Math.sqrt(low));
    return { ...r, size: +(min + t * (max - min)).toFixed(2) };
  });
}
