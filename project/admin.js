// 과제 관리 화면
const FIREBASE = { apiKey: 'AIzaSyDS3ko9k0Lidl9l-Dtk8HW_5jRAQlCXSYE', authDomain: 'datatest-exam-1217.firebaseapp.com', projectId: 'datatest-exam-1217', appId: '1:894459874769:web:47d5e408781ae9d9c3a4f0' };
const A = { pw: '', google: null, students: [], locked: false, cls: '', sel: new Set(), thumbs: {}, full: null, cur: '' };
const show = id => document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));

/* ---------- 로그인 ---------- */
const cred = async () => A.google && A.google.currentUser ? { idToken: await A.google.currentUser.getIdToken() } : { adminPw: A.pw };
async function call(action, data, once) {
  const r = await API.call(action, Object.assign(await cred(), data), null, once);
  if (r.auth) out(r.error); else if (!r.ok) toast(r.error);
  return r;
}
async function enter() {
  const r = await API.call('adminLogin', await cred());
  if (!r.ok) return out(r.error);
  if (A.pw) try { sessionStorage.setItem('pj-admin', A.pw); } catch (e) {}
  show('a-main'); load();
}
async function out(msg) {
  try { sessionStorage.removeItem('pj-admin'); } catch (e) {}
  A.pw = ''; A.students = []; A.thumbs = {}; A.sel.clear(); closeDetail(); $('rows').innerHTML = '';
  if (A.google && A.google.currentUser) await A.google.signOut().catch(() => {});
  show('a-login'); $('login-error').textContent = msg || '';
}
$('login-form').onsubmit = e => { e.preventDefault(); A.pw = $('in-pw').value.trim(); $('in-pw').value = ''; $('login-error').textContent = ''; if (A.pw) enter(); };
$('out-btn').onclick = () => out();
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
async function initGoogle() {
  if (API.isLocal) return null;
  for (const m of ['app', 'auth']) await script(`https://www.gstatic.com/firebasejs/10.12.5/firebase-${m}-compat.js`);
  firebase.initializeApp(FIREBASE); A.google = firebase.auth(); $('google-btn').hidden = false;
  return new Promise(ok => { const off = A.google.onAuthStateChanged(u => { off(); ok(u); }); });
}
$('google-btn').onclick = async () => {
  $('login-error').textContent = '';
  try { await A.google.signInWithPopup(new firebase.auth.GoogleAuthProvider()); } catch (e) { if (!/popup-closed|cancelled-popup/.test(e.code)) $('login-error').textContent = `구글 로그인 실패 : ${e.code || e.message}`; return; }
  A.pw = ''; enter();
};

/* ---------- 목록 ---------- */
const clsOf = id => id.slice(0, 3), clsName = c => `${c[0]}학년 ${Number(c.slice(1))}반`;
const part = (s, p) => (s.parts || {})[p] || {};
const missOf = s => [['데이터 수집', missingData(part(s, 'data'))]].concat(VIZ.map(n => [`시각화 ${n}`, missingViz(part(s, 'v' + n), part(s, 'v' + n).hasImg)])).filter(x => x[1].length);
const visible = () => A.students.filter(s => !A.cls || clsOf(s.id) === A.cls);
const chosen = () => { const v = visible(), c = v.filter(s => A.sel.has(s.id)); return c.length ? c : v; };
const badgeOf = s => s.submittedAt ? '<span class="badge green">제출</span>' : '<span class="badge blue">작성 중</span>';

