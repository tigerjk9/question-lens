// 질문 한 줄을 세 칸 중 하나로 나눈다. 의문사·어미 규칙이라 틀릴 수 있고,
// 그래서 화면에서 카드를 옮겨 사람이 바로잡는 것이 핵심 기능이다.
//
// 칸 이름은 질문형성기법(QFT) 연수 자료의 '닫힌 질문(수렴적) / 열린 질문(확산적)'에 맞췄다.
//   fact  사실 확인 — 닫힌 질문. 답이 하나로 모인다.
//   why   이유와 방법 — 열린 질문. 까닭과 과정을 묻는다.
//   what-if 상상과 판단 — 열린 질문. 가정하고, 견주고, 따진다.

export const LEVELS = [
  { id: 'fact', name: '사실 확인', kind: '닫힌 질문', hint: '답이 하나로 모여요 (수렴적)' },
  { id: 'why', name: '이유와 방법', kind: '열린 질문', hint: '까닭과 과정을 물어요 (확산적)' },
  { id: 'judge', name: '상상과 판단', kind: '열린 질문', hint: '가정하고 견주고 따져요 (확산적)' },
];

export const levelById = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];

// [정규식, 화면에 보일 단서] — 위에서부터 먼저 걸리는 것을 쓴다.
const JUDGE = [
  [/(만약|만일)/, '만약'],
  [/\S(으)?면\s*(어떻게|무슨\s*일|뭐가|무엇이)\s*(될|되|하|할|일|생길|달라|바뀔)/, '~면 어떻게 될까'],
  [/\S도\s*(될까|되나|되는가|돼\?|괜찮을까|괜찮나)/, '~해도 될까'],
  [/\S(이)?라면(?=[\s,?!.]|$)/, '~라면'],
  [/\S(었|았|였|했)?다면(?=[\s,?!.]|$)/, '~다면'],
  [/(었|았|였)더라면/, '~더라면'],
  [/어느\s*(쪽|것|게|편)/, '어느 쪽'],
  [/(누가|무엇이|뭐가|어떤\s*것이|어떤\s*게)\s*더/, '누가(무엇이) 더'],
  [/더\s*(좋|낫|나을|중요|옳|훌륭|필요|알맞|어울|행복|편리)/, '더 ~할까'],
  [/야\s*(할까|하나|할지|하는가|하는지|될까|되나|됐을까|했을까|했나|해\?|하지\s*않을까)/, '~해야 할까'],
  [/(좋을까|옳을까|맞을까|괜찮을까|나을까|바람직)/, '~이 옳을까'],
  [/(어떻게|어떤\s*생각|뭐라고)\s*생각/, '어떻게 생각해'],
  [/(찬성|반대|의견|나라면|내가\s*\S+(이)?라면)/, '의견 묻기'],
];

const WHY = [
  [/(^|\s|["'(])왜/, '왜'],
  [/어째서/, '어째서'],
  [/(까닭|이유|원인)/, '까닭·이유'],
  [/어떻게/, '어떻게'],
  [/(어떤|무슨)\s*방법/, '어떤 방법'],
  [/(과정|방법은|방법이)/, '과정·방법'],
  [/(차이|다른\s*점|비슷한\s*점|공통점)/, '견주어 설명'],
  [/(관계|영향|의미|뜻)/, '관계·의미'],
  [/(설명해|알려\s*줘|알려\s*주)/, '설명 부탁'],
];

const FACT = [
  [/(누가|누구)/, '누가'],
  [/언제/, '언제'],
  [/어디/, '어디'],
  [/(무엇|뭐|뭘|무슨)/, '무엇'],
  [/(몇|얼마)/, '몇·얼마'],
  [/(어느|어떤)/, '어느'],
  [/이름/, '이름'],
];

// 물음꼴 어미: ~까? ~요? ~니? ~나? ~가? ~지? 또는 물음표
const QUESTION_END = /(\?|？|까|요|니|나|가|지|냐)\s*[.!]*$/;

/** 붙여 넣은 한 줄을 다듬는다: 번호·글머리표·따옴표 떼기, 빈칸 정리 */
export function cleanLine(line) {
  return String(line ?? '')
    .replace(/[​﻿]/g, '')
    .replace(/^\s*(\d+\s*[.)]\s+|[-*•·▪◦]\s*|Q\d*\s*[.:)]\s*)/i, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 여러 줄 글 → 질문 목록. 빈 줄·완전히 같은 질문(띄어쓰기·물음표 차이 무시)은 하나로 */
export function splitQuestions(text, existing = []) {
  const seen = new Set(existing.map(dupKey));
  const out = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const q = cleanLine(raw);
    if (!q) continue;
    const key = dupKey(q);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

export function dupKey(q) {
  return cleanLine(q).replace(/[\s?？!.~]/g, '');
}

/** 질문 하나 → { level, cue, note } */
export function classify(question) {
  const q = cleanLine(question);
  for (const [re, cue] of JUDGE) if (re.test(q)) return { level: 'judge', cue };
  for (const [re, cue] of WHY) if (re.test(q)) return { level: 'why', cue };
  for (const [re, cue] of FACT) if (re.test(q)) return { level: 'fact', cue };
  if (QUESTION_END.test(q)) return { level: 'fact', cue: '예/아니오', note: '물음말이 없어 예·아니오로 답하는 닫힌 질문으로 봤어요' };
  return { level: 'fact', cue: '물음꼴 아님', note: '끝을 "~까?"로 바꾸면 질문이 돼요' };
}

/** 단서 설명 한 줄 */
export function cueText(r) {
  // 물음꼴이 아닐 때만 힌트 문장을 그대로 보이고, 나머지는 짧은 단서만(긴 설명은 title로)
  if (r.cue === '물음꼴 아님') return r.note;
  return `단서: ${r.cue}`;
}
