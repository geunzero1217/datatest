// 1~4반 수행평가 서버 (Firebase Cloud Functions + Firestore)
// 서버 로직은 사이트의 js/core.js를 그대로 씀 (core.js는 tools/build-firebase.js가 이 폴더에 복사)
// 요청마다 필요한 문서를 먼저 읽고, core.js를 실행한 뒤, 바뀐 것만 한 번에 씀 (학생 쓰기 요청은 트랜잭션)
// 저장 구조
//   students/{학번}            학생 (비밀번호는 해시)
//   answers/{학번}_{번호}      답안 (그림 제외)
//   images/{학번}_{번호}       그래프 그림 { img }
//   logs/{자동}                이탈 기록
//   config/settings           { adminPassword, locked, adminEmails(구글 로그인 허용 메일, 쉼표로 구분) }
//   secret/pepper             비밀번호 해시용 비밀 값 (처음 한 번 자동 생성, 지우면 모든 학생 로그인 불가)
//   batches/{키}               같은 기록 묶음 중복 방지
const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const crypto = require('crypto');
const { makeServer } = require('./core.js');

admin.initializeApp();
const db = admin.firestore();

const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const now = () => fmt.format(new Date()).replace('T', ' ');
const safeKey = k => String(k).replace(/[\/.#$\[\]]/g, '_').slice(0, 300);

let PEPPER = '';
async function pepper() {
  if (PEPPER) return PEPPER;
  const ref = db.doc('secret/pepper');
  PEPPER = await db.runTransaction(async tx => {
    const d = await tx.get(ref);
    if (d.exists && d.data().value) return d.data().value;
    const v = crypto.randomBytes(32).toString('hex');
    tx.set(ref, { value: v });
    return v;
  });
  return PEPPER;
}

// 요청 종류마다 필요한 문서 읽기 (get : 트랜잭션이면 tx.get, 아니면 일반 읽기)
async function preload(req, get) {
  const st = { students: {}, answers: {}, images: {}, logs: [], settings: {}, seen: {}, logIds: {} };
  const setDoc = await get(db.doc('config/settings'));
  if (setDoc.exists) Object.assign(st.settings, setDoc.data());
  const a = req.action;
  const loadStudent = async id => {
    id = String(id || '').trim(); if (!id) return;
    const d = await get(db.doc('students/' + safeKey(id)));
    if (d.exists) st.students[id] = d.data();
  };
  const loadAnswers = async (id, withImg) => {
    const q = await get(db.collection('answers').where('id', '==', String(id)));
    q.forEach(d => { st.answers[d.id] = d.data(); });
    if (withImg) {
      const ids = Object.keys(st.answers).filter(k => st.answers[k].id === String(id) && st.answers[k].hasImg === '1');
      for (const k of ids) { const d = await get(db.doc('images/' + k)); st.images[k] = d.exists ? (d.data().img || '') : ''; }
    }
  };
  const loadLogs = async id => {
    const q = await get(db.collection('logs').where('id', '==', String(id)));
    q.forEach(d => { st.logs.push(d.data()); st.logIds[d.id] = d.data().id; });
  };
  if (['login', 'save', 'submit', 'requestEdit', 'log'].includes(a)) {
    await loadStudent(req.id);
    if (a === 'login') await loadAnswers(req.id, true);
    if (a === 'save') await loadAnswers(req.id, false);
    if (a === 'log' && req.batchId) {
      const key = safeKey(String(req.id) + ':' + String(req.batchId));
      const d = await get(db.doc('batches/' + key));
      if (d.exists) st.seen[String(req.id) + ':' + String(req.batchId)] = true;
    }
  } else if (a === 'adminList') {
    (await get(db.collection('students'))).forEach(d => { st.students[d.data().id] = d.data(); });
    (await get(db.collection('answers'))).forEach(d => { st.answers[d.id] = d.data(); });
  } else if (a === 'adminDetail') {
    await loadStudent(req.id); await loadAnswers(req.id, true); await loadLogs(req.id);
  } else if (['adminResetPw', 'adminUnsubmit', 'adminResolveRequest'].includes(a)) {
    await loadStudent(req.id);
  } else if (a === 'adminAddStudents') {
    for (const x of (req.list || []).slice(0, 300)) await loadStudent(x.id);
  } else if (a === 'adminDeleteStudents') {
    for (const id of (req.ids || []).slice(0, 200)) { await loadStudent(id); await loadAnswers(id, false); await loadLogs(id); }
  }
  return st;
}

// core.js가 쓰는 저장소 (메모리에서 바로 답하고, 쓰기는 writes에 모아 둠)
function makeStore(st, writes, hashFn) {
  const copy = o => Object.assign({}, o);
  return {
    now,
    hash: hashFn,
    getStudent: id => st.students[String(id)] ? copy(st.students[String(id)]) : null,
    putStudent: s => { st.students[s.id] = copy(s); writes.push({ op: 'set', path: 'students/' + safeKey(s.id), data: copy(s) }); },
    setStudentFields: (id, f) => { if (!st.students[id]) return; Object.assign(st.students[id], f); writes.push({ op: 'merge', path: 'students/' + safeKey(id), data: copy(f) }); },
    listStudents: () => Object.values(st.students).map(copy),
    getAnswers: id => Object.keys(st.answers).filter(k => st.answers[k].id === String(id)).map(k => Object.assign(copy(st.answers[k]), { img: st.images[k] || '' })),
    getAnswerMeta: (id, slot) => { const a = st.answers[String(id) + '_' + Number(slot)]; return a ? copy(a) : null; },
    putAnswer: a => {
      const k = String(a.id) + '_' + Number(a.slot), old = st.answers[k] || {};
      const meta = copy(a); delete meta.img;
      if (a.img !== undefined) { meta.hasImg = a.img ? '1' : '0'; st.images[k] = a.img || ''; writes.push({ op: 'set', path: 'images/' + k, data: { img: a.img || '' } }); }
      else meta.hasImg = old.hasImg || '0';
      st.answers[k] = meta;
      writes.push({ op: 'set', path: 'answers/' + k, data: meta });
    },
    listAnswers: () => Object.values(st.answers).map(a => Object.assign(copy(a), { img: a.hasImg === '1' ? '1' : '' })),
    addLogs: rows => rows.forEach(r => writes.push({ op: 'add', path: 'logs', data: copy(r) })),
    getLogs: id => st.logs.filter(l => l.id === String(id)).map(copy),
    deleteStudent: id => {
      id = String(id);
      writes.push({ op: 'del', path: 'students/' + safeKey(id) });
      Object.keys(st.answers).filter(k => st.answers[k].id === id).forEach(k => {
        writes.push({ op: 'del', path: 'answers/' + k }); writes.push({ op: 'del', path: 'images/' + k }); delete st.answers[k];
      });
      Object.keys(st.logIds).filter(k => st.logIds[k] === id).forEach(k => writes.push({ op: 'del', path: 'logs/' + k }));
      delete st.students[id];
    },
    seen: key => {
      if (st.seen[key]) return true;
      st.seen[key] = true;
      writes.push({ op: 'set', path: 'batches/' + safeKey(key), data: { at: Date.now() } });
      return false;
    },
    getSetting: k => st.settings[k] === undefined ? '' : String(st.settings[k]),
    setSetting: (k, v) => { st.settings[k] = String(v); writes.push({ op: 'merge', path: 'config/settings', data: { [k]: String(v) } }); },
  };
}

function apply(w, target) {
  if (w.op === 'set') target.set(db.doc(w.path), w.data);
  else if (w.op === 'merge') target.set(db.doc(w.path), w.data, { merge: true });
  else if (w.op === 'del') target.delete(db.doc(w.path));
  else if (w.op === 'add') target.set(db.collection(w.path).doc(), w.data);
}

// 관리자 구글 로그인 : 구글이 확인한 메일이 config/settings의 adminEmails에 있으면 관리자
async function googleAdmin(req) {
  if (!req.idToken) return { ok: false };
  let t;
  try { t = await admin.auth().verifyIdToken(String(req.idToken)); } catch (e) { return { ok: false, error: '구글 로그인 만료, 다시 로그인 필요' }; }
  const d = await db.doc('config/settings').get();
  const allow = String((d.exists && d.data().adminEmails) || '').toLowerCase().split(/[,\s]+/).filter(Boolean);
  const email = String(t.email || '').toLowerCase();
  if (!t.email_verified || !allow.includes(email)) return { ok: false, error: `허용되지 않은 구글 계정 (${email})` };
  return { ok: true, email };
}

async function handle(req) {
  const g = await googleAdmin(req);
  if (req.idToken && !g.ok && String(req.action || '').startsWith('admin')) return { ok: false, error: g.error || '관리자 인증 필요' };
  const opts = { isAdmin: () => g.ok === true };
  const p = await pepper();
  const hashFn = s => crypto.createHash('sha256').update(p + ':' + s, 'utf8').digest('hex');
  const probe = makeServer(makeStore({ students: {}, answers: {}, images: {}, logs: [], settings: {}, seen: {}, logIds: {} }, [], hashFn), '');
  const write = probe.WRITE_ACTIONS.includes(req.action);

  // 학생 삭제는 문서가 많을 수 있어 트랜잭션 없이 나눠서 씀
  if (!write || req.action === 'adminDeleteStudents') {
    const st = await preload(req, ref => ref.get());
    const writes = [];
    const res = makeServer(makeStore(st, writes, hashFn), '', opts).handle(req);
    if (res.ok && req.action === 'adminLogin' && g.ok) res.email = g.email;
    for (let i = 0; i < writes.length; i += 400) {
      const batch = db.batch(); writes.slice(i, i + 400).forEach(w => apply(w, batch)); await batch.commit();
    }
    return res;
  }
  // 학생 쓰기 요청 : 트랜잭션 (같은 학생 요청이 겹치면 Firestore가 자동으로 다시 실행)
  return db.runTransaction(async tx => {
    const st = await preload(req, ref => tx.get(ref));
    const writes = [];
    const res = makeServer(makeStore(st, writes, hashFn), '', opts).handle(req);
    writes.forEach(w => apply(w, tx));
    return res;
  });
}

exports.api = onRequest({ region: 'asia-northeast3', memory: '512MiB', maxInstances: 20, concurrency: 80, timeoutSeconds: 60 }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method === 'GET') return res.json({ ok: true, message: '수행평가 서버 동작 중' });
  let body;
  try {
    const raw = req.rawBody ? req.rawBody.toString('utf8') : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
    body = JSON.parse(raw);
  } catch (e) { return res.json({ ok: false, error: '잘못된 요청' }); }
  try { res.json(await handle(body)); }
  catch (e) { console.error(e); res.json({ ok: false, error: '서버 오류, 다시 시도', busy: true }); }
});

// 개인 데이터 프로젝트 과제 (사이트 폴더 project/) : 수행평가와 저장 공간이 다름
const project = require('./project.js')({ db, now, pepper, googleAdmin });
exports.project = onRequest({ region: 'asia-northeast3', memory: '512MiB', maxInstances: 20, concurrency: 40, timeoutSeconds: 60 }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method === 'GET') return res.json({ ok: true, message: '과제 서버 동작 중' });
  let body;
  try { body = JSON.parse(req.rawBody.toString('utf8')); } catch (e) { return res.json({ ok: false, error: '잘못된 요청' }); }
  try { res.json(await project(body)); }
  catch (e) { console.error(e); res.json({ ok: false, error: '서버 오류, 다시 시도', busy: true }); }
});
