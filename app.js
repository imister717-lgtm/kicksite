'use strict'
const sb = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY)
const $ = (s) => document.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const TY = { pdf: ['PDF', '#c0392b'], docx: ['DOC', '#2a6fc9'], pptx: ['PPT', '#d2691e'], xlsx: ['XLS', '#1f8a4c'], img: ['IMG', '#8e44ad'], video: ['VID', '#16808a'], zip: ['ZIP', '#6b7b80'], link: ['URL', '#0b7a8a'] }
const TN = { pdf: 'PDF', docx: 'DOCX', pptx: 'PPTX', xlsx: 'XLSX', img: 'Изображения', video: 'Видео', zip: 'Архивы', link: 'Ссылки' }
const EXT = { pdf: 'pdf', doc: 'docx', docx: 'docx', pptx: 'pptx', ppt: 'pptx', xlsx: 'xlsx', xls: 'xlsx', jpg: 'img', jpeg: 'img', png: 'img', mp4: 'video', mov: 'video', zip: 'zip', rar: 'zip', '7z': 'zip' }
const ST = { new: 'Не проверено', ok: 'Проверено', fix: 'Требует доработки' }
const LEVELS = ['колледж', 'город/район', 'область', 'всероссийский', 'международный']
const KINDS = ['грамота', 'публикация', 'открытый урок', 'конкурс', 'награда', 'сертификат', 'другое']
const MAX = 50 * 1024 * 1024, MS = '*, subjects(name), students(full_name)'
const DP = { name: 'Хайрова Людмила Николаевна', position: 'Преподаватель', college: 'ГАПОУ СО «Краснотурьинский индустриальный колледж»', bio: 'Здесь собраны учебные материалы, методические разработки и портфолио студентов.', email: '', phone: '', city: 'г. Краснотурьинск', education: '', exp: '', courses: '', awards: '', photo: '' }
let me = {}, PROF = DP, D = { subjects: [], students: [] }, Q = []

