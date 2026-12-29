// 과제 사이트 공통 (학생 화면, 관리 화면)
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const has = v => !!String(v || '').trim();

const API = {
  // localhost에서는 test/server.js의 메모리 서버 사용 (실제 데이터와 무관, 관리자 비밀번호 1234)
  isLocal: ['localhost', '127.0.0.1'].includes(location.hostname),
  // 응답이 없거나 서버가 바쁘면 다시 보냄. once : 다시 보내면 안 되는 요청
  async call(action, data = {}, onRetry, once) {
    const url = API.isLocal ? '/local-project' : 'https://asia-northeast3-datatest-exam-1217.cloudfunctions.net/project';
    let last = null;
    for (let i = 0; i < (once ? 1 : 3); i++) {
      if (i) { if (onRetry) onRetry(i); await new Promise(r => setTimeout(r, 800 * i + Math.random() * 1200)); }
      const c = new AbortController(), t = setTimeout(() => c.abort(), 30000);
      try {
        const res = await fetch(url, { method: 'POST', body: JSON.stringify(Object.assign({ action }, data)), signal: c.signal, cache: 'no-store' });
        const j = JSON.parse(await res.text());
        if (!j.busy) return j;
        last = j;
      } catch (e) {} finally { clearTimeout(t); }
    }
    return last || { ok: false, error: '서버 응답 없음, 잠시 뒤 다시 시도', network: true };
  },
};

let toastT = null;
function toast(m, ms = 2600) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
let cfWait = Promise.resolve();
function confirmBox(title, text, yes, no) {
  const p = cfWait.then(() => new Promise(resolve => {
    $('cf-title').textContent = title; $('cf-text').textContent = text; $('cf-yes').textContent = yes; $('cf-no').textContent = no || ''; $('cf-no').hidden = !no;
    $('ov-confirm').classList.add('on'); $('cf-yes').focus();
    const done = v => { $('ov-confirm').classList.remove('on'); resolve(v); };
    $('cf-yes').onclick = () => done(true); $('cf-no').onclick = () => done(false);
  }));
  cfWait = p; return p;
}

// 빠진 항목 (학생 화면 진행 표시, 관리 화면 진행 표시)
const VIZ = [1, 2, 3], TOTAL = { data: 5, viz: 2 + TEXT_FIELDS.length };
function missingData(d) {
  const m = []; d = d || {};
  if (!has(d.topic)) m.push('주제');
  if (!d.src || !has(d.srcName) || (d.src !== '직접 조사' && !has(d.srcUrl))) m.push('출처');
  if (!(d.whyTag || []).length || !has(d.why)) m.push('수집한 이유');
  if (!has(d.how)) m.push('수집한 방법');
  if (!(d.prepTag || []).length || !has(d.prep)) m.push('전처리');
  return m;
}
function missingViz(v, hasImg) {
  const m = []; v = v || {};
  if (!hasImg) m.push('그림');
  if (!v.type) m.push('그래프 종류');
  TEXT_FIELDS.forEach(f => { if (!has(v[f.key])) m.push(f.label); });
  return m;
}

// 그림을 줄여 JPEG로 (긴 쪽 max, 품질 q)
async function shrink(src, max, q) {
  const im = new Image(); im.src = src; await im.decode();
  let out = '';
  for (let i = 0; i < 8; i++) {
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    out = c.toDataURL('image/jpeg', q);
    if (out.length < 680000) break;
    max *= 0.85; q -= 0.05;
  }
  return out;
}
