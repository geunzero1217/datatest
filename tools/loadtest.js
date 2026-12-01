// 가상 학생 여러 명으로 서버 동시 사용 시험
// 실행 : node tools/loadtest.js <서버주소> [학생 수=25] [분=4]
// - 모두 동시에 처음 로그인(비밀번호 설정)
// - 30초마다 해석 저장 (내용이 계속 늘어남), 시각화마다 한 번씩 그래프 그림(약 4만 자) 저장
// - 20초마다 이탈 기록 묶음 전송
// - 끝나면 다시 로그인해서 마지막으로 저장한 내용이 그대로 있는지 확인
// 학번은 98001부터 (끝난 뒤 관리 화면에서 삭제)
const URL_ = process.argv[2];
const N = Number(process.argv[3] || 25), MIN = Number(process.argv[4] || 4);
if (!URL_) { console.log('사용법 : node tools/loadtest.js <서버주소> [학생 수] [분]'); process.exit(1); }

const stats = {};
async function call(kind, body, timeout = 30000) {
  const t0 = Date.now();
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeout);
  let r;
  try {
    const res = await fetch(URL_, { method: 'POST', body: JSON.stringify(body), signal: ctrl.signal, redirect: 'follow' });
    const text = await res.text();
    try { r = JSON.parse(text); } catch (e) { r = { ok: false, error: 'JSON 아님 : ' + text.slice(0, 80) }; }
  } catch (e) { r = { ok: false, error: e.name === 'AbortError' ? '시간 초과' : e.message }; }
  clearTimeout(timer);
  const ms = Date.now() - t0;
  const s = stats[kind] = stats[kind] || { n: 0, fail: 0, ms: [], errors: {} };
  s.n++; s.ms.push(ms);
  if (!r.ok) { s.fail++; s.errors[r.error] = (s.errors[r.error] || 0) + 1; }
  return r;
}
// 실패하면 사이트처럼 다시 시도 (최대 3번)
async function callRetry(kind, body) {
  let r;
  for (let i = 0; i < 3; i++) { r = await call(kind, body); if (r.ok) return r; await sleep(1000 + Math.random() * 2000); }
  return r;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fakeImg = n => 'data:image/jpeg;base64,' + 'A'.repeat(38000 + n);

async function student(i) {
  const id = String(98000 + i), name = '시험' + i, pw = String(1000 + i);
  await sleep(Math.random() * 3000); // 수업 시작 3초 안에 모두 접속
  let r = await callRetry('로그인(처음)', { action: 'login', id, name, pw });
  if (r.ok && r.needSetup) r = await callRetry('로그인(비번 설정)', { action: 'login', id, name, pw, pwConfirm: pw });
  if (!r.ok) return { id, loginFail: r.error };
  const last = {};
  const end = Date.now() + MIN * 60000;
  let k = 0, rev = Date.now();
  let nextLog = Date.now() + 20000 * Math.random();
  while (Date.now() < end) {
    const slot = (k % 3) + 1; k++;
    const text = '근거 '.repeat(5 + k);
    const answer = { data: 'penguins', type: ['막대그래프', '상자그림', '산점도'][slot - 1], q: '질문' + k, obs: '관찰' + k, ev: text, concl: '결론' + k };
    if (k <= 3) answer.img = fakeImg(i);
    rev = Math.max(Date.now(), rev + 1);
    const s = await callRetry(answer.img ? '저장(그림)' : '저장(글)', { action: 'save', id, pw, slot, answer, rev });
    if (s.ok) last[slot] = answer.concl;
    if (Date.now() > nextLog) {
      await callRetry('기록', { action: 'log', id, pw, batchId: id + '-' + k, events: [{ time: '', kind: '전체 화면 해제', detail: '시험' }] });
      nextLog = Date.now() + 20000;
    }
    await sleep(25000 + Math.random() * 10000);
  }
  const f = await callRetry('로그인(확인)', { action: 'login', id, name, pw });
  const lost = Object.keys(last).filter(sl => !(f.answers || []).some(a => String(a.slot) === sl && a.concl === last[sl]));
  return { id, lost };
}

(async () => {
  console.log(`학생 ${N}명, ${MIN}분 시험 시작 : ${URL_}`);
  const t0 = Date.now();
  const res = await Promise.all(Array.from({ length: N }, (_, i) => student(i + 1)));
  console.log(`\n끝 (${Math.round((Date.now() - t0) / 1000)}초)`);
  for (const [k, s] of Object.entries(stats)) {
    const ms = s.ms.sort((a, b) => a - b), p = q => (ms[Math.min(ms.length - 1, Math.floor(ms.length * q))] / 1000).toFixed(1);
    console.log(`${k.padEnd(12)} 요청 ${s.n}  실패 ${s.fail}  보통 ${p(0.5)}초  느린 쪽(95%) ${p(0.95)}초  최대 ${p(1)}초`, Object.keys(s.errors).length ? JSON.stringify(s.errors) : '');
  }
  const loginFail = res.filter(r => r.loginFail), lost = res.filter(r => r.lost && r.lost.length);
  console.log(`\n로그인 끝내 실패 : ${loginFail.length}명`, loginFail.map(r => r.id + ' ' + r.loginFail).join(', '));
  console.log(`마지막 저장 내용이 서버와 다름 : ${lost.length}명`, lost.map(r => r.id + ' 시각화 ' + r.lost.join(',')).join(' / '));
})();
