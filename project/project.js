// 개인 데이터 프로젝트 학생 화면
const SOURCES = ['KOSIS 국가통계포털', '공공데이터포털', 'Kaggle', 'Our World in Data', '직접 조사', '기타'];
const WHYS = ['진로 연계', '흥미 연계'];
const PREPS = ['빈 값 처리', '필요한 행과 열만 선택', '이름이나 단위 변경', '표 합치기', '새 값 계산', '가공 안 함'];
const TYPES = GRAPH_TYPES.concat('기타');

const blank = () => ({ data: { topic: '', src: '', srcName: '', srcUrl: '', whyTag: [], why: '', how: '', prepTag: [], prep: '' }, viz: { 1: {}, 2: {}, 3: {} } });
let D = blank(), step = 'data';
const S = { id: '', name: '', token: '', submittedAt: '', locked: false };

/* ---------- 저장 ---------- */
// 칸(데이터 수집, 시각화 1~3)마다 따로 저장. 서버에 저장되기 전 내용은 이 브라우저에도 남겨 두었다가 다시 들어오면 이어서 저장
const PARTS = ['data', 'v1', 'v2', 'v3'];
let cid = '', M = {};
const local = {
  key: (p, img) => `pj-draft-${S.id}-${p}${img ? '-img' : ''}`,
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const partOf = p => p === 'data' ? D.data : D.viz[Number(p[1])];
const partNo = p => STEPS.find(s => s[0] === p)[1];
const bodyOf = p => { const o = Object.assign({}, partOf(p)); ['img', 'rev', 'cid', 'updatedAt', 'hasImg'].forEach(k => delete o[k]); return o; };
const isDirty = p => M[p].edit !== M[p].saved || M[p].imgEdit !== M[p].imgSaved;
const anyDirty = () => PARTS.some(p => M[p] && isDirty(p));
function keepDraft(p, withImg) {
  local.set(local.key(p), JSON.stringify({ body: bodyOf(p), base: M[p].base, cid }));
  if (withImg) local.set(local.key(p, true), partOf(p).img || '-');
}
const dropDraft = p => { local.del(local.key(p)); local.del(local.key(p, true)); };

let saveT = null, pumping = null;
const say = t => { $('save-state').textContent = t; };
function changed(isImg) {
  const p = step; if (!M[p]) return;
  if (isImg) M[p].imgEdit++; else M[p].edit++;
  keepDraft(p, isImg);
  say('저장 전');
  clearTimeout(saveT); saveT = setTimeout(flush, isImg ? 100 : 3000);
  renderNav(); renderLeft();
}
function flush() {
  clearTimeout(saveT); saveT = null;
  if (!pumping) pumping = (async () => {
    await null;
    try { let p; while ((p = PARTS.find(isDirty))) if (!(await savePart(p))) return false; return true; }
    finally { pumping = null; }
  })();
  return pumping;
}
async function savePart(p) {
  const m = M[p], edit = m.edit, imgEdit = m.imgEdit, me = S.id;
  const req = { id: S.id, token: S.token, part: p, body: bodyOf(p), cid, base: m.base, rev: m.rev = Math.max(Date.now(), m.rev + 1, m.base + 1) };
  if (imgEdit !== m.imgSaved) { req.img = partOf(p).img || ''; req.thumb = req.img ? await shrink(req.img, 360, 0.75).catch(() => '') : ''; }
  say('저장 중');
  const r = await API.call('save', req, () => say('연결이 느려 다시 저장 중'));
  if (S.id !== me) return false;
  if (r.ok) {
    m.base = req.rev; m.saved = edit; m.imgSaved = imgEdit;
    if (isDirty(p)) keepDraft(p); else dropDraft(p);
    if (!anyDirty()) say(`저장됨 ${String(r.updatedAt).slice(11, 16)}`);
    return true;
  }
  if (r.conflict) {
    say('확인 필요');
    const load = await confirmBox(`${partNo(p)} : 다른 곳에서 고친 내용 있음`, `다른 기기나 창에서 ${String(r.body.updatedAt).slice(5, 16)}에 저장한 내용이 있음\n둘 중 하나만 남길 수 있음`, '저장된 내용 불러오기', '지금 화면 내용으로 저장');
    m.base = Number(r.body.rev);
    if (load) { setPart(p, r.body, r.img || ''); m.saved = m.edit; m.imgSaved = m.imgEdit; dropDraft(p); go(step); say('불러옴'); }
    else { m.imgEdit++; keepDraft(p, true); }
    return true;
  }
  if (r.auth) { toLogin('로그인이 풀림, 다시 들어오면 쓰던 내용 이어짐'); return false; }
  if (r.submittedAt) { S.submittedAt = r.submittedAt; showDone(); return false; }
  if (r.locked) { S.locked = true; go(step); say('마감되어 저장 불가'); return false; }
  say(r.network || r.busy ? '저장 실패, 잠시 뒤 자동으로 다시 저장' : `저장 실패 : ${r.error}`);
  clearTimeout(saveT); saveT = setTimeout(flush, 10000);
  return false;
}
// CODAP 탭으로 넘어갈 때 바로 저장
document.addEventListener('visibilitychange', () => { if (document.hidden && S.id && anyDirty()) flush(); });
window.addEventListener('beforeunload', e => { if (S.id && !S.locked && !S.submittedAt && anyDirty()) { flush(); e.preventDefault(); e.returnValue = ''; } });

function setPart(p, body, img) {
  if (p === 'data') D.data = Object.assign(blank().data, body); else D.viz[Number(p[1])] = Object.assign({}, body, { img });
}

/* ---------- 로그인 ---------- */
const show = id => document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
function setup(on) {
  $('login-fields').hidden = on; $('pw2-field').hidden = !on; $('login-back').hidden = !on; $('login-error').textContent = '';
  $('login-title').textContent = on ? '비밀번호 설정' : '나의 데이터 프로젝트';
  $('login-sub').textContent = on ? `${$('in-id').value} ${$('in-name').value.trim()}, 맞으면 비밀번호 한 번 더 입력` : '학번, 이름, 비밀번호 입력';
  $('login-btn').textContent = on ? '설정하고 시작' : '들어가기';
  if (on) $('in-pw2').focus(); else $('in-pw2').value = '';
}
['in-id', 'in-pw', 'in-pw2'].forEach(id => $(id).addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); }));
$('login-back').onclick = () => { setup(false); $('in-id').focus(); };
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('in-id').value, name = $('in-name').value.trim(), pw = $('in-pw').value, on = !$('pw2-field').hidden;
  const bad = !/^\d{5}$/.test(id) ? '학번은 숫자 5자리' : !name ? '이름 입력 필요' : !/^\d{4}$/.test(pw) ? '비밀번호는 숫자 4자리' : on && $('in-pw2').value !== pw ? '두 비밀번호가 다름, 다시 입력' : '';
  if (bad) { $('login-error').textContent = bad; if (on) { $('in-pw2').value = ''; $('in-pw2').focus(); } return; }
  $('login-btn').disabled = true; $('login-error').textContent = '';
  const r = await API.call('login', { id, name, pw, pwConfirm: on ? pw : '' });
  $('login-btn').disabled = false;
  if (!r.ok) return ($('login-error').textContent = r.error);
  if (r.needSetup) return setup(true);
  $('in-pw').value = ''; setup(false);
  enter(r);
});
function toLogin(msg) {
  clearTimeout(saveT); saveT = null;
  if (S.id) { $('in-id').value = S.id; $('in-name').value = S.name; }
  S.id = S.token = ''; try { sessionStorage.removeItem('pj-session'); } catch (e) {}
  setup(false); show('s-login'); $('login-error').textContent = msg || '';
}
function enter(r) {
  Object.assign(S, { id: r.id, name: r.name, token: r.token, submittedAt: r.submittedAt, locked: r.locked });
  try { sessionStorage.setItem('pj-session', JSON.stringify({ id: r.id, token: r.token })); } catch (e) {}
  $('who').textContent = `${r.id} ${r.name}`;
  D = blank(); M = {}; cid = Math.random().toString(36).slice(2) + Date.now().toString(36);
  PARTS.forEach(p => {
    const b = r.parts[p] || {};
    setPart(p, b, (r.images || {})[p] || '');
    M[p] = { edit: 0, saved: 0, imgEdit: 0, imgSaved: 0, base: Number(b.rev || 0), rev: Number(b.rev || 0) };
  });
  if (S.submittedAt) { PARTS.forEach(dropDraft); return showDone(); }
  // 저장 못 하고 나간 내용 이어 쓰기
  let back = false;
  if (!S.locked) PARTS.forEach(p => {
    let d = null; try { d = JSON.parse(local.get(local.key(p))); } catch (e) {}
    if (!d || !d.body) return;
    const img = local.get(local.key(p, true)), m = M[p];
    setPart(p, d.body, img === null ? partOf(p).img : img === '-' ? '' : img);
    // 그 창이 보낸 저장이 이미 들어가 있었다면 같은 창으로 이어서 처리
    if ((r.parts[p] || {}).cid !== d.cid) m.base = Number(d.base || 0);
    m.edit++; if (img !== null) m.imgEdit++;
    back = true;
  });
  show('s-app'); say(''); go('data');
  if (back) { toast('저장 안 된 내용 이어서 불러옴'); flush(); }
}
async function leave() {
  if (anyDirty() && !(await flush()) && S.id && !(await confirmBox('아직 저장 안 된 내용 있음', '이 컴퓨터에서 다시 들어오면 이어서 저장됨', '로그아웃', '취소'))) return;
  if (S.id) toLogin(); $('in-id').value = $('in-name').value = '';
}
$('logout-btn').onclick = leave;
$('done-logout').onclick = () => { toLogin(); $('in-id').value = $('in-name').value = ''; };

