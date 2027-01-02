// Pasted spreadsheet rows for a bulk upload: 파일명 · 제목 · 설명 · 해시태그 · 틀 · 상황, as copied from Google Sheets or Excel.
const COLUMNS = { fileName: ['파일명', '파일', 'file'], title: ['제목', 'title'], caption: ['설명', '문구', '캡션', 'caption'], hashtags: ['해시태그', '태그', 'hashtags'], format: ['틀', '영상 틀', '포맷', 'format'], topic: ['상황', '소재', '주제', 'topic'] }
export const SHEET_ORDER = Object.keys(COLUMNS)

// Cells holding a line break or a quote arrive quoted, with inner quotes doubled.
export function parseCells(value) {
  const rows = [[]], text = String(value || '').replace(/\r\n?/g, '\n')
  let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) { if (char === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (char === '"') quoted = false; else cell += char }
    else if (char === '"' && cell === '') quoted = true
    else if (char === '\t') { rows.at(-1).push(cell); cell = '' }
    else if (char === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]) }
    else cell += char
  }
  rows.at(-1).push(cell)
  return rows.map(row => row.map(item => item.trim())).filter(row => row.some(Boolean))
}

// Names typed on a Mac can hold the same Korean letters in a different form, so both sides are normalised.
const plain = value => String(value || '').normalize('NFC').trim().toLowerCase()
export const fileStem = name => String(name || '').normalize('NFC').replace(/\.[a-z0-9]{2,4}$/i, '')
export const titleFromFile = name => fileStem(name).replace(/[_]+/g, ' ').trim()

export function applySheet(value, files, formats) {
  const rows = parseCells(value)
  const header = rows[0]?.map(cell => SHEET_ORDER.find(key => COLUMNS[key].includes(plain(cell))))
  const order = header?.includes('fileName') ? header : SHEET_ORDER
  const byName = new Map(files.flatMap(file => [[plain(file.name), file.id], [plain(fileStem(file.name)), file.id]]))
  const byFormat = new Map(formats.map(item => [plain(item.name), item.id]))
  const updates = {}, missing = [], unknownFormats = []
  for (const row of header?.includes('fileName') ? rows.slice(1) : rows) {
    const record = Object.fromEntries(order.map((key, index) => [key, row[index]]).filter(([key, cell]) => key && cell))
    const id = byName.get(plain(record.fileName)) || byName.get(plain(fileStem(record.fileName)))
    if (!id) { missing.push(record.fileName || '(파일명 없음)'); continue }
    const { fileName: _name, format, ...fields } = record
    void _name
    const formatId = format ? byFormat.get(plain(format)) ?? formats.find(item => plain(item.name).startsWith(plain(format)))?.id : undefined
    if (format && formatId === undefined) unknownFormats.push(format)
    updates[id] = { ...fields, ...(formatId === undefined ? {} : { formatId }) }
  }
  return { updates, missing, unknownFormats: [...new Set(unknownFormats)] }
}

// Opens in Excel without breaking Korean, and never lets a title run as a formula.
export function toCsv(rows) {
  const cell = value => { const text = value == null ? '' : typeof value === 'number' ? String(value) : String(value).replace(/^([=+\-@\t])/, "'$1"); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text }
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n')
}
