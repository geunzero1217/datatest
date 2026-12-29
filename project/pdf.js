// 학생 결과물 PDF 만들기 (글자는 글자 그대로 들어가서 클로드가 정확히 읽을 수 있음)
const PDF_FONT = 'https://cdn.jsdelivr.net/gh/google/fonts@1c96438dec81b2b5078557d91315e31fb29b9462/ofl/nanumgothic/NanumGothic-';
let pdfReady = null;
function loadPdf() {
  if (!pdfReady) pdfReady = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfmake@0.2.10/build/pdfmake.min.js';
    s.onload = () => { pdfMake.fonts = { Nanum: { normal: PDF_FONT + 'Regular.ttf', bold: PDF_FONT + 'Bold.ttf' } }; ok(); };
    s.onerror = () => { pdfReady = null; no(new Error('PDF 도구를 불러오지 못함')); };
    document.head.appendChild(s);
  });
  return pdfReady;
}
const NONE = '(미작성)';
const orNone = v => has(v) ? String(v) : NONE;

function studentPages(s, noName, first) {
  const d = (s.parts || {}).data || {}, W = 515;
  const line = (k, v) => [{ text: k, color: '#4E5968', noWrap: true }, { text: orNone(v) }];
  const tag = (t, v) => ((t || []).length ? `[${t.join(', ')}] ` : '') + orNone(v);
  const out = [
    { text: noName ? s.id : `${s.id} ${s.name}`, fontSize: 18, bold: true, pageBreak: first ? undefined : 'before' },
    { text: s.submittedAt ? `제출 ${s.submittedAt.slice(0, 16)}` : '미제출 (작성 중)', color: '#4E5968', margin: [0, 2, 0, 10] },
    { text: '데이터 수집', style: 'h' },
    { table: { widths: [70, '*'], body: [line('주제', d.topic), line('출처', [d.src, d.srcName].filter(has).join(', ')), line('데이터 주소', d.srcUrl), line('수집한 이유', tag(d.whyTag, d.why)), line('수집한 방법', d.how), line('전처리', tag(d.prepTag, d.prep))] },
      layout: { hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => '#E5E8EB', paddingTop: () => 5, paddingBottom: () => 5 } },
  ];
  VIZ.forEach(n => {
    const v = (s.parts || {})['v' + n] || {}, img = (s.images || {})['v' + n];
    const texts = TEXT_FIELDS.map(f => ({ text: [{ text: f.label + '  ', bold: true, color: '#1B64DA' }, orNone(v[f.key])], margin: [0, 0, 0, 6] }));
    const pic = img ? { image: img, fit: [290, 230] } : { text: '(그림 없음)', color: '#8B95A1' };
    const len = TEXT_FIELDS.reduce((a, f) => a + String(v[f.key] || '').length, 0);
    out.push({ stack: [{ text: `시각화 ${n} : ${v.type || '그래프 종류 미선택'}`, style: 'h' }, { columns: [{ width: 290, stack: [pic] }, { width: W - 305, stack: texts }], columnGap: 15 }], unbreakable: len < 900, pageBreak: len < 900 ? undefined : 'before' });
  });
  return out;
}
async function makePdf(students, noName, fileName) {
  await loadPdf();
  // 클로드에 올리기 좋게 그림을 가볍게 줄임
  for (const s of students) for (const k of Object.keys(s.images || {})) if (s.images[k]) s.images[k] = await shrink(s.images[k], 1200, 0.82).catch(() => '');
  const doc = {
    info: { title: fileName }, pageSize: 'A4', pageMargins: [40, 40, 40, 40],
    content: students.flatMap((s, i) => studentPages(s, noName, i === 0)),
    footer: (p, all) => ({ text: `${p} / ${all}`, alignment: 'center', fontSize: 8, color: '#8B95A1' }),
    styles: { h: { fontSize: 13, bold: true, margin: [0, 14, 0, 6] } },
    defaultStyle: { font: 'Nanum', fontSize: 10, lineHeight: 1.35 },
  };
  return new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('PDF 만들기가 끝나지 않음')), 180000);
    try { pdfMake.createPdf(doc).getBlob(b => { clearTimeout(t); ok(b); }); } catch (e) { clearTimeout(t); no(e); }
  });
}
function saveFile(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