async function load() {
  $('reload-btn').disabled = true;
  const r = await call('adminList');
  $('reload-btn').disabled = false;
  if (!r.ok) return;
  const old = Object.fromEntries(A.students.map(s => [s.id, s]));
  A.students = r.students.sort((a, b) => a.id.localeCompare(b.id)); A.locked = r.locked;
  // 그림이 바뀐 학생만 작은 그림을 다시 받음
  A.students.forEach(s => VIZ.forEach(n => { if (old[s.id] && part(old[s.id], 'v' + n).rev !== part(s, 'v' + n).rev) delete A.thumbs[`${s.id}_v${n}`]; }));
  A.sel.forEach(id => { if (!A.students.some(s => s.id === id)) A.sel.delete(id); });
  if (A.cls && !A.students.some(s => clsOf(s.id) === A.cls)) A.cls = '';
  render();
}
function render() {
  const v = visible(), done = v.filter(s => s.submittedAt).length;
  $('summary').textContent = `${A.cls ? clsName(A.cls) : '전체'} ${v.length}명, 제출 ${done}명, 작성 중 ${v.length - done}명`;
  $('lock-state').textContent = A.locked ? '마감됨' : '작성 가능'; $('lock-state').className = `badge ${A.locked ? 'red' : 'green'}`;
  $('lock-btn').textContent = A.locked ? '다시 열기' : '마감하기';
  const cs = [...new Set(A.students.map(s => clsOf(s.id)))];
  $('classes').innerHTML = [''].concat(cs).map(c => `<button type="button" class="chip ${c === A.cls ? 'on' : ''}" aria-pressed="${c === A.cls}" data-c="${c}">${c ? clsName(c) : '전체'}</button>`).join('');
  $('classes').querySelectorAll('.chip').forEach(b => b.onclick = () => { A.cls = b.dataset.c; render(); });
  $('rows').innerHTML = v.map(s => {
    const d = part(s, 'data'), miss = missOf(s);
    return `<div class="card rowc" data-id="${s.id}"><label class="ck"><input type="checkbox" aria-label="${s.id} ${esc(s.name)} 선택"></label>
      <div><span class="who-id">${s.id}</span><button type="button" class="who-btn">${esc(s.name)}</button>${badgeOf(s)}</div>
      <div class="r-info"><div class="r-topic">${has(d.topic) ? esc(d.topic) : '<span class="none">주제 미작성</span>'}</div>
        <div class="r-meta">${esc([d.src, d.srcName].filter(has).join(', ') || '출처 미작성')}<br>${miss.length ? `남은 곳 : ${miss.map(x => x[0]).join(', ')}` : '모두 작성함'}</div></div>
      <div class="thumbs">${VIZ.map(n => `<div class="th"><div class="p" data-t="${s.id}_v${n}">${part(s, 'v' + n).hasImg ? '불러오는 중' : '그림 없음'}</div><div class="c">${esc(part(s, 'v' + n).type || '종류 미선택')}</div></div>`).join('')}</div></div>`;
  }).join('') || `<div class="card empty">아직 들어온 학생 없음<br>학생이 처음 로그인하면 여기에 표시됨</div>`;
  $('rows').querySelectorAll('.rowc').forEach(r => {
    const id = r.dataset.id;
    r.querySelector('input').onchange = e => { if (e.target.checked) A.sel.add(id); else A.sel.delete(id); renderSel(); };
    r.onclick = e => { if (!e.target.closest('.ck')) openDetail(id); };
  });
  renderSel(); fillThumbs();
}
function renderSel() {
  const v = visible(), n = v.filter(s => A.sel.has(s.id)).length;
  $('rows').querySelectorAll('.rowc').forEach(r => { const on = A.sel.has(r.dataset.id); r.classList.toggle('sel', on); r.querySelector('input').checked = on; });
  $('sel-text').textContent = n ? `${n}명 선택함` : `모두 선택 (선택 안 하면 보이는 ${v.length}명 모두 받음)`;
  $('ck-all').checked = !!n && n === v.length; $('ck-all').indeterminate = !!n && n < v.length;
  $('del-btn').disabled = !n; $('pdf-btn').disabled = $('csv-btn').disabled = !v.length || busy;
}
$('ck-all').onchange = e => { visible().forEach(s => { if (e.target.checked) A.sel.add(s.id); else A.sel.delete(s.id); }); renderSel(); };
$('reload-btn').onclick = load;

async function fillThumbs() {
  const put = () => document.querySelectorAll('[data-t]').forEach(el => { const t = A.thumbs[el.dataset.t]; if (t !== undefined && /중$/.test(el.textContent)) el.innerHTML = t ? `<img src="${t}" alt="">` : '작은 그림 없음'; });
  put();
  const need = visible().filter(s => VIZ.some(n => part(s, 'v' + n).hasImg && A.thumbs[`${s.id}_v${n}`] === undefined)).map(s => s.id), cls = A.cls;
  for (let i = 0; i < need.length && cls === A.cls; i += 20) {
    const r = await call('adminThumbs', { ids: need.slice(i, i + 20) }); if (!r.ok) return;
    Object.assign(A.thumbs, r.thumbs); put();
  }
}

