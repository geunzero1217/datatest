// 1~4반용 Firebase 사이트(exam/)와 서버 코드 만들기
// - exam/index.html, exam/admin.html : 본 사이트 HTML로 생성 (css, js는 같이 씀, exam/config.js로 서버 주소만 바꿈)
// - exam/data/ : 본 평가 데이터 복사
// - firebase/functions/core.js : js/core.js 복사 (서버 로직 공유)
// 실행 : node tools/build-exam.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'exam');
fs.mkdirSync(path.join(out, 'data'), { recursive: true });

function build(name, titles, suffix) {
  let t = fs.readFileSync(path.join(root, name), 'utf8');
  t = t.replace(/href="css\//g, 'href="../css/').replace(/src="js\//g, 'src="../js/');
  t = t.replace('<script src="../js/config.js"></script>', '<script src="../js/config.js"></script>\n<script src="config.js"></script>');
  for (const s of titles) t = t.split(s).join(s.replace(/(<\/title>|<\/h1>)$/, suffix + '$1'));
  t = '<!-- 자동 생성 파일 : tools/build-exam.js 로 다시 만들기, 직접 고치지 말 것 -->\n' + t;
  fs.writeFileSync(path.join(out, name), t);
  console.log('exam/' + name);
}
build('index.html', [], '');
build('admin.html', ['<title>수행평가 관리</title>', '수행평가 관리</h1>'], ' (1~4반)');

for (const f of fs.readdirSync(path.join(root, 'data'))) if (f.endsWith('.csv')) fs.copyFileSync(path.join(root, 'data', f), path.join(out, 'data', f));
console.log('exam/data/*.csv');

const core = fs.readFileSync(path.join(root, 'js', 'core.js'), 'utf8');
fs.writeFileSync(path.join(root, 'firebase', 'functions', 'core.js'), '// 자동 생성 : js/core.js 복사 (tools/build-exam.js)\n' + core + '\nmodule.exports = { makeServer };\n');
console.log('firebase/functions/core.js');
