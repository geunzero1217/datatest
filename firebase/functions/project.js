// 개인 데이터 프로젝트 과제 서버 (사이트 폴더 project/). 수행평가(students, answers 등)와 컬렉션을 따로 씀
// 저장 구조
//   pj_students/{학번}       { id, name, pw(해시), firstAt, lastAt, submittedAt, fails, lockUntil, parts: { data, v1, v2, v3 } }
//   pj_images/{학번}_{칸}    { img, thumb } (JPEG data URL)
//   pj_config/settings      { locked } ('true'일 때만 마감, 없으면 열림)
// 관리자 비밀번호와 구글 허용 메일은 수행평가와 같은 config/settings를 씀
const crypto = require('crypto');

const PARTS = ['data', 'v1', 'v2', 'v3'];
const DATA_TEXT = ['topic', 'src', 'srcName', 'srcUrl', 'why', 'how', 'prep'], DATA_TAGS = ['whyTag', 'prepTag'];
const VIZ_TEXT = ['type', 'q', 'obs', 'ev', 'concl'];
const MAX_TEXT = 4000, MAX_IMG = 900000, MAX_THUMB = 80000;
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const err = (error, more) => Object.assign({ ok: false, error }, more);

module.exports = function makeProject({ db, now, pepper, googleAdmin }) {
  const stuRef = id => db.doc('pj_students/' + id), imgRef = (id, p) => db.doc(`pj_images/${id}_${p}`), cfgRef = db.doc('pj_config/settings');
  const isId = id => /^\d{5}$/.test(id);
  const hmac = async s => crypto.createHmac('sha256', await pepper()).update(s, 'utf8').digest('hex');
  const hashPw = (id, pw) => hmac(`pj-pw:${id}:${pw}`);
  // 비밀번호가 바뀌면(초기화) 예전 로그인은 자동으로 풀림
  const tokenOf = s => hmac(`pj-token:${s.id}:${s.pw}`);
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const locked = d => d.exists && String(d.data().locked) === 'true';

  async function auth(req, get) {
    const id = String(req.id || '');
    if (!isId(id)) return null;
    const d = await get(stuRef(id));
    if (!d.exists || !d.data().pw || !same(await tokenOf(d.data()), req.token || '')) return null;
    return d.data();
  }
  const NO_AUTH = () => err('다시 로그인 필요', { auth: true });

  async function images(id, parts) {
    const out = {};
    await Promise.all(PARTS.filter(p => parts && parts[p] && parts[p].hasImg).map(async p => { const d = await imgRef(id, p).get(); out[p] = d.exists ? d.data().img || '' : ''; }));
    return out;
  }
  async function state(s) {
    const [cfg, imgs, token] = await Promise.all([cfgRef.get(), images(s.id, s.parts), tokenOf(s)]);
    return { ok: true, id: s.id, name: s.name, token, parts: s.parts || {}, images: imgs, submittedAt: s.submittedAt || '', locked: locked(cfg) };
  }
  // 정해진 칸만, 정해진 길이까지만 저장
  function clean(part, b) {
    const o = {}; b = b || {};
    (part === 'data' ? DATA_TEXT : VIZ_TEXT).forEach(k => { o[k] = String(b[k] == null ? '' : b[k]).slice(0, MAX_TEXT); });
    if (part === 'data') DATA_TAGS.forEach(k => { o[k] = (Array.isArray(b[k]) ? b[k] : []).slice(0, 10).map(x => String(x).slice(0, 40)); });
    return o;
  }

  const student = {
    async login(req) {
      const id = String(req.id || '').trim(), name = String(req.name || '').replace(/\s+/g, ''), pw = String(req.pw || '').trim();
      if (!isId(id)) return err('학번은 숫자 5자리');
      if (!name || name.length > 20) return err('이름 입력 필요');
      if (!/^\d{4}$/.test(pw)) return err('비밀번호는 숫자 4자리');
      const hash = await hashPw(id, pw);
      const r = await db.runTransaction(async tx => {
        const d = await tx.get(stuRef(id)), s = d.exists ? d.data() : null;
        if (!s || !s.pw) {
          if (s && s.name !== name) return err('학번과 이름이 맞지 않음, 선생님께 문의');
          if (!req.pwConfirm) return { ok: true, needSetup: true };
          if (String(req.pwConfirm) !== pw) return err('두 비밀번호가 다름');
          const n = Object.assign({ id, name, submittedAt: '', parts: {} }, s, { pw: hash, firstAt: (s && s.firstAt) || now(), lastAt: now(), fails: 0, lockUntil: 0 });
          tx.set(stuRef(id), n);
          return { ok: true, s: n };
        }
        // 숫자 4자리라서 계속 넣어 보는 것을 막음 : 10번 틀리면 5분 잠금
        if (Number(s.lockUntil || 0) > Date.now()) return err('여러 번 틀려 잠김, 5분 뒤 다시 시도');
        if (!same(s.pw, hash) || s.name !== name) {
          const fails = Number(s.fails || 0) + 1;
          tx.set(stuRef(id), Object.assign({}, s, fails >= 10 ? { fails: 0, lockUntil: Date.now() + 300000 } : { fails }));
          return err(s.name !== name ? '학번과 이름이 맞지 않음, 선생님께 문의' : '비밀번호가 다름, 잊었으면 선생님께 초기화 요청');
        }
        const n = Object.assign({}, s, { fails: 0, lockUntil: 0, lastAt: now() });
        tx.set(stuRef(id), n);
        return { ok: true, s: n };
      });
      return r.s ? state(r.s) : r;
    },
    async state(req) { const s = await auth(req, r => r.get()); return s ? state(s) : NO_AUTH(); },
    // rev : 저장 번호, cid : 작성 중인 창, base : 이 창이 마지막으로 알고 있는 저장 번호
    async save(req) {
      const part = String(req.part), rev = Number(req.rev) || 0, base = Number(req.base) || 0, cid = String(req.cid || '').slice(0, 40);
      if (!PARTS.includes(part) || !rev || !cid) return err('잘못된 요청');
      const hasNewImg = part !== 'data' && req.img !== undefined, img = String(req.img || ''), thumb = String(req.thumb || '');
      if (hasNewImg && img && (img.length > MAX_IMG || !JPEG.test(img))) return err('그림 저장 불가, 다른 그림으로 다시 올리기');
      const r = await db.runTransaction(async tx => {
        const s = await auth(req, x => tx.get(x)); if (!s) return NO_AUTH();
        const cfg = await tx.get(cfgRef);
        if (locked(cfg)) return err('마감되어 저장 불가', { locked: true });
        if (s.submittedAt) return err('이미 제출함', { submittedAt: s.submittedAt });
        const old = (s.parts || {})[part] || {};
        if (old.cid === cid) { if (Number(old.rev) >= rev) return { ok: true, updatedAt: old.updatedAt }; } // 늦게 도착한 예전 저장
        else if (old.rev && Number(old.rev) !== base) return err('다른 기기에서 저장한 내용 있음', { conflict: true, body: old }); // 다른 기기 내용을 덮어쓰지 않음
        const p = Object.assign(clean(part, req.body), { rev, cid, updatedAt: now() });
        if (part !== 'data') p.hasImg = hasNewImg ? !!img : !!old.hasImg;
        tx.set(stuRef(s.id), Object.assign({}, s, { parts: Object.assign({}, s.parts, { [part]: p }), lastAt: p.updatedAt }));
        if (hasNewImg) tx.set(imgRef(s.id, part), { img, thumb: thumb.length <= MAX_THUMB && JPEG.test(thumb) ? thumb : '' });
        return { ok: true, updatedAt: p.updatedAt };
      });
      if (r.conflict && r.body.hasImg) { const d = await imgRef(String(req.id), part).get(); r.img = d.exists ? d.data().img : ''; }
      return r;
    },
    async submit(req) { return mark(req, now()); },
    async reopen(req) { return mark(req, ''); }, // 마감 전에는 학생이 제출을 취소하고 고칠 수 있음
  };
  const mark = (req, at) => db.runTransaction(async tx => {
    const s = await auth(req, x => tx.get(x)); if (!s) return NO_AUTH();
    if (locked(await tx.get(cfgRef))) return err('마감되어 변경 불가', { locked: true });
    const submittedAt = at && s.submittedAt ? s.submittedAt : at;
    tx.set(stuRef(s.id), Object.assign({}, s, { submittedAt }));
    return { ok: true, submittedAt };
  });

  const pub = s => { const c = Object.assign({}, s, { hasPw: !!s.pw }); delete c.pw; delete c.fails; delete c.lockUntil; return c; };
  const ids = (req, max) => (Array.isArray(req.ids) ? req.ids : []).map(String).filter(isId).slice(0, max);
  const edit = (req, fn) => db.runTransaction(async tx => {
    const id = String(req.id || ''); if (!isId(id)) return err('학생 없음');
    const d = await tx.get(stuRef(id)); if (!d.exists) return err('학생 없음');
    const { set, res } = await fn(d.data());
    if (set) tx.set(stuRef(id), Object.assign({}, d.data(), set));
    return res;
  });
  const teacher = {
    async adminLogin() { return { ok: true }; },
    async adminList() {
      const [cfg, q] = await Promise.all([cfgRef.get(), db.collection('pj_students').get()]);
      const students = []; q.forEach(d => students.push(pub(d.data())));
      return { ok: true, locked: locked(cfg), students };
    },
    async adminThumbs(req) {
      const out = {}, refs = [];
      ids(req, 40).forEach(id => PARTS.slice(1).forEach(p => refs.push(imgRef(id, p))));
      if (refs.length) (await db.getAll(...refs, { fieldMask: ['thumb'] })).forEach(d => { if (d.exists) out[d.id] = d.data().thumb || ''; });
      return { ok: true, thumbs: out };
    },
    // 학생 여러 명의 전체 내용과 그림 (답안 보기, PDF 만들기)
    async adminFull(req) {
      const list = await Promise.all(ids(req, 8).map(async id => { const d = await stuRef(id).get(); if (!d.exists) return null; return Object.assign(pub(d.data()), { images: await images(id, d.data().parts) }); }));
      return { ok: true, students: list.filter(Boolean) };
    },
    async adminSetLock(req) { await cfgRef.set({ locked: req.locked ? 'true' : 'false' }, { merge: true }); return { ok: true, locked: !!req.locked }; },
    async adminResetPw(req) {
      const tempPw = String(crypto.randomInt(10000)).padStart(4, '0');
      return edit(req, async s => ({ set: { pw: await hashPw(s.id, tempPw), fails: 0, lockUntil: 0 }, res: { ok: true, tempPw } }));
    },
    async adminRename(req) {
      const name = String(req.name || '').replace(/\s+/g, '').slice(0, 20); if (!name) return err('이름 입력 필요');
      return edit(req, async () => ({ set: { name }, res: { ok: true } }));
    },
    async adminUnsubmit(req) { return edit(req, async () => ({ set: { submittedAt: '' }, res: { ok: true } })); },
    async adminDelete(req) {
      const list = ids(req, 100), batch = db.batch();
      list.forEach(id => { batch.delete(stuRef(id)); PARTS.slice(1).forEach(p => batch.delete(imgRef(id, p))); });
      await batch.commit();
      return { ok: true, deleted: list.length };
    },
  };

  return async function handle(req) {
    const a = String((req && req.action) || ''), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    if (own(student, a)) return student[a](req);
    if (!own(teacher, a)) return err('알 수 없는 요청');
    if (req.idToken) { const g = await googleAdmin(req); if (!g.ok) return err(g.error || '관리자 인증 필요', { auth: true }); }
    else {
      const d = await db.doc('config/settings').get(), p = String((d.exists && d.data().adminPassword) || '').trim();
      if (!p || !same(p, String(req.adminPw || '').trim())) return err('관리자 비밀번호가 다름', { auth: true });
    }
    return teacher[a](req);
  };
};
