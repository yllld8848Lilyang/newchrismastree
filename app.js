import { createScene, THEMES } from './scene.js';
import { LIMITS, encodeGift, decodeGift, normalize, photoUrl, shrinkPhoto, toBase64Url, fromBase64Url, daysSince } from './gift.js';
import { createMusic } from './music.js';

const $ = id => document.getElementById(id);
const DRAFT = 'tree-draft-v1', PREVIEW = 'tree-preview';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => innerWidth <= 760;
const wait = ms => new Promise(r => setTimeout(r, ms));

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3200);
}
const store = {
  get(area, k) { try { return area.getItem(k); } catch { return null; } },
  set(area, k, v) { try { area.setItem(k, v); } catch { /* private mode: the draft just isn't kept */ } },
  del(area, k) { try { area.removeItem(k); } catch { /* same */ } },
};

const music = createMusic();
$('sound').onclick = () => {
  const on = music.toggle();
  $('sound').textContent = on ? '音乐 开' : '音乐 关';
  $('sound').setAttribute('aria-pressed', on);
};

let onPick = () => {};
let world;
try {
  world = createScene($('world'), { onPick: p => onPick(p), reduced });
} catch (e) {
  console.error(e);
}

// --- paper dialog: resolves once it is closed
function showPaper(title, ...nodes) {
  const d = $('paper'), body = $('paperBody');
  const first = nodes.find(n => n && n.tagName === 'H2');
  if (first) { first.id = 'paperTitle'; d.removeAttribute('aria-label'); } else d.setAttribute('aria-label', title);
  body.replaceChildren(...nodes.filter(Boolean));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  return new Promise(r => d.addEventListener('close', r, { once: true }));
}
const closeButton = text => el('button', { className: 'main', textContent: text, onclick: () => $('paper').close() });
$('paper').addEventListener('click', e => { if (e.target === $('paper')) $('paper').close(); });

const loadImage = bytes => new Promise(res => {
  if (!bytes) return res(null);
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = photoUrl(bytes);
});

