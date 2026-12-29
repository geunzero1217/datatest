// 과제 사이트 로컬 테스트 서버 : 실제 서버 코드(firebase/functions/project.js)를 메모리 저장소로 실행
// 서버를 끄면 내용이 사라짐. 관리자 비밀번호 1234
const copy = o => JSON.parse(JSON.stringify(o));
const mem = { 'config/settings': { adminPassword: '1234' } };
const snap = p => { const v = mem[p] && copy(mem[p]); return { id: p.split('/').pop(), exists: !!v, data: () => v }; };
const put = (p, d, o) => { mem[p] = Object.assign(o && o.merge ? mem[p] || {} : {}, copy(d)); };
const doc = p => ({ path: p, get: async () => snap(p), set: async (d, o) => put(p, d, o) });
const writer = () => { const ops = []; return { get: r => r.get(), set: (r, d, o) => { ops.push(() => put(r.path, d, o)); }, delete: r => { ops.push(() => { delete mem[r.path]; }); }, commit: async () => ops.forEach(f => f()) }; };
let queue = Promise.resolve();
const db = {
  doc, batch: writer,
  collection: c => ({ get: async () => Object.keys(mem).filter(k => k.startsWith(c + '/')).map(snap) }),
  getAll: async (...a) => a.filter(r => r.path).map(r => snap(r.path)),
  runTransaction: fn => { const p = queue.then(async () => { const w = writer(), r = await fn(w); await w.commit(); return r; }); queue = p.catch(() => {}); return p; },
};
const now = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
module.exports = require('../firebase/functions/project.js')({ db, now, pepper: async () => 'local-test', googleAdmin: async () => ({ ok: false }) });