$('lock-btn').onclick = async () => {
  if (!A.locked && !(await confirmBox('마감하기', '학생이 더 이상 쓰거나 제출할 수 없음\n다시 열 수 있음', '마감하기', '취소'))) return;
  const r = await call('adminSetLock', { locked: !A.locked }); if (r.ok) { A.locked = r.locked; render(); toast(A.locked ? '마감함' : '다시 열림'); }
};
$('del-btn').onclick = async () => {
  const list = visible().filter(s => A.sel.has(s.id));
  if (!(await confirmBox(`${list.length}명 삭제`, `${list.slice(0, 5).map(s => `${s.id} ${s.name}`).join(', ')}${list.length > 5 ? ' 등' : ''}\n계정과 과제가 모두 지워지고 되돌릴 수 없음`, '삭제', '취소'))) return;
  for (let i = 0; i < list.length; i += 100) if (!(await call('adminDelete', { ids: list.slice(i, i + 100).map(s => s.id) })).ok) return load();
  A.sel.clear(); toast('삭제함'); load();
};

/* ---------- 학생 한 명 보기 ---------- */
async function openDetail(id) {
  A.cur = id; A.full = null;
  const s = A.students.find(x => x.id === id), v = visible(), i = v.findIndex(x => x.id === id);
  $('d-name').textContent = `${s.id} ${s.name}`; $('d-badge').innerHTML = badgeOf(s);
  $('d-prev').disabled = i <= 0; $('d-next').disabled = i < 0 || i >= v.length - 1;
  $('d-prev').onclick = () => openDetail(v[i - 1].id); $('d-next').onclick = () => openDetail(v[i + 1].id);
  $('d-unsubmit').hidden = !s.submittedAt; $('d-body').innerHTML = '<div class="empty">불러오는 중</div>'; $('d-pdf').disabled = true;
  $('ov-detail').classList.add('on'); document.body.style.overflow = 'hidden'; $('ov-detail').firstElementChild.scrollTop = 0;
  const r = await call('adminFull', { ids: [id] });
  if (A.cur !== id) return;
  if (!r.ok || !r.students[0]) { $('d-body').innerHTML = '<div class="empty">불러오지 못함</div>'; return; }
  const f = A.full = r.students[0], d = part(f, 'data'), or = x => has(x) ? esc(x) : '<span class="none">미작성</span>';
  const tag = t => (t || []).length ? `[${esc(t.join(', '))}] ` : '';
  $('d-pdf').disabled = busy;
  $('d-body').innerHTML = `<dl class="d-data"><dt>주제</dt><dd class="wide">${or(d.topic)}</dd>
    <dt>출처</dt><dd>${or([d.src, d.srcName].filter(has).join(', '))}</dd><dt>데이터 주소</dt><dd>${/^https?:\/\//i.test(d.srcUrl || '') ? `<a href="${esc(d.srcUrl)}" target="_blank" rel="noopener noreferrer">${esc(d.srcUrl)}</a>` : or(d.srcUrl)}</dd>
    <dt>수집한 이유</dt><dd>${tag(d.whyTag)}${or(d.why)}</dd><dt>수집한 방법</dt><dd>${or(d.how)}</dd><dt>전처리</dt><dd>${tag(d.prepTag)}${or(d.prep)}</dd></dl>
    <div class="d-viz">${VIZ.map(n => { const z = part(f, 'v' + n), img = f.images['v' + n];
      return `<section class="dv"><h3>시각화 ${n}<span>${esc(z.type || '종류 미선택')}</span></h3>${img ? `<button type="button" class="im" aria-label="시각화 ${n} 크게 보기"><img src="${img}" alt="시각화 ${n}"></button>` : '<div class="im"><span class="none">그림 없음</span></div>'}
      ${TEXT_FIELDS.map(t => `<h4>${t.label}</h4><p>${or(z[t.key])}</p>`).join('')}</section>`; }).join('')}</div>`;
  $('d-body').querySelectorAll('button.im').forEach(b => b.onclick = () => { $('big-img').src = b.firstElementChild.src; $('ov-img').classList.add('on'); });
}
function closeDetail() { A.cur = ''; $('ov-detail').classList.remove('on'); document.body.style.overflow = ''; }
$('d-close').onclick = closeDetail;
$('ov-detail').onclick = e => { if (e.target === $('ov-detail')) closeDetail(); };
$('ov-img').onclick = () => $('ov-img').classList.remove('on');
document.addEventListener('keydown', e => {
  const on = id => $(id).classList.contains('on');
  if (on('ov-confirm') || on('ov-name')) return;
  if (e.key === 'Escape') { if (on('ov-img')) $('ov-img').classList.remove('on'); else if (on('ov-detail')) closeDetail(); }
  if (on('ov-detail') && !on('ov-img')) { if (e.key === 'ArrowLeft') $('d-prev').click(); if (e.key === 'ArrowRight') $('d-next').click(); }
});
const again = async id => { await load(); if (A.cur === id) openDetail(id); };
$('d-unsubmit').onclick = async () => { const id = A.cur; if (await confirmBox('제출 취소', '학생이 다시 고칠 수 있게 됨', '제출 취소', '닫기') && (await call('adminUnsubmit', { id })).ok) again(id); };
$('d-reset').onclick = async () => {
  const id = A.cur; if (!(await confirmBox('비밀번호 초기화', '임시 비밀번호 4자리로 바뀜\n쓰던 과제는 그대로 남음', '초기화', '취소'))) return;
  const r = await call('adminResetPw', { id }, true); if (r.ok) await confirmBox(`임시 비밀번호 ${r.tempPw}`, `${id} 학생에게 알려 주기\n이 창을 닫으면 다시 볼 수 없음`, '확인');
};
$('d-rename').onclick = () => { $('in-name').value = A.students.find(s => s.id === A.cur).name; $('ov-name').classList.add('on'); $('in-name').focus(); };
$('nm-no').onclick = () => $('ov-name').classList.remove('on');
$('name-form').onsubmit = async e => { e.preventDefault(); const id = A.cur, r = await call('adminRename', { id, name: $('in-name').value }); if (r.ok) { $('ov-name').classList.remove('on'); again(id); } };