// ---------------------------------------------------------------- receiving
async function receive(gift, { preview = false, sample = false } = {}) {
  const images = await Promise.all(gift.memories.map(m => loadImage(m.photo)));
  const presents = [...(gift.letter ? [{ letter: gift.letter }] : []), ...gift.coupons.map(coupon => ({ coupon }))];
  world.setGift({ themeIndex: gift.theme, images, giftCount: presents.length });
  world.wander();
  world.setInsets({ top: 40, bottom: narrow() ? 310 : 250 });
  world.lookHome();

  document.title = gift.to ? `${gift.to}，有人给你留了一棵圣诞树` : '有人给你留了一棵圣诞树';
  $('who').textContent = '';
  $('back').hidden = !(preview || sample);
  $('back').textContent = sample ? '我也做一棵' : '返回编辑';
  $('back').onclick = leave;
  $('intro').hidden = $('maker').hidden = $('guide').hidden = true;
  $('coverTitle').textContent = gift.to || '你来啦';
  $('coverText').textContent = `${gift.from || '有人'}给你留了一棵树。\n灯还没亮，等你来点。`;
  $('cover').hidden = false;
  if (gift.partial) toast('链接没有复制完整，有照片没能送到');

  const lit = new Set(), opened = new Set();
  let stage = 'cover', busy = false;

  $('coverGo').onclick = () => {
    music.start();
    $('cover').hidden = true;
    $('guide').hidden = false;
    $('who').textContent = gift.to ? `给 ${gift.to}` : '';
    world.setInsets({ top: 50, bottom: 150 });
    world.lookHome();
    stage = 'memories';
    drawGuide();
  };

  function drawGuide() {
    const total = gift.memories.length;
    $('dots').replaceChildren();
    $('guideActions').replaceChildren();
    if (stage === 'memories') {
      if (lit.size === total) { stage = 'star'; world.lookAtStar(); return drawGuide(); }
      $('hint').textContent = lit.size ? `还有 ${total - lit.size} 段回忆没亮` : `树上挂着 ${total} 段回忆，点亮它们`;
      gift.memories.forEach((_, i) => $('dots').append(el('button', {
        className: lit.has(i) ? 'lit' : '', ariaLabel: `第 ${i + 1} 段回忆，${lit.has(i) ? '已点亮' : '未点亮'}`, onclick: () => openMemory(i),
      })));
    } else if (stage === 'star') {
      $('hint').textContent = '就差树顶的星星了';
      $('guideActions').append(el('button', { className: 'main', textContent: '点亮星星', onclick: lightStar }));
    } else if (stage === 'gifts') {
      $('hint').textContent = opened.size ? `还有 ${presents.length - opened.size} 份礼物` : '树下有东西，拆开看看';
      presents.forEach((_, i) => $('dots').append(el('button', {
        className: opened.has(i) ? 'lit' : '', ariaLabel: `第 ${i + 1} 份礼物，${opened.has(i) ? '已拆开' : '未拆开'}`, onclick: () => openPresent(i),
      })));
    } else if (stage === 'end') {
      const days = daysSince(gift.since);
      $('hint').textContent = days > 0 ? `从 ${gift.since.replace(/-/g, '.')} 到今天\n一共 ${days.toLocaleString('zh-CN')} 天` : `圣诞快乐${gift.to ? `，${gift.to}` : ''}`;
      const heart = el('button', { className: 'quiet', textContent: world.heart ? '变回圣诞树' : '变成一颗心', onclick: () => {
        world.setHeart(!world.heart);
        if (!world.heart) world.lookHome({ yaw: 0 });
        music.chime(3);
        heart.textContent = world.heart ? '变回圣诞树' : '变成一颗心';
      } });
      $('guideActions').append(
        el('button', { className: 'main', textContent: '留一张纪念卡', onclick: () => keepsake(gift) }),
        heart,
        el('button', { className: 'quiet', textContent: '我也做一棵', onclick: leave }),
      );
    }
  }

  async function openMemory(i) {
    if (busy) return;
    busy = true;
    const m = gift.memories[i], fresh = !lit.has(i);
    world.lookAtMemory(i);
    await wait(fresh ? 750 : 350);
    if (fresh) {
      lit.add(i);
      world.lightMemory(i, lit.size / gift.memories.length);
      music.chime(lit.size - 1);
      await wait(1150);
    }
    const done = lit.size === gift.memories.length;
    await showPaper('一段回忆',
      images[i] && el('img', { className: 'print', src: images[i].src, alt: '回忆里的照片' }),
      m.date && el('p', { className: 'when', textContent: m.date }),
      m.text && el('p', { className: 'words', textContent: m.text }),
      closeButton(done ? '收好了' : '继续点亮'));
    busy = false;
    if (stage === 'memories') { world.lookHome(); drawGuide(); }
  }

  async function lightStar() {
    if (busy || stage !== 'star') return;
    busy = true;
    world.lookAtStar();
    $('guideActions').replaceChildren();
    await wait(600);
    world.lightStar();
    music.fanfare();
    $('hint').textContent = '亮了';
    await wait(900);
    world.lookHome();
    await wait(2400);
    if (presents.length) { stage = 'gifts'; world.setInsets({ top: 30, bottom: 200 }); world.readyGifts(); world.lookAtGifts(); world.wander(true); } else stage = 'end';
    if (stage === 'end') world.setInsets({ top: 50, bottom: narrow() ? 240 : 190 });
    busy = false;
    drawGuide();
  }

  async function openPresent(i) {
    if (busy) return;
    busy = true;
    const p = presents[i];
    if (!opened.has(i)) {
      opened.add(i);
      world.openGift(i);
      music.chime(2 + opened.size);
      await wait(1300);
    }
    await (p.letter
      ? showPaper('一封信', el('h2', { textContent: gift.to ? `${gift.to}：` : '你好：' }), el('p', { className: 'words letter', textContent: p.letter }), gift.from && el('p', { className: 'sign', textContent: gift.from }), closeButton('收好这封信'))
      : showPaper('一张兑换券', el('h2', { textContent: '兑换券一张' }), el('p', { className: 'ticket', textContent: p.coupon }), el('p', { className: 'sign', textContent: `${gift.from || '送你的人'}，说话算话` }), closeButton('收下')));
    busy = false;
    if (stage === 'gifts' && opened.size === presents.length) { stage = 'end'; world.setInsets({ top: 50, bottom: narrow() ? 240 : 190 }); world.wander(false); world.lookHome({ yaw: 0 }); }
    drawGuide();
  }

  onPick = ({ kind, index }) => {
    if (stage === 'cover') return;
    if (kind === 'memory' && stage !== 'star') openMemory(index);
    else if (kind === 'star' && stage === 'star') lightStar();
    else if (kind === 'gift') {
      if (stage === 'gifts' || stage === 'end') openPresent(index);
      else toast('先把树点亮，礼物才能拆');
    }
  };
}

