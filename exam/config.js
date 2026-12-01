// 1~4반 수행평가 사이트 설정 (Firebase 서버) : ../js/config.js 다음에 불러와서 덮어씀
CONFIG.API_URL = 'https://asia-northeast3-datatest-exam-1217.cloudfunctions.net/api';
CONFIG.KEY = 'pa-exam';
if (['localhost', '127.0.0.1'].includes(location.hostname)) CONFIG.API_URL = '';
// 관리 화면 구글 로그인용 (공개해도 되는 웹 앱 설정 값, 허용 메일은 Firestore config/settings의 adminEmails)
CONFIG.FIREBASE = { apiKey: 'AIzaSyDS3ko9k0Lidl9l-Dtk8HW_5jRAQlCXSYE', authDomain: 'datatest-exam-1217.firebaseapp.com', projectId: 'datatest-exam-1217', appId: '1:894459874769:web:47d5e408781ae9d9c3a4f0' };