/* ---------- 빠진 항목 ---------- */
const missData = () => missingData(D.data), missViz = n => missingViz(D.viz[n], !!D.viz[n].img);
const badge = (miss, total) => !miss.length ? '<span class="badge green">완료</span>' : `<span class="badge gray" style="color:#4E5968">${total - miss.length} / ${total}</span>`;

/* ---------- 이동 ---------- */
const STEPS = [['data', '데이터 수집'], ['v1', '시각화 1'], ['v2', '시각화 2'], ['v3', '시각화 3'], ['end', '확인하고 제출']];
const vizNo = () => Number(step.slice(1));
function renderNav() {
  $('nav').innerHTML = STEPS.map(([k, name]) => {
    let st = '';
    if (k !== 'end') {
      const miss = k === 'data' ? missData() : missViz(Number(k.slice(1))), total = k === 'data' ? TOTAL.data : TOTAL.viz;
      st = miss.length ? `${total - miss.length} / ${total}` : icon('check', 20) + '<span hidden>완료</span>';
    }
    return `<button type="button" class="nav-item ${step === k ? 'on' : ''}" data-go="${k}" ${step === k ? 'aria-current="step"' : ''}><span>${name}</span><span class="st">${st}</span></button>`;
  }).join('');
}
function go(k) {
  step = k;
  $('v-data').classList.toggle('on', k === 'data');
  $('v-viz').classList.toggle('on', /^v\d$/.test(k));
  $('v-end').classList.toggle('on', k === 'end');
  $('closed-bar').hidden = !S.locked;
  ['v-data', 'v-viz'].forEach(v => { $(v).inert = S.locked; }); $('submit-btn').disabled = S.locked;
  if (k === 'data') renderData(); else if (k === 'end') renderEnd(); else renderViz();
  renderNav(); renderLeft();
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

function renderLeft() {
  const txt = m => m.length ? `남은 항목 : ${m.join(', ')}` : '모두 작성함';
  if (step === 'data') $('data-left').textContent = txt(missData());
  else if (step !== 'end') $('viz-left').textContent = txt(missViz(vizNo()));
}

/* ---------- 선택 칸 ---------- */
function chips(el, list, isOn, pick) {
  el.innerHTML = list.map(t => `<button type="button" class="chip ${isOn(t) ? 'on' : ''}" aria-pressed="${isOn(t)}">${esc(t)}</button>`).join('');
  el.querySelectorAll('.chip').forEach((b, i) => b.onclick = () => {
    pick(list[i]); chips(el, list, isOn, pick); changed();
    el.querySelectorAll('.chip')[i].focus();
  });
}
const toggle = (arr, v) => { const i = arr.indexOf(v); if (i < 0) arr.push(v); else arr.splice(i, 1); };

/* ---------- 데이터 수집 ---------- */
function renderData() {
  const d = D.data;
  document.querySelectorAll('[data-f]').forEach(el => { el.value = d[el.dataset.f] || ''; });
  chips($('src-chips'), SOURCES, t => d.src === t, t => { d.src = t; });
  chips($('why-chips'), WHYS, t => d.whyTag.includes(t), t => toggle(d.whyTag, t));
  // "가공 안 함"은 다른 전처리와 같이 고를 수 없음
  chips($('prep-chips'), PREPS, t => d.prepTag.includes(t), t => {
    toggle(d.prepTag, t);
    if (t === '가공 안 함') d.prepTag = d.prepTag.filter(x => x === t); else d.prepTag = d.prepTag.filter(x => x !== '가공 안 함');
  });
}
document.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => { D.data[el.dataset.f] = el.value; changed(); }));