// --- keepsake card
function wrap(x, text, width, maxLines) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of para) {
      if (line && x.measureText(line + ch).width > width) { lines.push(line); line = ch; } else line += ch;
    }
    if (line) lines.push(line);
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…'; }
  return lines;
}
async function keepsake(gift) {
  const wasHeart = world.heart;
  const W = 1080, H = 1600, P = 48, picH = 1130;
  const shot = world.snapshot(W - P * 2, picH, { top: 40, bottom: 20 });
  const c = el('canvas', { width: W, height: H }), x = c.getContext('2d');
  const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif');
  x.fillStyle = '#f8f0df'; x.fillRect(0, 0, W, H);
  x.drawImage(shot, P, P);
  x.fillStyle = '#2b2118'; x.textBaseline = 'alphabetic';
  x.font = `600 60px ${serif}`;
  x.fillText(gift.to ? `给 ${gift.to}` : '圣诞快乐', P + 8, P + picH + 100);
  const now = new Date(), days = daysSince(gift.since, now);
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('.');
  x.font = `42px ${serif}`; x.fillStyle = '#5e4d3b';
  const line = days > 0 ? `从 ${gift.since.replace(/-/g, '.')} 到今天，一共 ${days.toLocaleString('zh-CN')} 天` : (gift.memories.find(m => m.text) || { text: '这棵树，是为你点亮的。' }).text;
  wrap(x, line, W - P * 2 - 16, 2).forEach((l, i) => x.fillText(l, P + 8, P + picH + 178 + i * 60));
    x.fillStyle = '#5e4d3b'; x.font = `36px ${serif}`;
  x.fillText(today, P + 8, H - 76);
  if (gift.from) { x.textAlign = 'right'; x.fillText(gift.from, W - P - 8, H - 76); }
  const url = c.toDataURL('image/jpeg', 0.92);
  await showPaper('纪念卡',
    el('img', { className: 'keepsake', src: url, alt: `纪念卡：${line}` }),
    el('p', { className: 'small', textContent: '手机上长按图片也能保存' }),
    el('button', { className: 'main', textContent: '保存图片', onclick: () => el('a', { href: url, download: `圣诞树-${today}.jpg` }).click() }),
    el('button', { className: 'plain', textContent: '关上', onclick: () => $('paper').close() }));
  if (wasHeart) world.setHeart(true);
}

// ---------------------------------------------------------------- making
const blank = () => ({ to: '', from: '', since: '', theme: 0, memories: [{ date: '', text: '', photo: null }], letter: '', coupons: ['', ''] });
function loadDraft() {
  try {
    const d = JSON.parse(store.get(localStorage, DRAFT));
    if (!d || !Array.isArray(d.memories)) return blank();
    d.memories.forEach(m => { m.photo = m.photo ? fromBase64Url(m.photo) : null; });
    return { ...blank(), ...d };
  } catch { return blank(); }
}
let draft = blank();
const saveDraft = () => store.set(localStorage, DRAFT, JSON.stringify({ ...draft, memories: draft.memories.map(m => ({ ...m, photo: m.photo && toBase64Url(m.photo) })) }));

let refreshTimer, refreshId = 0;
function changed() {
  saveDraft();
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshTree, 250);
  if (tab === 3) drawSend();
}
let shape = '';
async function refreshTree() {
  const g = normalize(draft), id = ++refreshId;
  const count = (g.letter ? 1 : 0) + g.coupons.length;
  const next = JSON.stringify([g.theme, count, g.memories.map(m => (m.photo ? [...m.photo.slice(-24)].join() : 0))]);
  if (next === shape) return;
  const images = await Promise.all(g.memories.map(m => loadImage(m.photo)));
  if (id !== refreshId) return;
  shape = next;
  world.setGift({ themeIndex: g.theme, images: images.length ? images : [null], giftCount: count || 1, lit: true });
}

let tab = 0;
function setTab(n) {
  tab = n;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', +b.dataset.tab === n));
  document.querySelectorAll('[data-pane]').forEach(p => (p.hidden = +p.dataset.pane !== n));
  $('panes').scrollTop = 0;
  $('next').parentElement.hidden = n === 3;
  if (n === 2) world.lookAtGifts(); else world.lookHome();
  world.wander(n === 2);
  if (n === 3) drawSend();
}