const opts = (a, v, all) => (all === undefined ? '' : `<option value="">${all}</option>`) + a.map(([k, n]) => `<option value="${esc(k)}" ${String(v) === String(k) ? 'selected' : ''}>${esc(n)}</option>`).join('')
const sz = (b) => (b ? (b > 1e6 ? (b / 1e6).toFixed(1) + ' МБ' : Math.ceil(b / 1e3) + ' КБ') : '')
const today = () => new Date().toISOString().slice(0, 10)
const startY = () => { const n = new Date(); return n.getMonth() >= 8 ? n.getFullYear() : n.getFullYear() - 1 }
const ay = (d) => { const x = new Date(d), y = x.getMonth() >= 8 ? x.getFullYear() : x.getFullYear() - 1; return `${y}/${y + 1}` }
const yearOpts = () => opts([0, 1, 2, 3, 4].map((i) => [startY() - i, `${startY() - i}/${startY() - i + 1}`]), '', 'Все учебные годы')
const pu = (p) => (p ? `${CFG.SUPABASE_URL}/storage/v1/object/public/photos/${p}` : '')
const av = (s, c = '') => (s.photo ? `<img class="av ${c}" src="${esc(pu(s.photo))}" alt="">` : `<span class="av ${c}">${esc(s.full_name.split(' ').slice(0, 2).map((w) => w[0]).join(''))}</span>`)
const prm = () => new URLSearchParams(location.hash.split('?')[1] || '')
const toast = (t) => { const e = document.createElement('div'); e.className = 'toast'; e.textContent = t; document.body.append(e); setTimeout(() => e.remove(), 2600) }
const log = (a) => sb.from('activity_log').insert({ actor_name: me.name, action: a })
const tagsOf = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean)
const staff = () => me.role === 'teacher' || me.role === 'college_admin'
const gate = (r, ok) => (ok ? null : `<p>Нужен вход${r ? ' (' + r + ')' : ''}. <a href="#login">Войти</a></p>`)
const save = (b, n) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; a.click() }
const csv = (name, rows) => save(new Blob(['\ufeff' + rows.map((r) => r.map((c) => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n')], { type: 'text/csv' }), name)
const shortName = () => { const w = PROF.name.trim().split(/\s+/); return w[0] + (w[1] ? ' ' + w.slice(1).map((x) => x[0] + '.').join(' ') : '') }

async function loadMe() {
  const { data: { session } } = await sb.auth.getSession()
  if (!session) { me = {}; return }
  const { data } = await sb.from('profiles').select('role,name').eq('id', session.user.id).single()
  me = { user: session.user, role: data?.role || 'viewer', name: data?.name || session.user.email }
}
async function loadProfile() { const { data } = await sb.from('site_profile').select('data').eq('id', 1).maybeSingle(); PROF = { ...DP, ...(data?.data || {}) } }
async function loadD() { const [a, b] = await Promise.all([sb.from('subjects').select('*').order('name'), sb.from('students').select('*').order('full_name')]); D = { subjects: a.data || [], students: b.data || [] } }

// ---------- автоматическая привязка файла к студенту по фамилии в названии ----------
const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim()
function autoStudent(name) {
  const n = ' ' + norm(name) + ' '
  const hits = D.students.filter((s) => !s.archived).map((s) => {
    const w = norm(s.full_name).split(' '), sur = w[0]
    if (!sur || sur.length < 3) return null
    if (!n.includes(' ' + (sur.length > 4 ? sur.slice(0, -1) : sur))) return null
    let sc = 1
    if (n.includes(' ' + sur + ' ')) sc += 2
    if (w[1] && n.includes(' ' + w[1].slice(0, Math.max(3, w[1].length - 1)))) sc++
    else if (w[1] && n.includes(' ' + w[1][0] + ' ')) sc += .5
    return { id: s.id, sc }
  }).filter(Boolean).sort((a, b) => b.sc - a.sc)
  return !hits.length || (hits.length > 1 && hits[0].sc === hits[1].sc) ? '' : hits[0].id
}
const KW = [['сертификат', 'сертификаты'], ['диплом', 'диплом'], ['курсов', 'курсовая'], ['аттестат', 'аттестат'], ['грамот', 'грамота'], ['благодарност', 'благодарность'], ['лекци', 'лекции'], ['методич', 'методичка'], ['презентац', 'презентация'], ['олимпиад', 'олимпиада'], ['конкурс', 'конкурс']]
const autoTags = (n) => { const s = norm(n); return KW.filter(([k]) => s.includes(k)).map((x) => x[1]) }

// ---------- общие куски разметки ----------
const crumbs = (...a) => `<div class="mut noprint" style="margin-bottom:12px"><a href="#home">Главная</a>${a.map((x) => ' / ' + x).join('')}</div>`
const mrow = (m, extra = '') => { const [t, c] = TY[m.type]; return `<div class="m"><span class="ty" style="background:${c}">${t}</span><div><b>${esc(m.title)}</b>
<div class="mut">${esc(m.subjects?.name || '')}${m.students ? ' · ' + esc(m.students.full_name) : ''} · ${m.created_at.slice(0, 10)} ${sz(m.size)}${m.is_public ? '' : ' · скрыто от посетителей'}</div>
<div>${(m.tags || []).map((x) => `<span class="tag">${esc(x)}</span>`).join('')} <span class="st ${m.status}">${ST[m.status]}</span></div>
${m.competencies?.length ? `<div class="mut">Компетенции: ${esc(m.competencies.join(', '))}</div>` : ''}${m.comment ? `<div class="mut">Комментарий: ${esc(m.comment)}</div>` : ''}${extra}</div>
<button class="btn g s noprint" data-act="dl" data-id="${m.id}">${m.type === 'link' ? 'Открыть' : 'Скачать'}</button></div>` }
const count = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o }, {})
const range = (q, col, y) => (y ? q.gte(col, `${y}-09-01`).lte(col, `${+y + 1}-08-31T23:59:59`) : q)

// ---------- страницы ----------
const V = {
  async home() {
    const { data: news } = await sb.from('news').select('*').order('created_at', { ascending: false }).limit(2), p = PROF
    const ed = me.role === 'teacher' ? ' data-act="chph" title="Нажмите, чтобы изменить или удалить фото" style="cursor:pointer"' : ''
    return `<section class="hero">${p.photo ? `<img class="ph"${ed} src="${esc(pu(p.photo))}" alt="Фото">` : `<div class="ph"${ed} aria-hidden="true">${esc(p.name.split(' ').slice(0, 2).map((w) => w[0]).join(''))}</div>`}
<div><h1>${esc(p.name)}</h1><p style="font-size:18px;margin:0 0 6px">${esc(p.position)}</p><p style="margin:0 0 12px;opacity:.9">${esc(p.college)}</p><p style="max-width:60ch;white-space:pre-line">${esc(p.bio)}</p>
<p>${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a> · ` : ''}${esc(p.phone)} ${esc(p.city)}</p></div></section>
<h2 style="margin-top:22px">Новости</h2><div class="grid">${(news || []).map((n) => `<div class="card"><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p><span class="mut">${n.created_at.slice(0, 10)}</span></div>`).join('') || '<p class="mut">Новостей пока нет.</p>'}</div>`
  },
  async about() {
    const p = PROF
    return crumbs('Обо мне') + `<div class="row" style="justify-content:space-between;margin-bottom:10px"><div><h2 style="margin:0">${esc(p.name)}</h2><div class="mut">${esc(p.position)} · ${esc(p.college)}</div></div><button class="btn g s noprint" data-act="print">Сохранить в PDF / Печать</button></div><p style="white-space:pre-line;max-width:70ch">${esc(p.bio)}</p><div class="grid">${[['Образование', 'education'], ['Стаж', 'exp'], ['Повышение квалификации', 'courses'], ['Награды', 'awards']].map(([t, k]) => `<div class="card"><h3>${t}</h3><p style="white-space:pre-line">${esc(p[k]) || '<span class="mut">Не заполнено</span>'}</p></div>`).join('')}</div>`
  },
  async subjects() {
    const [{ data: s }, { data: m }] = await Promise.all([sb.from('subjects').select('*').order('name'), sb.from('materials').select('subject_id')])
    const c = count(m || [], (x) => x.subject_id)
    return crumbs('Дисциплины') + `<h2>Дисциплины</h2><div class="grid">${(s || []).map((x) => `<a class="card" href="#materials?subject=${x.id}"><h3>${esc(x.name)}</h3><p class="mut">${esc(x.description)}</p><span class="tag">${c[x.id] || 0} материалов</span></a>`).join('')}</div>`
  },
  async students() {
    const { data } = await sb.from('students').select('*').eq('archived', false).order('full_name')
    return crumbs('Студенты') + `<div class="row" style="justify-content:space-between"><h2>Портфолио студентов</h2>${staff() ? '<a class="btn g s" href="#archive">Архив по годам</a>' : ''}</div><div class="grid">${(data || []).map((s) => `<a class="card row" href="#student/${s.id}">${av(s)}<div><b>${esc(s.full_name)}</b><div class="mut">${esc(s.group_name)} · ${esc(s.specialty)}</div></div></a>`).join('')}</div>`
  },
  async archive() {
    const g = gate('', staff()); if (g) return g
    const { data } = await sb.from('students').select('*').eq('archived', true).order('archived_at', { ascending: false })
    const by = {}; (data || []).forEach((s) => { (by[ay(s.archived_at || new Date())] ||= []).push(s) })
    return crumbs('<a href="#students">Студенты</a>', 'Архив') + `<h2>Архив по учебным годам</h2>${Object.keys(by).sort().reverse().map((y) => `<h3>${y} (${by[y].length})</h3><div class="grid">${by[y].map((s) => `<a class="card" href="#student/${s.id}">${esc(s.full_name)}<div class="mut">${esc(s.group_name)}</div></a>`).join('')}</div>`).join('') || '<p class="mut">Архив пуст.</p>'}`
  },
  async student(id) {
    const p = prm(), y = p.get('year')
    const { data: s } = await sb.from('students').select('*').eq('id', id).maybeSingle()
    if (!s) return '<p>Студент не найден.</p>'
    const [{ data: m }, { data: a }] = await Promise.all([
      range(sb.from('materials').select(MS).eq('student_id', id).order('created_at', { ascending: false }), 'created_at', y),
      range(sb.from('achievements').select('*').eq('student_id', id).order('achieved_on', { ascending: false }), 'achieved_on', y)])
    return crumbs('<a href="#students">Студенты</a>', esc(s.full_name)) + `<div class="row">${av(s, 'l')}<div style="flex:1"><h2 style="margin:0">${esc(s.full_name)}</h2><div class="mut">${esc(s.group_name)} · ${esc(s.specialty)}</div></div>
<form data-filter="student/${id}" class="row noprint"><select name="year">${yearOpts().replace(`value="${y}"`, `value="${y}" selected`)}</select></form><button class="btn g s noprint" data-act="print">Портфолио в PDF</button></div>
<h3 style="margin-top:18px">Достижения</h3>${(a || []).map((x) => `<div class="m"><div style="flex:1"><b>${esc(x.title)}</b><div class="mut">${esc(x.kind)} · ${esc(x.level)} · ${x.achieved_on}</div></div>${x.url ? `<a class="btn g s noprint" href="${esc(x.url)}" target="_blank" rel="noopener">Ссылка</a>` : ''}${x.file_path ? `<button class="btn g s noprint" data-act="dlach" data-path="${esc(x.file_path)}">Файл</button>` : ''}</div>`).join('') || '<p class="mut">Нет записей.</p>'}
<h3 style="margin-top:18px">Документы</h3>${(m || []).map((x) => mrow(x)).join('') || '<p class="mut">Документов нет.</p>'}`
  },
  async materials() {
    const p = prm(); let q = sb.from('materials').select(MS)
    for (const [k, c] of [['type', 'type'], ['subject', 'subject_id'], ['student', 'student_id']]) if (p.get(k)) q = q.eq(c, p.get(k))
    if (p.get('comp')) q = q.contains('competencies', [p.get('comp').trim()])
    if (p.get('q')) { const s = p.get('q').replace(/[%,()]/g, ' '); q = q.or(`title.ilike.%${s}%,tags.cs.{${s}}`) }
    q = range(q, 'created_at', p.get('year'))
    const so = p.get('sort'); q = so === 'old' ? q.order('created_at') : so === 'name' ? q.order('title') : q.order('created_at', { ascending: false })
    const [{ data }, { data: sub }, { data: st }] = await Promise.all([q, sb.from('subjects').select('id,name').order('name'), sb.from('students').select('id,full_name').order('full_name')])
    const v = (k) => esc(p.get(k) || '')
    return crumbs('Материалы') + `<h2>Методические материалы</h2><form data-filter="materials" class="f noprint"><input name="q" value="${v('q')}" placeholder="Поиск: название, тег, студент">
<select name="type">${opts(Object.entries(TN), p.get('type'), 'Все типы')}</select><select name="subject">${opts((sub || []).map((x) => [x.id, x.name]), p.get('subject'), 'Все дисциплины')}</select>
<select name="student">${opts((st || []).map((x) => [x.id, x.full_name]), p.get('student'), 'Все студенты')}</select><select name="year">${yearOpts().replace(`value="${p.get('year')}"`, `value="${p.get('year')}" selected`)}</select>
<input name="comp" value="${v('comp')}" placeholder="Компетенция: ОК 1, ПК 2.1"><select name="sort"><option value="new">Сначала новые</option><option value="old" ${so === 'old' ? 'selected' : ''}>Сначала старые</option><option value="name" ${so === 'name' ? 'selected' : ''}>По названию</option></select></form>
<p class="mut">Найдено: ${data?.length || 0}</p>${(data || []).map((m) => mrow(m)).join('')}`
  },
  async achievements() {
    const p = prm(); let q = sb.from('achievements').select('*').is('student_id', null).order('achieved_on', { ascending: false })
    if (p.get('level')) q = q.eq('level', p.get('level')); if (p.get('kind')) q = q.eq('kind', p.get('kind')); q = range(q, 'achieved_on', p.get('year'))
    const { data } = await q
    return crumbs('Достижения') + `<h2>Достижения преподавателя</h2><form data-filter="achievements" class="f noprint"><select name="year">${yearOpts().replace(`value="${p.get('year')}"`, `value="${p.get('year')}" selected`)}</select>
<select name="kind">${opts(KINDS.map((k) => [k, k]), p.get('kind'), 'Все виды')}</select><select name="level">${opts(LEVELS.map((k) => [k, k]), p.get('level'), 'Все уровни')}</select></form>
${(data || []).map((a) => `<div class="card"><div class="row" style="justify-content:space-between"><div><b>${esc(a.title)}</b><div class="mut">${esc(a.kind)} · ${esc(a.level)} · ${a.achieved_on}</div></div><div class="row noprint">${a.url ? `<a class="btn g s" href="${esc(a.url)}" target="_blank" rel="noopener">Открыть ссылку</a>` : ''}${a.file_path ? `<button class="btn g s" data-act="dlach" data-path="${esc(a.file_path)}">Скачать файл</button>` : ''}</div></div>${a.description ? `<p>${esc(a.description)}</p>` : ''}</div>`).join('') || '<p class="mut">Записей нет.</p>'}`
  },
  async news() {
    const { data } = await sb.from('news').select('*').order('created_at', { ascending: false })
    return crumbs('Новости') + `<h2>Новости и объявления</h2>${(data || []).map((n) => `<div class="card"><h3>${esc(n.title)}</h3><p style="white-space:pre-line">${esc(n.body)}</p><span class="mut">${n.created_at.slice(0, 10)}</span></div>`).join('') || '<p class="mut">Новостей нет.</p>'}`
  },
  async login() {
    return `<form data-f="login" class="card narrow"><h2>Вход</h2><div class="f"><input name="email" type="email" placeholder="Email" required><input name="password" type="password" placeholder="Пароль" required></div>
<button class="btn" style="width:100%">Войти</button><p><a href="#forgot">Забыли пароль?</a></p><p class="mut">Вход только для преподавателя и администрации колледжа.</p></form>`
  },
  async forgot() { return `<form data-f="forgot" class="card narrow"><h2>Восстановление пароля</h2><p class="mut">Введите email аккаунта. Придёт письмо со ссылкой (откройте её в этом же браузере).</p><div class="f"><input name="email" type="email" placeholder="Email" required></div><button class="btn" style="width:100%">Отправить ссылку</button></form>` },
  async reset() {
    const g = gate('', me.user); if (g) return g
    return `<form data-f="reset" class="card narrow"><h2>Новый пароль</h2><div class="f"><input name="p1" type="password" minlength="8" placeholder="Новый пароль (от 8 символов)" required><input name="p2" type="password" minlength="8" placeholder="Повторите пароль" required></div><button class="btn" style="width:100%">Сохранить</button></form>`
  },
  async account() {
    const g = gate('', me.user); if (g) return g
    return `<form data-f="chpw" class="card narrow"><h2>Мой аккаунт</h2><p class="mut">${esc(me.name)} · ${esc(me.user.email)} · ${esc(me.role)}</p><h3>Смена пароля</h3><div class="f"><input name="old" type="password" placeholder="Текущий пароль" required><input name="p1" type="password" minlength="8" placeholder="Новый пароль (от 8 символов)" required><input name="p2" type="password" minlength="8" placeholder="Повторите новый пароль" required></div><button class="btn" style="width:100%">Изменить пароль</button></form>`
  },
  async teacher() {
    const g = gate('преподаватель', me.role === 'teacher'); if (g) return g
    await loadD()
    const [{ data: m }, { data: lg }, { data: nw }, { data: ac }] = await Promise.all([
      sb.from('materials').select(MS).order('created_at', { ascending: false }), sb.from('activity_log').select('*').order('created_at', { ascending: false }).limit(15),
      sb.from('news').select('*').order('created_at', { ascending: false }), sb.from('achievements').select('*, students(full_name)').order('achieved_on', { ascending: false })])
    const P = PROF, act = D.students.filter((s) => !s.archived)
    return `<h2>Панель преподавателя</h2><div class="row" style="margin-bottom:14px"><button class="btn" data-act="openup">Загрузить файлы</button><a class="btn g" href="#report">Отчёт для аттестации</a><button class="btn g" data-act="backup">Скачать резервную копию</button></div>
<form data-f="profile" class="card"><h3>Мои данные</h3><div class="f">${[['name', 'ФИО'], ['position', 'Должность'], ['college', 'Учреждение'], ['email', 'Email'], ['phone', 'Телефон'], ['city', 'Город / адрес']].map(([k, l]) => `<label>${l}<input name="${k}" value="${esc(P[k])}"></label>`).join('')}</div>
<div class="f">${[['bio', 'Краткая биография'], ['education', 'Образование'], ['exp', 'Стаж'], ['courses', 'Повышение квалификации'], ['awards', 'Награды']].map(([k, l]) => `<label>${l}<textarea name="${k}" rows="3">${esc(P[k])}</textarea></label>`).join('')}<label>Фото (JPG/PNG до 5 МБ)<input type="file" id="tph" accept="image/jpeg,image/png"></label></div><button class="btn">Сохранить данные</button></form>
<form data-f="link" class="card"><h3>Добавить ссылку</h3><div class="f"><input name="url" type="url" placeholder="https://…" required><input name="title" placeholder="Название (необязательно)"><select name="subject">${opts(D.subjects.map((s) => [s.id, s.name]), '', 'Дисциплина')}</select><input name="tags" placeholder="Теги"></div><button class="btn">Добавить</button>
${(m || []).filter((x) => x.type === 'link').map((x) => `<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>${x.subjects ? ` <span class="mut">(${esc(x.subjects.name)})</span>` : ''}</span><button type="button" class="btn g s d" data-act="delm" data-id="${x.id}">Удалить</button></div>`).join('')}</form>
<form data-f="ach" class="card"><h3>Достижения</h3><div class="f"><input name="title" class="w" placeholder="Название (грамота, публикация, открытый урок…)" required><input name="date" type="date" value="${today()}" required><select name="kind">${opts(KINDS.map((k) => [k, k]))}</select><select name="level">${opts(LEVELS.map((k) => [k, k]))}</select><select name="student">${opts(act.map((s) => [s.id, s.full_name]), '', 'Моё достижение')}</select><input name="url" type="url" placeholder="Ссылка (необязательно)"><label>Файл / архив ZIP (до 50 МБ)<input type="file" name="file"></label><input name="desc" class="w" placeholder="Описание (необязательно)"></div><button class="btn">Добавить достижение</button>
${(ac || []).map((a) => `<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>${a.achieved_on} · ${esc(a.title)} <span class="mut">(${esc(a.kind)}, ${esc(a.level)}${a.students ? ' · ' + esc(a.students.full_name) : ''})</span>${a.url ? ` · <a href="${esc(a.url)}" target="_blank" rel="noopener">Ссылка</a>` : ''}${a.file_path ? ` · <a href="#" data-act="dlach" data-path="${esc(a.file_path)}">Файл</a>` : ''}</span><button type="button" class="btn g s d" data-act="delach" data-id="${a.id}">Удалить</button></div>`).join('')}</form>
<div class="card"><h3>Мои материалы (${m?.length || 0})</h3>${(m || []).map((x) => mrow(x, `<div class="row" style="margin-top:6px"><button class="btn g s" data-act="ren" data-id="${x.id}">Переименовать</button><button class="btn g s" data-act="vis" data-id="${x.id}">${x.is_public ? 'Скрыть от посетителей' : 'Показать посетителям'}</button><button class="btn g s d" data-act="delm" data-id="${x.id}">Удалить</button></div>`)).join('')}</div>
<div class="grid"><div class="card"><h3>Студенты</h3>${D.students.map((s) => `<div class="row" style="padding:4px 0">${av(s)}<span style="flex:1">${esc(s.full_name)} ${s.archived ? '(архив)' : ''}</span><label class="btn g s">Фото<input type="file" hidden accept="image/jpeg,image/png" data-sph="${s.id}"></label><button class="btn g s" data-act="arch" data-id="${s.id}" data-v="${s.archived}">${s.archived ? 'Вернуть' : 'В архив'}</button></div>`).join('')}
<form data-f="student" class="f"><input name="name" placeholder="ФИО" required><input name="group" placeholder="Группа"><input name="spec" placeholder="Специальность"><button class="btn">Добавить студента</button></form></div>
<div class="card"><h3>Дисциплины</h3>${D.subjects.map((s) => `<div>${esc(s.name)}</div>`).join('')}<form data-f="subject" class="f"><input name="name" placeholder="Название" required><input name="desc" placeholder="Описание"><button class="btn">Добавить дисциплину</button></form></div></div>
<div class="card"><h3>Новости и объявления</h3><form data-f="news" class="f"><input name="title" placeholder="Заголовок" required><textarea name="body" rows="3" placeholder="Текст"></textarea><button class="btn">Опубликовать</button></form>
${(nw || []).map((n) => `<div class="row" style="justify-content:space-between;padding:4px 0"><span>${n.created_at.slice(0, 10)} · ${esc(n.title)}</span><button class="btn g s d" data-act="deln" data-id="${n.id}">Удалить</button></div>`).join('')}</div>
<div class="card"><h3>Журнал действий</h3><div class="tw"><table>${(lg || []).map((l) => `<tr><td>${l.created_at.slice(0, 16).replace('T', ' ')}</td><td>${esc(l.actor_name)}</td><td>${esc(l.action)}</td></tr>`).join('')}</table></div></div>`
  },
  async college() {
    const g = gate('администрация', me.role === 'college_admin'); if (g) return g
    const [{ data: m }, { count: sc }] = await Promise.all([sb.from('materials').select(MS).order('created_at', { ascending: false }), sb.from('students').select('*', { count: 'exact', head: true })])
    const mats = m || [], mon = count0(mats), ks = Object.keys(mon).sort(), mx = Math.max(1, ...Object.values(mon)), c = (s) => mats.filter((x) => x.status === s).length
    const comps = count(mats.flatMap((x) => x.competencies || []), (x) => x)
    return `<h2>Кабинет администрации</h2><div class="stats"><div class="card"><b>${mats.length}</b>материалов</div><div class="card"><b>${sc || 0}</b>студентов</div><div class="card"><b>${c('ok')}</b>проверено</div><div class="card"><b>${c('fix')}</b>на доработку</div></div>
<div class="card"><h3>Загрузки по месяцам</h3><div class="bars">${ks.map((k) => `<div style="height:${mon[k] / mx * 100}%"><span>${mon[k]}</span></div>`).join('')}</div><div class="row mut">${ks.map((k) => `<span style="flex:1;text-align:center">${k}</span>`).join('')}</div></div>
<div class="row" style="margin-bottom:14px"><a class="btn" href="#report">Отчёт для аттестации (PDF)</a><button class="btn g" data-act="exp" data-kind="materials">Материалы (Excel)</button><button class="btn g" data-act="exp" data-kind="achievements">Достижения (Excel)</button></div>
<div class="card"><h3>Закрытые компетенции</h3>${Object.entries(comps).sort().map(([k, v]) => `<span class="tag">${esc(k)}: ${v}</span>`).join('') || '<span class="mut">Не указаны.</span>'}</div>
<div class="card"><h3>Проверка материалов</h3>${mats.map((x) => mrow(x, `<form data-f="review" data-id="${x.id}" class="row" style="margin-top:6px"><select name="status">${opts(Object.entries(ST), x.status)}</select><input name="comment" value="${esc(x.comment || '')}" placeholder="Комментарий" style="flex:1;min-width:160px"><button class="btn g s">Сохранить</button></form>`)).join('')}</div>`
  },
  async report() {
    const g = gate('', staff()); if (g) return g
    const p = prm(), from = p.get('from') || `${startY()}-09-01`, to = p.get('to') || `${startY() + 1}-08-31`
    const [{ data: m }, { data: a }] = await Promise.all([
      sb.from('materials').select(MS).gte('created_at', from).lte('created_at', to + 'T23:59:59').order('created_at'),
      sb.from('achievements').select('*, students(full_name)').gte('achieved_on', from).lte('achieved_on', to).order('achieved_on')])
    const mats = m || [], ach = a || [], mine = ach.filter((x) => !x.student_id), stu = ach.filter((x) => x.student_id)
    const comps = count(mats.flatMap((x) => x.competencies || []), (x) => x)
    return `<form data-filter="report" class="row noprint" style="margin-bottom:14px"><label class="mut">С <input type="date" name="from" value="${from}"></label><label class="mut">По <input type="date" name="to" value="${to}"></label><button class="btn">Показать</button>
<button type="button" class="btn g" data-act="print">Сохранить отчёт в PDF</button><button type="button" class="btn g" data-act="exp" data-kind="materials" data-from="${from}" data-to="${to}">Материалы (Excel)</button><button type="button" class="btn g" data-act="exp" data-kind="achievements" data-from="${from}" data-to="${to}">Достижения (Excel)</button></form>
<h1>Отчёт для аттестации</h1><p>${esc(PROF.name)} · ${esc(PROF.college)}</p><p class="mut">Период: ${from} — ${to} · сформировал: ${esc(me.name)} · ${today()}</p>
<h3>1. Сводка</h3><p>Материалов: <b>${mats.length}</b> · проверено: <b>${mats.filter((x) => x.status === 'ok').length}</b> · на доработке: <b>${mats.filter((x) => x.status === 'fix').length}</b> · достижений преподавателя: <b>${mine.length}</b> · достижений студентов: <b>${stu.length}</b></p>
<p class="mut">По типам: ${Object.entries(count(mats, (x) => TN[x.type])).map(([k, v]) => `${k} — ${v}`).join('; ') || '—'}<br>Компетенции: ${Object.entries(comps).sort().map(([k, v]) => `${esc(k)} (${v})`).join(', ') || '—'}</p>
<h3>2. Достижения преподавателя</h3>${LEVELS.map((l) => { const L = mine.filter((x) => x.level === l); return L.length ? `<b>${l}</b><ul>${L.map((x) => `<li>${x.achieved_on} — ${esc(x.title)} (${esc(x.kind)})</li>`).join('')}</ul>` : '' }).join('') || '<p class="mut">Нет записей.</p>'}
<h3>3. Достижения студентов</h3><ul>${stu.map((x) => `<li>${x.achieved_on} — ${esc(x.students?.full_name)}: ${esc(x.title)} (${esc(x.kind)}, ${esc(x.level)})</li>`).join('') || '<li class="mut">Нет записей.</li>'}</ul>
<h3>4. Материалы</h3><div class="tw"><table><tr><th>Дата</th><th>Название</th><th>Дисциплина / студент</th><th>Компетенции</th><th>Проверка</th></tr>${mats.map((x) => `<tr><td>${x.created_at.slice(0, 10)}</td><td>${esc(x.title)}</td><td>${esc(x.subjects?.name || '')}${x.students ? ' / ' + esc(x.students.full_name) : ''}</td><td>${esc((x.competencies || []).join(', '))}</td><td>${ST[x.status]}${x.comment ? ': ' + esc(x.comment) : ''}</td></tr>`).join('')}</table></div>`
  },
}
const count0 = (mats) => count(mats, (m) => m.created_at.slice(0, 7))

// ---------- окно загрузки ----------
async function openUp(fs, fresh) {
  if (fresh) Q = []; if (!D.students.length) await loadD()
  Q = Q.concat([...fs].map((f) => { const t = EXT[f.name.split('.').pop().toLowerCase()], e = !t ? 'Тип не поддерживается' : f.size > MAX ? 'Больше 50 МБ' : '', st = e ? '' : autoStudent(f.name); return { f, type: t, err: e, student: st, auto: !!st, tags: e ? [] : autoTags(f.name) } }))
  renderUp(); if (!$('#up').open) $('#up').showModal()
}
function renderUp(msg) {
  const v = { s: $('#qs')?.value || '', t: $('#qt')?.value || '', c: $('#qc')?.value || '' }, act = D.students.filter((s) => !s.archived).map((s) => [s.id, s.full_name])
  $('#up').innerHTML = `<h3>Загрузка файлов</h3><div class="drop" id="udrop" tabindex="0">Перетащите файлы сюда или нажмите для выбора<br><span class="mut">PDF, DOCX, XLSX, PPTX, JPG/PNG, видео, архивы — до 50 МБ. Если в названии файла есть фамилия студента, документ прикрепится к нему автоматически.</span></div><input id="ufi" type="file" multiple hidden>
<div class="f"><label>Дисциплина для всех<select id="qs">${opts(D.subjects.map((s) => [s.id, s.name]), v.s, 'Не указана')}</select></label><label>Общие теги<input id="qt" value="${esc(v.t)}"></label><label>Компетенции (ОК 1, ПК 2.1)<input id="qc" value="${esc(v.c)}"></label></div>
${Q.length ? `<div class="tw"><table><tr><th>Файл</th><th>Студент</th><th>Теги</th><th></th></tr>${Q.map((q, i) => `<tr><td>${esc(q.f.name)}<div class="mut">${sz(q.f.size)}</div>${q.err ? `<div class="st fix">${q.err}</div>` : ''}</td><td>${q.err ? '' : `<select data-qs="${i}">${opts(act, q.student, 'Не привязывать')}</select>${q.auto && q.student ? '<div class="mut">определён автоматически</div>' : ''}`}</td><td>${q.err ? '' : `<input data-qt="${i}" value="${esc(q.tags.join(', '))}" size="14">`}</td><td><button class="btn g s" data-qx="${i}" aria-label="Убрать">✕</button></td></tr>`).join('')}</table></div>` : ''}
<div class="prog" style="margin:12px 0"><i id="pg"></i></div><p class="mut" id="pm">${msg || ''}</p>
<details><summary>Импорт списка студентов</summary><p class="mut">По одному в строке: ФИО; группа; специальность.</p><textarea id="sl" rows="4" style="width:100%" placeholder="Попов Иван Петрович; ИС-21; 09.02.07"></textarea><button class="btn g s" data-act="impst">Добавить студентов</button></details>
<div class="row" style="margin-top:10px"><button class="btn" data-act="ugo" ${Q.some((q) => !q.err) ? '' : 'disabled'}>Загрузить</button><button class="btn g" data-act="uc">Закрыть</button></div>`
}
async function doUp() {
  const ok = Q.filter((q) => !q.err), gt = tagsOf($('#qt').value), gc = tagsOf($('#qc').value), s = $('#qs').value || null; let k = 0, lk = 0, bad = []
  $('[data-act=ugo]').disabled = true
  for (const q of ok) {
    const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${q.f.name.split('.').pop().toLowerCase()}`
    const up = await sb.storage.from('materials').upload(path, q.f, { contentType: q.f.type || undefined })
    if (up.error) bad.push(q.f.name + ': ' + up.error.message)
    else {
      const r = await sb.from('materials').insert({ title: q.f.name.replace(/\.[^.]+$/, ''), type: q.type, file_path: path, size: q.f.size, subject_id: s, student_id: q.student || null, tags: [...new Set([...q.tags, ...gt])], competencies: gc, is_public: !q.student, uploaded_by: me.name })
      if (r.error) { bad.push(q.f.name + ': ' + r.error.message); await sb.storage.from('materials').remove([path]) } else { await log('Загружен: ' + q.f.name); if (q.student) lk++; k++ }
    }
    $('#pg').style.width = Math.round((k + bad.length) / ok.length * 100) + '%'; $('#pm').textContent = `Обработано ${k + bad.length} из ${ok.length}`
  }
  Q = []; $('#up').close(); toast(`Загружено: ${k}, привязано к студентам: ${lk}` + (bad.length ? `. Ошибки: ${bad.length}` : '')); if (bad.length) alert(bad.join('\n')); route()
}

// ---------- действия (кнопки) ----------
const A = {
  async chph() {
    if (PROF.photo && confirm('Нажмите «ОК», чтобы удалить текущее фото, или «Отмена», чтобы выбрать новое.')) {
      await sb.storage.from('photos').remove([PROF.photo])
      PROF = { ...PROF, photo: '' }
      await sb.from('site_profile').upsert({ id: 1, data: PROF })
      await log('Удалено фото'); route(); return
    }
    const i = document.createElement('input')
    i.type = 'file'; i.accept = 'image/jpeg,image/png'
    i.onchange = async () => {
      const f = i.files[0]; if (!f) return
      if (!/^image\/(jpeg|png)$/.test(f.type) || f.size > 5 * 1024 * 1024) return toast('Нужен JPG или PNG до 5 МБ')
      if (PROF.photo) await sb.storage.from('photos').remove([PROF.photo])
      const path = `teacher-${crypto.randomUUID()}.${f.type === 'image/png' ? 'png' : 'jpg'}`
      const up = await sb.storage.from('photos').upload(path, f, { contentType: f.type })
      if (up.error) return toast(up.error.message)
      PROF = { ...PROF, photo: path }
      await sb.from('site_profile').upsert({ id: 1, data: PROF })
      await log('Обновлено фото'); route()
    }
    i.click()
  },
  async dl(t) {
    const { data: m } = await sb.from('materials').select('url,file_path').eq('id', t.dataset.id).single()
    if (m.url) return window.open(m.url, '_blank', 'noopener')
    const { data, error } = await sb.storage.from('materials').createSignedUrl(m.file_path, 60, { download: true })
    error ? toast('Нет доступа к файлу') : (location.href = data.signedUrl)
  },
  async dlach(t) {
    const { data, error } = await sb.storage.from('materials').createSignedUrl(t.dataset.path, 60, { download: true })
    error ? toast('Нет доступа к файлу') : (location.href = data.signedUrl)
  },
  print: () => window.print(),
  openup: () => openUp([], true),
  uc: () => $('#up').close(),
  ugo: doUp,
  async impst() {
    let n = 0; const rows = []
    for (const l of $('#sl').value.split('\n').map((x) => x.trim()).filter(Boolean)) { const [a, b, c] = l.split(/[;\t]/).map((x) => x.trim()); if (a && !D.students.some((s) => norm(s.full_name) === norm(a)) && !rows.some((r) => norm(r.full_name) === norm(a))) rows.push({ full_name: a, group_name: b || '', specialty: c || '' }) }
    if (rows.length) { await sb.from('students').insert(rows); n = rows.length; await log('Импорт студентов: ' + n); await loadD() }
    Q.forEach((q) => { if (!q.err && !q.student) { q.student = autoStudent(q.f.name); q.auto = !!q.student } }); $('#sl').value = ''
    renderUp(n ? `Добавлено студентов: ${n}` : 'Новых студентов не найдено')
  },
  async delm(t) {
    if (!confirm('Удалить материал?')) return
    const { data: m } = await sb.from('materials').select('title,file_path').eq('id', t.dataset.id).single()
    if (m.file_path) await sb.storage.from('materials').remove([m.file_path])
    await sb.from('materials').delete().eq('id', t.dataset.id); await log('Удалён: ' + m.title); route()
  },
  async ren(t) { const n = prompt('Новое название'); if (!n) return; await sb.from('materials').update({ title: n }).eq('id', t.dataset.id); await log('Переименован: ' + n); route() },
  async vis(t) { const { data: m } = await sb.from('materials').select('is_public').eq('id', t.dataset.id).single(); await sb.from('materials').update({ is_public: !m.is_public }).eq('id', t.dataset.id); route() },
  async arch(t) { const to = t.dataset.v !== 'true'; await sb.from('students').update({ archived: to, archived_at: to ? new Date().toISOString() : null }).eq('id', t.dataset.id); await log(to ? 'Студент в архив' : 'Студент из архива'); route() },
  async delach(t) { const { data } = await sb.from('achievements').select('file_path').eq('id', t.dataset.id).single(); if (data?.file_path) await sb.storage.from('materials').remove([data.file_path]); await sb.from('achievements').delete().eq('id', t.dataset.id); route() },
  async deln(t) { await sb.from('news').delete().eq('id', t.dataset.id); route() },
  async exp(t) {
    const { kind, from, to } = t.dataset
    if (kind === 'achievements') { let q = sb.from('achievements').select('*, students(full_name)').order('achieved_on'); if (from) q = q.gte('achieved_on', from).lte('achieved_on', to); const { data } = await q; csv('achievements.csv', [['Название', 'Вид', 'Уровень', 'Дата', 'Студент', 'Описание'], ...(data || []).map((a) => [a.title, a.kind, a.level, a.achieved_on, a.students?.full_name || 'преподаватель', a.description])]) }
    else { let q = sb.from('materials').select(MS).order('created_at'); if (from) q = q.gte('created_at', from).lte('created_at', to + 'T23:59:59'); const { data } = await q; csv('materials.csv', [['Название', 'Тип', 'Дисциплина', 'Студент', 'Дата', 'Компетенции', 'Статус', 'Комментарий'], ...(data || []).map((m) => [m.title, TN[m.type], m.subjects?.name, m.students?.full_name, m.created_at.slice(0, 10), (m.competencies || []).join(', '), ST[m.status], m.comment])]) }
  },
  async backup() {
    const out = { created_at: new Date().toISOString() }
    for (const t of ['profiles', 'site_profile', 'subjects', 'categories', 'students', 'materials', 'achievements', 'news', 'activity_log']) out[t] = (await sb.from(t).select('*')).data || []
    save(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }), `backup-${today()}.json`)
  },
  async out() { await sb.auth.signOut(); me = {}; location.hash = '#home'; route() },
}
document.addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (t && A[t.dataset.act]) { e.preventDefault(); A[t.dataset.act](t) } else if (e.target.id === 'udrop') $('#ufi').click(); const x = e.target.closest('[data-qx]'); if (x) { Q.splice(+x.dataset.qx, 1); renderUp() } })