/* ---------- 시각화 ---------- */
function renderViz() {
  const n = vizNo(), v = D.viz[n];
  $('viz-title').textContent = `시각화 ${n}`;
  $('viz-topic').textContent = has(D.data.topic) ? `주제 : ${D.data.topic}` : '주제 미작성';
  $('img-error').textContent = '';
  renderDrop();
  chips($('type-chips'), TYPES, t => D.viz[n].type === t, t => { D.viz[n].type = t; });
  $('viz-texts').innerHTML = TEXT_FIELDS.map(f => `<div class="tx"><div class="lab"><label for="t-${f.key}">${f.label}</label><span>${f.hint}</span></div><textarea class="input" id="t-${f.key}" maxlength="4000"></textarea></div>`).join('');
  TEXT_FIELDS.forEach(f => { const t = $('t-' + f.key); t.value = v[f.key] || ''; t.oninput = () => { v[f.key] = t.value; changed(); }; });
  $('viz-prev').onclick = () => go(n === 1 ? 'data' : 'v' + (n - 1));
  $('viz-next').onclick = () => go(n === 3 ? 'end' : 'v' + (n + 1));
  $('viz-next').textContent = n === 3 ? '다음, 확인하기' : `다음, 시각화 ${n + 1}`;
}
function renderDrop() {
  const v = D.viz[vizNo()], d = $('drop');
  d.classList.toggle('has', !!v.img);
  if (v.img) { d.removeAttribute('role'); d.removeAttribute('tabindex'); } else { d.setAttribute('role', 'button'); d.tabIndex = 0; }
  d.innerHTML = v.img
    ? `<img src="${v.img}" alt="올린 그래프">`
    : `<div class="big">캡처한 그래프를 <kbd>Ctrl</kbd> + <kbd>V</kbd> 로 붙여넣기</div><div class="small">그림 파일을 끌어다 놓아도 됨</div><span class="btn md soft" style="display:inline-flex;align-items:center">그림 파일 올리기</span>`;
  $('img-btns').hidden = !v.img;
}
$('img-change').onclick = () => $('file').click();
$('img-del').onclick = () => { D.viz[vizNo()].img = ''; renderDrop(); changed(true); $('drop').focus(); };
$('drop').addEventListener('click', () => { if (!D.viz[vizNo()].img) $('file').click(); });
$('drop').addEventListener('keydown', e => { if (e.target === $('drop') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('file').click(); } });
$('file').addEventListener('change', e => { setImage(e.target.files[0]); e.target.value = ''; });

