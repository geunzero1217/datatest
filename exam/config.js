// 1~4반 수행평가 사이트 설정 (Firebase 서버) : ../js/config.js 다음에 불러와서 덮어씀
CONFIG.API_URL = 'https://asia-northeast3-datatest-exam-1217.cloudfunctions.net/api';
CONFIG.KEY = 'pa-exam';
if (['localhost', '127.0.0.1'].includes(location.hostname)) CONFIG.API_URL = '';