// ---------- формы ----------
const F = {
  async login(d) { const { error } = await sb.auth.signInWithPassword({ email: d.get('email'), password: d.get('password') }); if (error) return toast('Неверный email или пароль'); await loadMe(); location.hash = me.role === 'teacher' ? '#teacher' : me.role === 'college_admin' ? '#college' : '#home'; route() },
  async forgot(d) { await sb.auth.resetPasswordForEmail(d.get('email'), { redirectTo: location.origin + location.pathname }); toast('Если такой аккаунт есть, письмо отправлено') },
  async reset(d) { if (d.get('p1') !== d.get('p2')) return toast('Пароли не совпадают'); const { error } = await sb.auth.updateUser({ password: d.get('p1') }); toast(error ? 'Не удалось сменить пароль' : 'Пароль изменён'); if (!error) location.hash = '#home' },
  async chpw(d) {
    if (d.get('p1') !== d.get('p2')) return toast('Пароли не совпадают')
    const { error: e1 } = await sb.auth.signInWithPassword({ email: me.user.email, password: d.get('old') }); if (e1) return toast('Текущий пароль неверен')
    const { error } = await sb.auth.updateUser({ password: d.get('p1') }); toast(error ? 'Не удалось сменить пароль' : 'Пароль изменён')
  },
  async profile(d) {
    const em = String(d.get('email') || '').trim(); if (em && !/^\S+@\S+\.\S+$/.test(em)) return toast('Проверьте email')
    const data = { ...PROF }; for (const [k, v] of d.entries()) if (k in DP && k !== 'photo') data[k] = String(v).trim()
    const { error } = await sb.from('site_profile').upsert({ id: 1, data }); if (error) return toast(error.message)
    PROF = data; await log('Обновлены данные профиля'); toast('Данные сохранены'); nav(); route()
  },
  async link(d) { let h; try { h = new URL(d.get('url')).hostname } catch { return toast('Некорректная ссылка') }
    await sb.from('materials').insert({ title: d.get('title') || h, type: 'link', url: d.get('url'), subject_id: d.get('subject') || null, tags: tagsOf(d.get('tags')), is_public: true, uploaded_by: me.name }); await log('Добавлена ссылка: ' + h); route() },
  async ach(d) {
    const s = d.get('student') || null, f = d.get('file'); let file_path = null
    if (f && f.size > 0) {
      if (f.size > MAX) return toast('Файл больше 50 МБ')
      file_path = `ach-${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${f.name.split('.').pop().toLowerCase()}`
      const up = await sb.storage.from('materials').upload(file_path, f, { contentType: f.type || undefined })
      if (up.error) return toast(up.error.message)
    }
    await sb.from('achievements').insert({ title: d.get('title'), kind: d.get('kind'), level: d.get('level'), achieved_on: d.get('date'), description: d.get('desc') || '', url: d.get('url') || null, file_path, student_id: s, is_public: !s })
    await log('Достижение: ' + d.get('title')); route()
  },
  async student(d) { await sb.from('students').insert({ full_name: d.get('name'), group_name: d.get('group'), specialty: d.get('spec') }); await log('Новый студент: ' + d.get('name')); route() },
  async subject(d) { await sb.from('subjects').insert({ name: d.get('name'), description: d.get('desc') }); route() },
  async news(d) { await sb.from('news').insert({ title: d.get('title'), body: d.get('body') }); await log('Новость: ' + d.get('title')); route() },
  async review(d, f) { const { error } = await sb.rpc('review_material', { mid: f.dataset.id, new_status: d.get('status'), note: d.get('comment') || '' }); toast(error ? 'Не удалось сохранить' : 'Отметка сохранена'); if (!error) route() },
}
document.addEventListener('submit', async (e) => {
  const f = e.target
  if (f.dataset.filter) { e.preventDefault(); goFilter(f) } else if (f.dataset.f && F[f.dataset.f]) { e.preventDefault(); try { await F[f.dataset.f](new FormData(f), f) } catch (x) { toast(x.message) } }
})
function goFilter(f) { const u = new URLSearchParams(); new FormData(f).forEach((v, k) => v && u.set(k, v)); const h = '#' + f.dataset.filter + (u.toString() ? '?' + u : ''); h === location.hash ? route() : (location.hash = h) }
document.addEventListener('change', async (e) => {
  const t = e.target, f = t.closest('form[data-filter]'); if (f) return goFilter(f)
  if (t.id === 'ufi') { openUp(t.files); t.value = '' }
  if (t.dataset.qs != null) { Q[+t.dataset.qs].student = t.value; Q[+t.dataset.qs].auto = false; renderUp() }
  if (t.dataset.qt != null) Q[+t.dataset.qt].tags = tagsOf(t.value)
  if (t.id === 'tph' || t.dataset.sph) {
    const f2 = t.files[0]; if (!f2) return
    if (!/^image\/(jpeg|png)$/.test(f2.type) || f2.size > 5 * 1024 * 1024) return toast('Нужен JPG или PNG до 5 МБ')
    const path = `${t.dataset.sph || 'teacher'}-${crypto.randomUUID()}.${f2.type === 'image/png' ? 'png' : 'jpg'}`, up = await sb.storage.from('photos').upload(path, f2, { contentType: f2.type })
    if (up.error) return toast(up.error.message)
    if (t.dataset.sph) await sb.from('students').update({ photo: path }).eq('id', t.dataset.sph)
    else { PROF = { ...PROF, photo: path }; await sb.from('site_profile').upsert({ id: 1, data: PROF }) }
    await log('Обновлено фото'); route()
  }
})
;['dragover', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { if (!e.target.closest('#udrop')) return; e.preventDefault(); if (ev === 'drop') openUp(e.dataTransfer.files) }))

