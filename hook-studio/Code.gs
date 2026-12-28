// HOOK STUDIO 신청 DB: 홈페이지 신청서를 '신청' 탭에 한 줄씩 저장하고 메일로 알린다.
// 알림 받을 메일을 바꾸려면 아래 따옴표 안에 적는다. 비워 두면 이 스크립트를 승인한 계정으로 간다.
const NOTIFY_EMAIL = ''
const SHEET_NAME = '신청'
// 접수 시각에 맞는 가격을 적는다. 순서대로 적용되고, 모두 지나면 70만원이다.
const EVENTS = [
  [new Date('2027-01-01T00:00:00+09:00'), '12월 50만원'],
  [new Date('2027-02-01T00:00:00+09:00'), '1월 60만원'],
]

function doPost(e) {
  let saved
  try {
    const d = JSON.parse(e.postData.contents)
    // 사람에게는 안 보이는 칸이 채워졌으면 자동 프로그램이다. 저장하지 않는다.
    if (d.website) return reply({ ok: true })
    const t = (k, max) => String(d[k] == null ? '' : d[k]).trim().slice(0, max)
    const phone = t('phone', 30)
    if (!t('name', 50) || !/^0\d{8,10}$/.test(phone.replace(/[^0-9]/g, '')) || !t('brand', 100) || !t('biz', 100) || d.agree !== true) {
      return reply({ ok: false, error: 'invalid' })
    }
    const id = t('id', 40)
    if (!/^[A-Za-z0-9-]{8,40}$/.test(id)) return reply({ ok: false, error: 'invalid' })
    const lock = LockService.getScriptLock()
    lock.waitLock(15000)
    try {
      const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME)
      const last = sheet.getLastRow()
      // 연결이 끊겨 같은 신청이 다시 와도 한 번만 저장한다.
      if (last > 1 && sheet.getRange(2, 1, last - 1, 1).getValues().some(r => r[0] === id)) return reply({ ok: true })
      const now = new Date()
      const row = [id, now, '신규', '', t('name', 50), phone, t('brand', 100), t('biz', 100), t('service', 60), t('worry', 1000),
        t('url', 300), t('time', 40), t('diagnosis', 200), (EVENTS.find(e => now < e[0]) || ['', '70만원'])[1], t('source', 200), '동의 (' + t('consentVersion', 20) + ')', '']
      const range = sheet.getRange(last + 1, 1, 1, row.length)
      // 글자로 고정해 010의 앞 0이 사라지거나 =로 시작하는 글이 수식으로 실행되지 않게 한다.
      range.setNumberFormats([row.map((v, i) => i === 1 ? 'yyyy-mm-dd hh:mm' : '@')])
      range.setValues([row.map(v => typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v)])
      SpreadsheetApp.flush()
      saved = row
    } finally { lock.releaseLock() }
  } catch (err) {
    console.error(err)
    return reply({ ok: false, error: 'server' })
  }
  // 메일이 실패해도 신청은 이미 저장됐으므로 성공으로 답한다.
  try {
    const to = NOTIFY_EMAIL || Session.getEffectiveUser().getEmail()
    MailApp.sendEmail(to, '[HOOK STUDIO] 새 진단 신청: ' + saved[6].replace(/[\r\n]+/g, ' '),
      '새 신청이 들어왔습니다.\n\n업종: ' + saved[7] + '\n희망 서비스: ' + saved[8] + '\n통화 시간: ' + saved[11] +
      '\n\n이름과 연락처는 시트에서 확인하세요.\n' + SpreadsheetApp.getActive().getUrl())
  } catch (err) { console.error(err) }
  return reply({ ok: true })
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON)
}

// 처음 한 번 실행해 권한을 승인한다. 시트에는 아무것도 쓰지 않고 시험 메일만 보낸다.
function setup() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME)
  if (!sheet) throw new Error("'신청' 탭이 없습니다")
  MailApp.sendEmail(NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(), '[HOOK STUDIO] 알림 연결 완료', '새 신청이 들어오면 이 메일로 알려 드립니다.')
}