/* ---------- 받기 ---------- */
let busy = false;
const today = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
async function pdfOf(list) {
  if (busy || !list.length) return;
  busy = true; renderSel(); $('d-pdf').disabled = true;
  try {
    // 반마다 파일 하나 (클로드에 올리기 좋은 크기)
    const groups = {}; list.forEach(s => (groups[clsOf(s.id)] = groups[clsOf(s.id)] || []).push(s.id));
    let done = 0;
    for (const c of Object.keys(groups)) {
      const full = [], g = groups[c];
      for (let i = 0; i < g.length; i += 5) {
        toast(`결과물 모으는 중 ${done} / ${list.length}`, 60000);
        const r = await call('adminFull', { ids: g.slice(i, i + 5) }); if (!r.ok) return;
        full.push(...r.students); done += g.slice(i, i + 5).length;
      }
      toast(`${clsName(c)} PDF 만드는 중`, 180000);
      const name = `데이터프로젝트_${g.length === 1 ? g[0] : c[0] + '학년' + Number(c.slice(1)) + '반_' + g.length + '명'}_${today()}.pdf`;
      saveFile(await makePdf(full, $('no-name').checked, name), name);
    }
    toast(`PDF ${Object.keys(groups).length}개 받음`);
  } catch (e) { toast(`PDF 만들기 실패 : ${e.message || e}`, 5000); }
  finally { busy = false; renderSel(); $('d-pdf').disabled = !A.full; }
}
$('pdf-btn').onclick = () => pdfOf(chosen());
$('d-pdf').onclick = () => pdfOf(A.students.filter(s => s.id === A.cur));
$('csv-btn').onclick = () => {
  const list = chosen(), head = ['학번', '이름', '상태', '제출 시간', '주제', '출처', '데이터 이름', '데이터 주소', '이유 구분', '수집한 이유', '수집한 방법', '전처리 구분', '전처리'].concat(VIZ.flatMap(n => ['그림', '그래프 종류'].concat(TEXT_FIELDS.map(f => f.label)).map(t => `시각화${n} ${t}`)));
  const rows = list.map(s => { const d = part(s, 'data'); return [s.id, s.name, s.submittedAt ? '제출' : '작성 중', s.submittedAt, d.topic, d.src, d.srcName, d.srcUrl, (d.whyTag || []).join(', '), d.why, d.how, (d.prepTag || []).join(', '), d.prep].concat(VIZ.flatMap(n => { const v = part(s, 'v' + n); return [v.hasImg ? '있음' : '없음', v.type].concat(TEXT_FIELDS.map(f => v[f.key])); })); });
  // = + - @ 로 시작하는 글이 엑셀에서 수식으로 실행되지 않게 앞에 ' 붙임
  const cell = v => { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  saveFile(new Blob(['\ufeff' + [head].concat(rows).map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `데이터프로젝트_${A.cls ? clsName(A.cls).replace(' ', '') : '전체'}_${list.length}명_${today()}.csv`);
};

/* ---------- 시작 ---------- */
fillIcons();
(async () => {
  try { A.pw = sessionStorage.getItem('pj-admin') || ''; } catch (e) {}
  if (A.pw) { enter(); initGoogle().catch(() => {}); return; }
  show('a-login');
  if (API.isLocal) $('login-error').textContent = '테스트 모드, 비밀번호 1234';
  if (await initGoogle().catch(() => null)) enter();
})();
