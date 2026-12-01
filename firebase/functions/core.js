// 자동 생성 : js/core.js 복사 (tools/build-exam.js)
// 서버 로직 (Apps Script와 브라우저 테스트 저장소가 같이 사용)
// store : getStudent, putStudent, listStudents, getAnswers, putAnswer, listAnswers, addLogs, getLogs, getSetting, setSetting, now, hash, deleteStudent
// 비밀번호는 'h:' + 해시로 저장 (store.hash가 비밀 값(pepper)을 섞어 SHA-256 계산). 교사도 원래 비밀번호를 알 수 없음
// opts.isAdmin(req) : 서버가 직접 확인한 관리자 (Firebase 서버의 구글 로그인). 요청 내용만으로는 켜지지 않음
function makeServer(store, defaultAdminPw, opts) {
  const hashPw = (id, pw) => 'h:' + store.hash(String(id) + ':' + String(pw));
  function checkPw(s, pw) {
    if (!s || !s.pw) return false;
    if (String(s.pw).indexOf('h:') === 0) return String(s.pw) === hashPw(s.id, pw);
    // 예전 방식(원문 저장)이면 맞을 때 해시로 바꿔 저장
    if (String(s.pw) !== String(pw)) return false;
    s.pw = hashPw(s.id, pw); store.putStudent(s);
    return true;
  }
  const publicStudent = s => { const c = Object.assign({}, s); c.hasPw = !!c.pw; delete c.pw; return c; };
  const LEAVE_KINDS = ['탭 이동', '창 이동'];
  const TEXT_KEYS = ['q', 'obs', 'ev', 'concl'];
  const err = msg => ({ ok: false, error: msg });
  // 평가 열림은 교사가 '평가 열기'를 눌렀을 때만 (설정이 없으면 닫힘 = 집에서 미리 못 함)
  const isLocked = () => String(store.getSetting('locked')) !== 'false';
  const adminPw = () => store.getSetting('adminPassword') || defaultAdminPw;

  function state(s) {
    return {
      ok: true,
      student: { id: s.id, name: s.name },
      answers: store.getAnswers(s.id),
      submittedAt: s.submittedAt || '',
      leaveCount: Number(s.leaveCount || 0),
      locked: isLocked(),
      request: { status: s.reqStatus || '', reason: s.reqReason || '', at: s.reqAt || '' },
    };
  }
  const logOne = (id, kind, detail) => store.addLogs([{ time: store.now(), id, kind, detail: String(detail || '').slice(0, 200) }]);
  function auth(req) {
    const s = store.getStudent(String(req.id || ''));
    return checkPw(s, req.pw) ? s : null;
  }
  // 시트 칸에 앞뒤 공백이 들어가도 맞게 비교
  function checkAdmin(req) {
    if (opts && opts.isAdmin && opts.isAdmin(req) === true) return true;
    const p = String(adminPw() || '').trim(); return p !== '' && String(req.adminPw || '').trim() === p; }

  const H = {
    login(req) {
      const id = String(req.id || '').trim(), name = String(req.name || '').trim(), pw = String(req.pw || '').trim();
      if (!/^\d{5}$/.test(id)) return err('학번은 숫자 5자리');
      if (!name) return err('이름 입력 필요');
      if (!/^\d{4}$/.test(pw)) return err('비밀번호는 숫자 4자리');
      let s = store.getStudent(id);
      if (!s) { s = { id, name, pw: '', firstAt: '', lastAt: '', submittedAt: '', leaveCount: 0 }; }
      else if (s.name !== name) return err('학번과 이름이 명단과 다름');
      const hadPw = !!s.pw;
      if (!s.pw) {
        // 비밀번호 설정 전에는 아무것도 쓰지 않음 (학생 행은 비밀번호를 정할 때 한 번에 만듦)
        if (!req.pwConfirm) return { ok: true, needSetup: true };
        if (String(req.pwConfirm) !== pw) return err('두 비밀번호가 다름');
        s.pw = hashPw(id, pw);
      } else if (!checkPw(s, pw)) return err('비밀번호가 다름 (잊었으면 선생님께 초기화 요청)');
      const now = store.now();
      if (!s.firstAt) s.firstAt = now;
      s.lastAt = now;
      // 비밀번호가 이미 있던 학생은 접속 시간 칸만 씀 (다른 요청이 바꾼 이탈 횟수 등을 덮어쓰지 않게)
      if (hadPw && store.setStudentFields) store.setStudentFields(id, { firstAt: s.firstAt, lastAt: s.lastAt });
      else store.putStudent(s);
      return state(s);
    },
    save(req) {
      const s = auth(req); if (!s) return err('로그인 정보 오류, 다시 로그인 필요');
      if (isLocked()) return err('평가가 닫혀 저장 불가');
      if (s.submittedAt) return err('제출 후 수정 불가');
      const slot = Number(req.slot);
      // 본 평가 화면은 1~3만 씀, 연습 사이트는 최대 8개
      if (!(Number.isInteger(slot) && slot >= 1 && slot <= 8)) return err('잘못된 번호');
      const a = req.answer || {};
      // 그림 칸은 읽지 않음 (무거움). 그림을 안 바꾼 저장은 그림 칸을 그대로 둠
      const old = (store.getAnswerMeta ? store.getAnswerMeta(s.id, slot) : store.getAnswers(s.id).find(x => Number(x.slot) === slot)) || {};
      // 저장 번호 : 늦게 도착한 예전 저장이 새 저장을 덮어쓰지 않게 함
      const rev = Number(req.rev) || 0;
      if (rev && Number(old.rev || 0) >= rev) return { ok: true, updatedAt: old.updatedAt || store.now(), stale: true };
      const row = { id: s.id, slot, data: a.data || '', type: a.type || '', x: a.x || '', y: a.y || '', plotType: a.plotType || '',
        q: a.q || '', obs: a.obs || '', ev: a.ev || '', concl: a.concl || '', updatedAt: store.now(), rev: rev ? String(rev) : String(old.rev || '') };
      if (a.img !== undefined) row.img = a.img || '';
      if (String(row.img || '').length > 49000) return err('그래프 그림이 너무 큼, 그래프 크기를 줄이고 다시 가져오기');
      store.putAnswer(row);
      return { ok: true, updatedAt: row.updatedAt, rev: row.rev };
    },
    submit(req) {
      const s = auth(req); if (!s) return err('로그인 정보 오류, 다시 로그인 필요');
      if (isLocked()) return err('평가가 닫혀 제출 불가');
      if (s.submittedAt) return { ok: true, submittedAt: s.submittedAt };
      // 미완성이어도 제출 가능 (완성 개수는 관리 화면에서 확인)
      s.submittedAt = store.now();
      s.reqStatus = ''; s.reqReason = ''; s.reqAt = ''; // 다시 제출하면 다음 수정 요청 가능
      store.putStudent(s);
      return { ok: true, submittedAt: s.submittedAt };
    },
    // 제출한 학생만 수정 요청 (교사가 승인하면 다시 작성 가능)
    requestEdit(req) {
      const s = auth(req); if (!s) return err('로그인 정보 오류, 다시 로그인 필요');
      if (!s.submittedAt) return err('제출한 경우만 수정 요청 가능');
      if (s.reqStatus === '대기') return { ok: true, request: { status: s.reqStatus, reason: s.reqReason, at: s.reqAt } };
      const reason = String(req.reason || '').trim().slice(0, 300);
      if (!reason) return err('수정하려는 이유 입력 필요');
      s.reqStatus = '대기'; s.reqReason = reason; s.reqAt = store.now();
      store.putStudent(s);
      logOne(s.id, '수정 요청', reason);
      return { ok: true, request: { status: s.reqStatus, reason: s.reqReason, at: s.reqAt } };
    },
    log(req) {
      const s = auth(req); if (!s) return err('로그인 정보 오류');
      // 응답이 끊겨 같은 묶음을 다시 보낸 경우 두 번 세지 않음
      if (req.batchId && store.seen && store.seen(String(s.id) + ':' + String(req.batchId))) return { ok: true, leaveCount: Number(s.leaveCount || 0), dup: true };
      const events = (req.events || []).slice(0, 50);
      const add = events.filter(e => LEAVE_KINDS.includes(e.kind)).length;
      store.addLogs(events.map(e => ({ time: String(e.time || store.now()), id: s.id, kind: String(e.kind || ''), detail: String(e.detail || '').slice(0, 200) })));
      if (add) { s.leaveCount = Number(s.leaveCount || 0) + add; store.putStudent(s); }
      return { ok: true, leaveCount: Number(s.leaveCount || 0) };
    },
    adminLogin(req) { return checkAdmin(req) ? { ok: true } : err('관리자 비밀번호가 다름'); },
    adminList(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      const answers = store.listAnswers().map(a => { const c = Object.assign({}, a); c.hasImg = !!c.img; delete c.img; return c; });
      return { ok: true, locked: isLocked(), students: store.listStudents().map(publicStudent), answers };
    },
    adminDetail(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      const s = store.getStudent(String(req.id)); if (!s) return err('학생 없음');
      const logs = store.getLogs(s.id).sort((a, b) => String(a.time).localeCompare(String(b.time)));
      return { ok: true, student: publicStudent(s), answers: store.getAnswers(s.id), logs };
    },
    adminResetPw(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      const s = store.getStudent(String(req.id)); if (!s) return err('학생 없음');
      // 임의의 숫자 4자리로 초기화, 이 응답에서만 교사에게 한 번 보여 줌
      const tempPw = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
      s.pw = hashPw(s.id, tempPw); store.putStudent(s);
      return { ok: true, tempPw };
    },
    adminUnsubmit(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      const s = store.getStudent(String(req.id)); if (!s) return err('학생 없음');
      s.submittedAt = ''; s.reqStatus = ''; store.putStudent(s); logOne(s.id, '제출 취소', '교사'); return { ok: true };
    },
    // 수정 요청 승인(제출 취소, 다시 작성 가능) 또는 거절
    adminResolveRequest(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      const s = store.getStudent(String(req.id)); if (!s) return err('학생 없음');
      if (s.reqStatus !== '대기') return err('대기 중인 수정 요청 없음');
      if (req.accept) { s.submittedAt = ''; s.reqStatus = '승인'; }
      else s.reqStatus = '거절';
      store.putStudent(s);
      logOne(s.id, req.accept ? '수정 요청 승인' : '수정 요청 거절', s.reqReason);
      return { ok: true, status: s.reqStatus };
    },
    adminSetLock(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      store.setSetting('locked', req.locked ? 'true' : 'false'); return { ok: true, locked: !!req.locked };
    },
    // 학생 삭제 : 계정, 답안, 기록 모두 지움 (되돌릴 수 없음)
    adminDeleteStudents(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      const ids = (req.ids || []).map(String).filter(id => store.getStudent(id));
      ids.forEach(id => store.deleteStudent(id));
      return { ok: true, deleted: ids.length };
    },
    adminAddStudents(req) {
      if (!checkAdmin(req)) return err('관리자 인증 필요');
      let added = 0, skipped = 0;
      (req.list || []).forEach(x => {
        const id = String(x.id || '').trim(), name = String(x.name || '').trim();
        if (!/^\d{5}$/.test(id) || !name || store.getStudent(id)) { skipped++; return; }
        store.putStudent({ id, name, pw: '', firstAt: '', lastAt: '', submittedAt: '', leaveCount: 0 }); added++;
      });
      return { ok: true, added, skipped };
    },
  };
  return {
    WRITE_ACTIONS: ['login', 'save', 'submit', 'log', 'adminResetPw', 'adminUnsubmit', 'adminSetLock', 'adminAddStudents', 'adminDeleteStudents', 'requestEdit', 'adminResolveRequest'],
    handle(req) {
      const fn = H[req && req.action];
      if (!fn) return err('알 수 없는 요청');
      try { return fn(req); } catch (e) { return err('서버 오류 : ' + (e && e.message || e)); }
    },
  };
}

module.exports = { makeServer };