function drawMemories() {
  $('memories').replaceChildren(...draft.memories.map((m, i) => {
    const file = el('input', { type: 'file', accept: 'image/*', ariaLabel: `给第 ${i + 1} 段回忆配照片` });
    const slot = el('label', { className: 'photo' + (m.photo ? ' has' : '') }, m.photo ? '' : '配照片', file);
    if (m.photo) slot.style.backgroundImage = `url(${photoUrl(m.photo)})`;
    file.onchange = async () => {
      if (!file.files[0]) return;
      if (!m.photo && draft.memories.filter(o => o.photo).length >= LIMITS.photos) return toast(`最多配 ${LIMITS.photos} 张照片，不然链接会太长`);
      try { m.photo = await shrinkPhoto(file.files[0]); drawMemories(); changed(); } catch (e) { console.error(e); toast('这张照片读不出来，换一张 JPG 或 PNG 试试'); }
    };
    const text = el('textarea', { value: m.text, maxLength: LIMITS.memory, placeholder: '例如 那天下大雨，你把伞全歪到我这边', ariaLabel: `第 ${i + 1} 段回忆`, oninput: () => { m.text = text.value; changed(); } });
    const date = el('input', { className: 'date', value: m.date, maxLength: LIMITS.date, placeholder: '什么时候，例如 2023 夏天', ariaLabel: `第 ${i + 1} 段回忆的时间`, oninput: () => { m.date = date.value; changed(); } });
    const tools = el('div', { className: 'tools' },
      m.photo && el('button', { type: 'button', textContent: '拿掉照片', onclick: () => { m.photo = null; drawMemories(); changed(); } }),
      draft.memories.length > 1 && el('button', { type: 'button', textContent: '删掉这段', onclick: () => { draft.memories.splice(i, 1); drawMemories(); changed(); } }));
    return el('div', { className: 'memory' }, text, date, slot, tools.childNodes.length ? tools : null);
  }));
  $('addMemory').hidden = draft.memories.length >= LIMITS.memories;
}

const giftLink = () => `${location.origin}${location.pathname}#g=${encodeGift(draft)}`;
function drawSend() {
  const g = normalize(draft), ready = g.memories.length > 0;
  $('sendReady').hidden = !ready;
  $('sendState').textContent = ready ? `${g.to ? `给 ${g.to} 的` : '这'}树准备好了` : '树上还没有回忆，先回到「回忆」写一段';
  $('linkBox').hidden = true;
  if (!ready) return;
  const n = giftLink().length;
  $('linkSize').textContent = n > 2000
    ? `链接有 ${n.toLocaleString('zh-CN')} 个字符，偏长。有的聊天软件会截断长链接，发出去后自己先点开确认一下；如果照片没显示，就减少几张。`
    : `链接有 ${n.toLocaleString('zh-CN')} 个字符，长度正常。`;
}
const shareWords = () => { const to = normalize(draft).to; return `${to ? `${to}，` : ''}给你留了一棵圣诞树，点亮看看：`; };

async function copyLink() {
  const text = `${shareWords()}\n${giftLink()}`;
  try {
    await navigator.clipboard.writeText(text);
    toast('复制好了，去发给对方吧');
  } catch {
    $('linkBox').hidden = false;
    $('linkBox').value = text;
    $('linkBox').focus();
    $('linkBox').select();
    toast(document.execCommand('copy') ? '复制好了，去发给对方吧' : '请长按下面的文字手动复制');
  }
}

