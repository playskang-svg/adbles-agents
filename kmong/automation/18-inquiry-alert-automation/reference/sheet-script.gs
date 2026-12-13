/**
 * 문의 시트에 붙이는 Apps Script — 시트 메뉴 '확장 프로그램 > Apps Script'에 통째로 붙여 넣는다.
 *
 * 1. onEdit       '상태'(H열)를 '신규'에서 다른 값으로 처음 바꾸는 순간 '첫응답시각'(I열)을 적는다.
 *                 주간 집계(weekly-report.mjs)의 '첫 응답까지 걸린 시간'이 이 값으로 계산된다. (DELUXE 이상)
 * 2. doPost       Worker 가 보내는 이메일 알림을 구매자 Gmail 로 보낸다. 텔레그램만 쓰면 지워도 된다.
 *                 배포: 오른쪽 위 '배포 > 새 배포 > 웹 앱', 실행 사용자 '나', 액세스 '모든 사용자'.
 *                 나온 주소를 GitHub Secrets 의 MAIL_HOOK_URL 에 넣는다.
 *                 Gmail 하루 발송 한도는 계정 종류마다 다르다. 설치 때 구매자 계정의 한도를 확인한다.
 * 3. setup        처음 한 번만 실행. 탭 이름·머리글·상태 드롭다운·글자 서식을 1,000행까지 깐다.
 *                 접수가 1,000행에 가까워지면 '행 추가' 후 한 번 더 실행한다(기존 값은 지우지 않는다).
 *
 * 스크립트 속성(프로젝트 설정 > 스크립트 속성)
 *   MAIL_TO          알림 받을 메일 주소
 *   MAIL_HOOK_TOKEN  Worker 시크릿 MAIL_HOOK_TOKEN 과 같은 값
 *
 * 이 스크립트는 구매자 구글 계정 안에서만 돈다. 판매자에게 아무것도 보내지 않는다.
 */

var TAB = '문의';
var HEADERS = ['접수번호', '접수시각', '사이트', '이름', '연락처', '내용', '페이지', '상태', '첫응답시각', '메모'];
var STATUSES = ['신규', '연락함', '견적 보냄', '계약', '종료', '스팸'];
var COL_STATUS = 8; // H
var COL_FIRST = 9;  // I
var WITH_STATUS = true; // DELUXE 이상. STANDARD 납품본은 false 로 두어 상태 드롭다운 없이 Worker 가 적은 '신규' 글자만 남긴다

function setup() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build();
  if (sh.getMaxRows() < 1000) sh.insertRowsAfter(sh.getMaxRows(), 1000 - sh.getMaxRows());
  var n = sh.getMaxRows() - 1;
  if (WITH_STATUS) sh.getRange(2, COL_STATUS, n, 1).setDataValidation(rule);
  // 접수시각(B)·연락처(E)·첫응답시각(I)은 글자 서식. 010 앞의 0을 지키고, 시각이 날짜 값으로 바뀌어
  // 시트 언어 설정(예: '2026. 10. 28 오전 10:12:05')에 따라 모양이 달라지는 일을 막는다. 주간 집계가 이 모양을 읽는다
  [2, 5, COL_FIRST].forEach(function (c) { sh.getRange(2, c, n, 1).setNumberFormat('@'); });
  if (!ss.getSheetByName('주간집계')) ss.insertSheet('주간집계');
}

function onEdit(e) {
  if (!WITH_STATUS) return;
  var sh = e.range.getSheet();
  if (sh.getName() !== TAB || e.range.getColumn() !== COL_STATUS || e.range.getRow() < 2) return;
  if (e.range.getNumRows() > 1) return; // 여러 칸을 한꺼번에 붙여 넣은 경우는 건드리지 않는다
  var first = sh.getRange(e.range.getRow(), COL_FIRST);
  if (e.value && e.value !== '신규' && !first.getValue()) {
    first.setNumberFormat('@').setValue(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'));
  }
}

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var data = {};
  try { data = JSON.parse(e.postData.contents); } catch (err) { return out_(400); }
  if (!data.token || data.token !== props.getProperty('MAIL_HOOK_TOKEN')) return out_(403);
  MailApp.sendEmail(props.getProperty('MAIL_TO'), String(data.subject).slice(0, 200), String(data.body).slice(0, 5000));
  return out_(200);
}

function out_(code) {
  return ContentService.createTextOutput(JSON.stringify({ code: code })).setMimeType(ContentService.MimeType.JSON);
}