// ---------- навигация ----------
function nav() {
  const h = location.hash.slice(1).split(/[?/]/)[0] || 'home'
  const L = [['home', 'Главная'], ['about', 'Обо мне'], ['subjects', 'Дисциплины'], ['students', 'Студенты'], ['materials', 'Материалы'], ['achievements', 'Достижения'], ['news', 'Новости']]
  if (me.role === 'teacher') L.push(['teacher', 'Панель']); if (me.role === 'college_admin') L.push(['college', 'Кабинет'])
  $('#nav').innerHTML = L.map(([k, n]) => `<a href="#${k}" class="${h === k || (k === 'students' && (h === 'student' || h === 'archive')) ? 'on' : ''}">${n}</a>`).join('')
  $('#who').innerHTML = me.user ? `<a href="#account">${esc(me.name)}</a> <button class="btn g s" data-act="out">Выйти</button>` : '<a class="btn s" href="#login">Войти</a>'
  $('#logo').textContent = shortName() + ' · КИК'; document.title = 'Портфолио — ' + shortName()
}
async function route() {
  const [page, arg] = location.hash.slice(1).split('?')[0].split('/'), a = $('#app')
  a.innerHTML = '<p class="mut">Загрузка…</p>'; nav()
  try { a.innerHTML = await (V[page || 'home'] || V.home)(arg) } catch (e) { a.innerHTML = `<p class="err">Ошибка: ${esc(e.message)}</p>` }
  nav(); scrollTo(0, 0)
}
addEventListener('hashchange', route)
sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') setTimeout(async () => { await loadMe(); location.hash = '#reset'; route() }, 0) })
;(async () => { if (CFG.SUPABASE_URL.includes('ВАШ-')) { $('#app').innerHTML = '<p class="err">Откройте файл config.js и впишите адрес проекта и ключ Supabase.</p>'; return } await loadMe(); await loadProfile(); route() })()