// 시각화 화면이면 어디를 누르고 있든 그림 붙여넣기 가능, 글자는 원래대로 입력 칸에 붙음
document.addEventListener('paste', e => {
  if (!S.id || S.locked || S.submittedAt || !/^v\d$/.test(step) || !e.clipboardData || document.querySelector('.overlay.on')) return;
  const f = [...e.clipboardData.files].find(x => x.type.startsWith('image/'));
  const inText = /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName);
  if (f && !(inText && e.clipboardData.getData('text/plain'))) { e.preventDefault(); setImage(f); }
});
['dragover', 'drop'].forEach(t => document.addEventListener(t, e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); })); // 빗나가도 페이지가 바뀌지 않게
$('drop').addEventListener('dragover', () => $('drop').classList.add('over'));
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('over'));
$('drop').addEventListener('drop', e => { $('drop').classList.remove('over'); if (e.dataTransfer.files[0]) setImage(e.dataTransfer.files[0]); });

async function setImage(file) {
  if (!file || S.locked) return;
  const n = vizNo(), me = S.id;
  $('img-error').textContent = '';
  if (!file.type.startsWith('image/')) { $('img-error').textContent = '그림 파일만 올리기 가능 (PNG, JPG)'; return; }
  try {
    const url = URL.createObjectURL(file);
    let img; try { img = await shrink(url, 1600, 0.9); } finally { URL.revokeObjectURL(url); }
    if (S.id !== me || vizNo() !== n) return; // 여는 동안 다른 화면으로 이동함
    D.viz[n].img = img; changed(true); renderDrop();
    toast(`시각화 ${n} 그림 올림`);
  } catch (e) { $('img-error').textContent = '그림을 열 수 없음, PNG나 JPG로 다시 올리기'; }
}
// 글자가 읽히는 크기는 유지하면서 용량 줄이기 (긴 쪽 최대 1600px, 약 500KB 이하)
/* ---------- 확인하고 제출 ---------- */
function renderEnd() {
  const d = D.data, or = v => has(v) ? esc(v) : '<span class="none">미작성</span>';
  $('sum-data').innerHTML = `<div class="sum-head"><span>데이터 수집</span>${badge(missData(), TOTAL.data)}</div>
    <dl><dt>주제</dt><dd>${or(d.topic)}</dd><dt>출처</dt><dd>${or([d.src, d.srcName].filter(has).join(', '))}</dd>
    <dt>수집한 이유</dt><dd>${or(d.why)}</dd><dt>수집한 방법</dt><dd>${or(d.how)}</dd><dt>전처리</dt><dd>${or(d.prep)}</dd></dl>`;
  $('sum-viz').innerHTML = VIZ.map(n => {
    const v = D.viz[n];
    return `<button type="button" class="card sum-item" data-go="v${n}"><div class="sum-head"><span>시각화 ${n}</span>${badge(missViz(n), TOTAL.viz)}</div>
      <div class="pic">${v.img ? `<img src="${v.img}" alt="">` : '<span class="none">그림 없음</span>'}</div>
      <div class="q">${or(v.q)}</div></button>`;
  }).join('');
  const left = (missData().length ? ['데이터 수집'] : []).concat(VIZ.filter(n => missViz(n).length).map(n => `시각화 ${n}`));
  $('sum-count').textContent = `4개 중 ${4 - left.length}개 완료`;
  $('sum-hint').textContent = left.length ? `남은 곳 : ${left.join(', ')}` : '제출 가능';
}
$('submit-btn').onclick = async () => {
  const left = (missData().length ? ['데이터 수집'] : []).concat(VIZ.filter(n => missViz(n).length).map(n => `시각화 ${n}`));
  if (!(await confirmBox(left.length ? '미완성 상태로 제출' : '제출하기', (left.length ? `남은 곳 : ${left.join(', ')}\n` : '') + '마감 전에는 제출을 취소하고 고칠 수 있음', '제출', '취소'))) return;
  $('submit-btn').disabled = true;
  if (anyDirty() || pumping) { if (!(await flush()) || anyDirty()) { $('submit-btn').disabled = S.locked; return toast('저장이 끝나지 않아 제출 못 함, 잠시 뒤 다시 시도'); } }
  const r = await API.call('submit', { id: S.id, token: S.token });
  $('submit-btn').disabled = S.locked;
  if (r.auth) return toLogin('로그인이 풀림, 다시 로그인 필요');
  if (!r.ok) { if (r.locked) { S.locked = true; go('end'); } return toast(r.error); }
  S.submittedAt = r.submittedAt; showDone();
};
function showDone() { $('done-sub').textContent = `${S.id} ${S.name}, ${S.submittedAt.slice(5, 16)} 제출`; $('reopen-btn').hidden = S.locked; show('s-done'); }
$('reopen-btn').onclick = async () => {
  if (!(await confirmBox('제출 취소', '고친 뒤 다시 제출해야 함', '제출 취소하고 고치기', '그대로 두기'))) return;
  const r = await API.call('reopen', { id: S.id, token: S.token });
  if (r.auth) return toLogin('로그인이 풀림, 다시 로그인 필요');
  if (!r.ok) return toast(r.error);
  const st = await API.call('state', { id: S.id, token: S.token });
  if (st.ok) enter(st); else toLogin('다시 로그인 필요');
};

/* ---------- 안내 ---------- */
const closeHow = () => { $('ov-how').classList.remove('on'); $('how-btn').focus(); };
$('how-btn').onclick = () => { $('ov-how').classList.add('on'); $('how-close').focus(); };
$('how-close').onclick = closeHow;
$('ov-how').onclick = e => { if (e.target === $('ov-how')) closeHow(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('ov-how').classList.contains('on')) closeHow(); });

/* ---------- 시작 ---------- */
$('codap-link').href = CONFIG.CODAP_URL;
fillIcons();
(async () => {
  let ses = null; try { ses = JSON.parse(sessionStorage.getItem('pj-session')); } catch (e) {}
  if (ses && ses.id) {
    const r = await API.call('state', ses);
    if (r.ok) return enter(r);
    if (!r.auth) { show('s-login'); $('login-error').textContent = r.error; return; }
  }
  show('s-login'); $('in-id').focus();
})();
