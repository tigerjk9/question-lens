// node --test incubator/question-lens/test/  (브라우저 없이 규칙만 확인)
import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, splitQuestions, cleanLine } from '../js/classify.js';
import { topTerms, countQuestionWords, fontSizes } from '../js/words.js';
import { SAMPLES } from '../js/samples.js';

const lv = (q) => classify(q).level;

test('사실 확인: 누가·언제·어디·무엇·몇', () => {
  assert.equal(lv('왕비의 소원은 무엇인가요?'), 'fact');
  assert.equal(lv('어디에서 출토되었을까?'), 'fact');
  assert.equal(lv('거북선은 언제 만들었나요?'), 'fact');
  assert.equal(lv('배에는 몇 명이 탈 수 있을까?'), 'fact');
});

test('예/아니오 질문은 닫힌 질문', () => {
  const r = classify('신분이 높은 사람만 배를 타고 이동했을까?');
  assert.equal(r.level, 'fact');
  assert.equal(r.cue, '예/아니오');
});

test('이유와 방법: 왜·어떻게·까닭', () => {
  assert.equal(lv('왜 공룡은 사라졌을까?'), 'why');
  assert.equal(lv('같은 실수를 반복하며 문을 열어 준 까닭은 무엇일까요?'), 'why');
  assert.equal(lv('배를 어떻게 만들었을까?'), 'why');
  assert.equal(lv('왜 그런지 알려 줘'), 'why');
});

test('상상과 판단: 만약·~라면·어느 쪽이 더·~해야 할까', () => {
  assert.equal(lv('내가 만약 왕비라면 어떤 소원을 말하고 싶나요?'), 'judge');
  assert.equal(lv('무덤에서 출토되었다면, 저승으로 가는 배일까?'), 'judge');
  assert.equal(lv('종이책과 전자책 중 어느 쪽이 더 좋을까?'), 'judge');
  assert.equal(lv('급식을 남기면 벌을 받아야 할까?'), 'judge');
  assert.equal(lv('어떻게 생각해?'), 'judge');
});

test('음식 라면은 가정이 아니다', () => {
  assert.equal(lv('라면은 왜 꼬불꼬불할까?'), 'why');
  assert.equal(lv('라면을 처음 만든 사람은 누구일까?'), 'fact');
});

test('물음꼴이 아니면 힌트를 준다', () => {
  const r = classify('공룡');
  assert.equal(r.level, 'fact');
  assert.match(r.note, /까/);
});

test('붙여 넣기 정리: 번호·글머리표·빈 줄·중복', () => {
  assert.equal(cleanLine('  1. 왜   하늘은 파랄까? '), '왜 하늘은 파랄까?');
  assert.equal(cleanLine('- “누가 탔을까?”'), '누가 탔을까?');
  const qs = splitQuestions('누가 탔을까?\n\n누가 탔을까\n• 누가  탔을까?\n왜 탔을까?', ['왜 탔을까 ?']);
  assert.deepEqual(qs, ['누가 탔을까?']);
});

test('자주 나온 낱말: 조사를 떼고 서술어·물음말은 뺀다', () => {
  const terms = topTerms([
    '고양이는 왜 상자를 좋아할까?',
    '고양이가 상자에 들어가면 어떤 기분일까?',
    '저 배는 누가 탔을까?',
    '배는 어디로 이동하는 것일까?',
  ]);
  const map = Object.fromEntries(terms.map((t) => [t.term, t.n]));
  assert.equal(map['고양이'], 2);
  assert.equal(map['상자'], 2);
  assert.equal(map['배'], 2);
  for (const bad of ['왜', '누가', '탔을까', '이동하는', '이동하', '것일까']) assert.equal(map[bad], undefined, bad);
});

test('물음말 막대와 글자 크기', () => {
  const rows = countQuestionWords(['왜 그럴까?', '누가 했을까?', '정말일까?']);
  const m = Object.fromEntries(rows.map((r) => [r.word, r.n]));
  assert.equal(m['왜'], 1);
  assert.equal(m['누가'], 1);
  assert.equal(m['물음말 없음'], 1);
  const sized = fontSizes([{ term: 'a', n: 9 }, { term: 'b', n: 1 }]);
  assert.ok(sized[0].size > sized[1].size);
});

test('예시 질문 묶음은 세 칸에 고루 나뉜다', () => {
  for (const s of SAMPLES) {
    const levels = new Set(s.questions.map(lv));
    assert.equal(levels.size, 3, s.title);
  }
});

test('받침 규칙: 신분이→신분, 바다가→바다, 고양이·휴가는 그대로', () => {
  const m = Object.fromEntries(topTerms(['신분이 높았을까?', '바다가 넓을까?', '고양이 좋아?', '휴가 언제야?']).map((t) => [t.term, t.n]));
  assert.equal(m['신분'], 1);
  assert.equal(m['바다'], 1);
  assert.equal(m['고양이'], 1);
  assert.equal(m['휴가'], 1);
});

test('만약 없는 가정·허락 질문도 상상과 판단', () => {
  assert.equal(lv('지구가 멈추면 어떻게 될까?'), 'judge');
  assert.equal(lv('스마트폰을 학교에 가져와도 될까?'), 'judge');
  assert.equal(lv('어떻게 하면 잘 할 수 있을까?'), 'why');
});