function openMaker() {
  $('intro').hidden = $('cover').hidden = $('guide').hidden = true;
  $('maker').hidden = false;
  document.title = '做一棵圣诞树送人';
  $('who').textContent = '';
  $('back').hidden = true;
  onPick = ({ kind }) => { if (kind === 'memory') setTab(1); else if (kind === 'gift') setTab(2); };
  const fit = () => world.setInsets(narrow() ? { top: 50, bottom: innerHeight * 0.58 } : { left: 424, top: 30, bottom: 20 });
  fit();
  addEventListener('resize', fit);

  for (const [id, key] of [['fTo', 'to'], ['fFrom', 'from'], ['fSince', 'since'], ['fLetter', 'letter']]) {
    $(id).value = draft[key];
    if (LIMITS[key]) $(id).maxLength = LIMITS[key];
    $(id).oninput = () => { draft[key] = $(id).value; changed(); };
  }
  [0, 1].forEach(i => {
    const f = $(`fCoupon${i}`);
    f.value = draft.coupons[i] || '';
    f.maxLength = LIMITS.coupon;
    f.oninput = () => { draft.coupons[i] = f.value; changed(); };
  });
  const now = new Date();
  $('fSince').max = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  $('themes').replaceChildren(...THEMES.map((t, i) => {
    const swatch = el('i');
    swatch.style.background = `linear-gradient(${t.tip}, ${t.deep})`;
    const b = el('button', { type: 'button', onclick: () => { draft.theme = i; [...$('themes').children].forEach((c, k) => c.setAttribute('aria-pressed', k === i)); changed(); } }, swatch, t.name);
    b.setAttribute('aria-pressed', draft.theme === i);
    return b;
  }));
  drawMemories();
  document.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => setTab(+b.dataset.tab)));
  $('next').onclick = () => setTab(Math.min(3, tab + 1));
  $('maker').onsubmit = e => e.preventDefault();
  $('addMemory').onclick = () => { draft.memories.push({ date: '', text: '', photo: null }); drawMemories(); $('memories').lastChild.querySelector('textarea').focus(); };
  $('copyLink').onclick = copyLink;
  $('shareLink').hidden = !navigator.share;
  $('shareLink').onclick = () => navigator.share({ text: shareWords(), url: giftLink() }).catch(() => {});
  $('tryIt').onclick = () => { store.set(sessionStorage, PREVIEW, '1'); location.hash = `g=${encodeGift(draft)}`; };
  setTab(0);
  refreshTree();
}

const SAMPLE = {
  to: '小满', from: '阿树', since: '2021-09-04', theme: 0,
  memories: [
    { date: '2021.9.4', text: '你坐在我旁边，借走了我唯一的一支笔，到现在还没还。' },
    { date: '2022 夏天', text: '末班车开走了，我们走了六站路回家。你说脚疼，可一路都在笑。' },
    { date: '2023.12.31', text: '烟花太吵，我说的那句话你没听见。没关系，信里有。' },
    { date: '上个星期', text: '你随手发来的那张晚霞，我设成了桌面。' },
  ],
  letter: '那年跨年我说的是：\n有你在，这一年就不算白过。\n\n今年也一样。',
  coupons: ['陪你走一次六站路，走不动我背你'],
};

// ---------------------------------------------------------------- start
function leave() { store.set(sessionStorage, 'tree-make', '1'); store.del(sessionStorage, PREVIEW); location.href = location.pathname; if (!location.hash) location.reload(); }
addEventListener('hashchange', () => location.reload());

function start() {
  if (!world) {
    $('cover').hidden = false;
    $('coverTitle').textContent = '树没能长出来';
    $('coverText').textContent = '这个浏览器不支持 3D 画面。\n换成系统自带的浏览器再打开这个链接试试。';
    $('coverGo').hidden = true;
    return;
  }
  const m = location.hash.match(/^#g=(.+)$/s);
  if (m) {
    let gift;
    try { gift = decodeGift(decodeURIComponent(m[1])); } catch (e) { console.warn(e); }
    if (gift) return receive(gift, { preview: !!store.get(sessionStorage, PREVIEW) });
    world.setGift({ images: [], giftCount: 1 });
    world.setInsets({ top: 40, bottom: 250 });
    $('cover').hidden = false;
    $('coverTitle').textContent = '链接没有复制完整';
    $('coverText').textContent = '后半截丢了，所以树没能打开。\n请对方把整条链接重新发一次。';
    $('coverGo').textContent = '自己做一棵';
    $('coverGo').onclick = leave;
    return;
  }
  draft = loadDraft();
  if (store.get(sessionStorage, 'tree-make')) { store.del(sessionStorage, 'tree-make'); return openMaker(); }
  document.title = '做一棵圣诞树送人';
  world.setGift({ images: [null, null, null, null], giftCount: 3, lit: true });
  const fit = () => { if (!$('intro').hidden) world.setInsets(narrow() ? { top: 30, bottom: 290 } : { left: 440, top: 10, bottom: 50 }); };
  $('intro').hidden = false;
  fit();
  addEventListener('resize', fit);
  $('introMake').onclick = () => { music.start(); openMaker(); };
  $('introSample').onclick = () => { receive({ ...normalize(SAMPLE), partial: false }, { sample: true }); };
}
start();
window.__tree = { world, encodeGift, decodeGift };
