// 저장: 표(CSV)와 그림(PNG). 그림은 html2canvas 대신 캔버스에 직접 그린다
// (한글 기준선이 어긋나는 캡처 문제를 피하고, 외부 라이브러리 없이 동작하게).
import { LEVELS, levelById } from './classify.js';

const FONT = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";
const COLORS = { fact: ['#2563eb', '#eaf1ff'], why: ['#d97706', '#fff4df'], judge: ['#7c3aed', '#f3ecff'] };
const INK = '#1f2433';
const INK2 = '#4b5163';
const PAPER = '#fbf8f1';
const LINE = '#ddd6c6';

const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return { stamp: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`, label: `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.` };
};

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ---------- CSV ----------
const cell = (v) => {
  let s = String(v ?? '');
  // 엑셀이 =, +, -, @ 로 시작하는 칸을 수식으로 실행하지 않게 막는다
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function csvText(state) {
  const head = ['번호', '질문', '칸', '닫힌/열린', '처음 나눈 칸', '단서', '함께 옮김', '더 탐구', '바꾼 질문', '바꾼 질문의 칸'];
  const rows = [head];
  state.questions.forEach((q, i) => {
    const lv = levelById(q.level);
    const base = [i + 1, q.text, lv.name, lv.kind, levelById(q.auto).name, q.note || q.cue, q.level !== q.auto ? '예' : '', q.star ? '★' : ''];
    if (!q.rewrites.length) rows.push([...base, '', '']);
    for (const r of q.rewrites) rows.push([...base, r.text, levelById(r.level).name]);
  });
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function downloadCsv(state) {
  // 엑셀이 한글을 깨지 않게 BOM을 붙인다
  download(new Blob(['﻿' + csvText(state)], { type: 'text/csv;charset=utf-8' }), `질문렌즈-${today().stamp}.csv`);
}

// ---------- 그림 공통 ----------
function wrap(ctx, text, maxW) {
  // 어절(띄어쓰기) 단위로 줄을 나누고, 한 어절이 너무 길 때만 글자 단위로 자른다
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  const push = (w) => {
    if (ctx.measureText(w).width <= maxW) return w;
    let part = '';
    for (const ch of w) {
      if (ctx.measureText(part + ch).width > maxW && part) { lines.push(part); part = ch; } else part += ch;
    }
    return part;
  };
  for (const w of words) {
    const tryLine = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(tryLine).width <= maxW) cur = tryLine;
    else { if (cur) lines.push(cur); cur = push(w); }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function ready() {
  try { await document.fonts.load(`700 20px ${FONT}`); await document.fonts.ready; } catch { /* 웹폰트가 없으면 시스템 글꼴로 */ }
}

function header(ctx, W, title, sub) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, ctx.canvas.height);
  ctx.fillStyle = INK;
  ctx.font = `800 44px ${FONT}`;
  ctx.textBaseline = 'top';
  let y = 56;
  for (const line of wrap(ctx, title, W - 160)) { ctx.fillText(line, 80, y); y += 56; }
  ctx.font = `500 24px ${FONT}`;
  ctx.fillStyle = INK2;
  ctx.fillText(sub, 80, y + 6);
  return y + 56;
}

// header()가 차지할 높이를 미리 잰다(제목 줄 수가 초점 길이에 따라 달라짐)
function headerHeight(title, W) {
  const m = document.createElement('canvas').getContext('2d');
  m.font = `800 44px ${FONT}`;
  return 56 + wrap(m, title, W - 160).length * 56 + 56;
}

function footer(ctx, W, H) {
  ctx.font = `500 20px ${FONT}`;
  ctx.fillStyle = INK2;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('질문 렌즈 · 질문형성기법(QFT)으로 닫힌 질문과 열린 질문 살펴보기', 80, H - 40);
  ctx.textAlign = 'right';
  ctx.fillText(today().label, W - 80, H - 40);
  ctx.textAlign = 'left';
}

function toPng(canvas, name) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => {
    if (!b) { reject(new Error('toBlob 실패')); return; }
    download(b, name);
    resolve();
  }, 'image/png'));
}

// ---------- 펼친 결과 한 장 ----------
export async function drawBoardPng(state) {
  await ready();
  const W = 1920;
  const pad = 80;
  const gap = 32;
  const colW = (W - pad * 2 - gap * 2) / 3;
  const textW = colW - 56;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `600 26px ${FONT}`;
  const cols = LEVELS.map((l) => {
    const items = state.questions.filter((q) => q.level === l.id).map((q) => ({ q, lines: wrap(measure, (q.star ? '★ ' : '') + q.text, textW) }));
    const h = items.reduce((s, it) => s + it.lines.length * 36 + 30, 0);
    return { l, items, h };
  });
  const bodyH = Math.max(240, ...cols.map((c) => c.h)) + 150;
  const title = state.focus || '우리 반 질문 펼쳐 보기';
  const H = headerHeight(title, W) + bodyH + 110;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const total = state.questions.length;
  let y = header(ctx, W, title, `질문 ${total}개 · ${LEVELS.map((l) => `${l.name} ${cols.find((c) => c.l === l).items.length}`).join(' · ')}`);

  cols.forEach((c, i) => {
    const [col, bg] = COLORS[c.l.id];
    const x = pad + i * (colW + gap);
    roundRect(ctx, x, y, colW, bodyH, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    roundRect(ctx, x, y, colW, 110, 20);
    ctx.clip();
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, colW, 110);
    ctx.fillStyle = col;
    ctx.fillRect(x, y, colW, 12);
    ctx.restore();
    ctx.textBaseline = 'top';
    ctx.fillStyle = INK;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(c.l.name, x + 28, y + 30);
    ctx.textAlign = 'right';
    ctx.fillText(String(c.items.length), x + colW - 28, y + 30);
    ctx.textAlign = 'left';
    ctx.font = `500 20px ${FONT}`;
    ctx.fillStyle = INK2;
    ctx.fillText(`${c.l.kind} · ${c.l.hint}`, x + 28, y + 74);
    let iy = y + 136;
    ctx.font = `600 26px ${FONT}`;
    for (const it of c.items) {
      ctx.fillStyle = col;
      ctx.fillRect(x + 22, iy + 2, 6, it.lines.length * 36 - 6);
      ctx.fillStyle = INK;
      for (const line of it.lines) { ctx.fillText(line, x + 42, iy); iy += 36; }
      iy += 30;
    }
    if (!c.items.length) {
      ctx.fillStyle = INK2;
      ctx.fillText('(없음)', x + 42, iy);
    }
  });
  footer(ctx, W, H);
  await toPng(cv, `질문렌즈-펼친결과-${today().stamp}.png`);
}

// ---------- 처음 질문 → 바꾼 질문 한 장 ----------
export async function drawPairsPng(state) {
  await ready();
  const pairs = state.questions.filter((q) => q.rewrites.length);
  if (!pairs.length) throw new Error('바꾼 질문 없음');
  const W = 1920;
  const pad = 80;
  const leftW = 700;
  const arrowW = 110;
  const rightW = W - pad * 2 - leftW - arrowW;
  const m = document.createElement('canvas').getContext('2d');
  const rowsMeasured = pairs.map((q) => {
    m.font = `700 30px ${FONT}`;
    const left = wrap(m, q.text, leftW - 70);
    m.font = `700 30px ${FONT}`;
    const right = q.rewrites.map((r) => ({ r, lines: wrap(m, r.text, rightW - 70) }));
    const lh = 52 + left.length * 42;
    const rh = right.reduce((s, x) => s + 52 + x.lines.length * 42 + 18, -18);
    return { q, left, right, h: Math.max(lh, rh) + 48 };
  });
  const bodyH = rowsMeasured.reduce((s, r) => s + r.h + 24, 0);
  const title = state.focus || '우리 반이 깊게 바꾼 질문';
  const H = headerHeight(title, W) + 50 + bodyH + 90;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const n = pairs.reduce((s, q) => s + q.rewrites.length, 0);
  const deeper = pairs.reduce((s, q) => s + q.rewrites.filter((r) => q.level === 'fact' && r.level !== 'fact').length, 0);
  let y = header(ctx, W, title, `처음 질문 ${pairs.length}개를 ${n}개로 바꿨어요${deeper ? ` · 닫힌 질문 → 열린 질문 ${deeper}개` : ''}`);

  ctx.font = `800 26px ${FONT}`;
  ctx.fillStyle = INK2;
  ctx.textBaseline = 'top';
  ctx.fillText('처음 질문', pad, y);
  ctx.fillText('함께 바꾼 질문', pad + leftW + arrowW, y);
  y += 50;

  const badge = (x, by, level) => {
    const [col] = COLORS[level];
    const name = levelById(level).name;
    ctx.font = `800 20px ${FONT}`;
    const w = ctx.measureText(name).width + 28;
    roundRect(ctx, x, by, w, 34, 17);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, x + 14, by + 7);
  };

  for (const row of rowsMeasured) {
    roundRect(ctx, pad, y, W - pad * 2, row.h, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.stroke();
    // 왼쪽
    const [col, bg] = COLORS[row.q.level];
    ctx.save();
    roundRect(ctx, pad, y, leftW, row.h, 20);
    ctx.clip();
    ctx.fillStyle = bg;
    ctx.fillRect(pad, y, leftW, row.h);
    ctx.fillStyle = col;
    ctx.fillRect(pad, y, 10, row.h);
    ctx.restore();
    badge(pad + 34, y + 24, row.q.level);
    ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = INK;
    let ly = y + 74;
    for (const line of row.left) { ctx.fillText(line, pad + 34, ly); ly += 42; }
    // 화살표
    ctx.fillStyle = '#c2410c';
    ctx.font = `800 54px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('→', pad + leftW + arrowW / 2, y + row.h / 2 - 32);
    ctx.textAlign = 'left';
    // 오른쪽
    let ry = y + 24;
    const rx = pad + leftW + arrowW;
    for (const it of row.right) {
      badge(rx, ry, it.r.level);
      ry += 50;
      ctx.font = `700 30px ${FONT}`;
      ctx.fillStyle = INK;
      for (const line of it.lines) { ctx.fillText(line, rx, ry); ry += 42; }
      ry += 18;
    }
    y += row.h + 24;
  }
  footer(ctx, W, H);
  await toPng(cv, `질문렌즈-전후-${today().stamp}.png`);
}
