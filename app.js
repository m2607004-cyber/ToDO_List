(() => {
  'use strict';

  // 背景の色：開くたびにブラウン系（ベージュ〜茶色〜テラコッタ）からランダムに選ぶ
  (function randomBrownBackground() {
    const rand = (min, max) => min + Math.random() * (max - min);
    const root = document.documentElement.style;
    root.setProperty('--h1', rand(18, 38).toFixed(0));        // 色相：赤みの茶〜黄みの茶
    root.setProperty('--s1', `${rand(25, 45).toFixed(0)}%`); // 彩度：おちついた色
    root.setProperty('--l1', `${rand(45, 75).toFixed(0)}%`); // 明るさ：茶色〜ベージュ
  })();

  const STORAGE_KEY = 'todo-list.v1';
  const TAB_KEY = 'todo-list.tab';
  const CAL_MODE_KEY = 'todo-list.calmode';
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
  const MAX_TITLES_IN_CELL = 2;
  const HOUR_PX = 120;     // 日表示の 1 時間あたりの高さ
  const DEFAULT_MINUTES = 60;  // 終了時刻なしの予定の表示上の長さ

  const $ = (id) => document.getElementById(id);

  // タスクタブ
  const form = $('todo-form');
  const input = $('todo-input');
  const dueInput = $('todo-due');
  const list = $('todo-list');
  const empty = $('empty');
  const count = $('count');
  const clearBtn = $('clear-completed');
  const filterBtns = document.querySelectorAll('.filters button');
  const dateChip = $('date-chip');
  const dateChipLabel = $('date-chip-label');
  const clearDateBtn = $('clear-date');

  // カレンダータブ（月表示）
  const calTitle = $('cal-title');
  const calDays = $('cal-days');
  const monthView = $('month-view');
  const yearView = $('year-view');
  const prevBtn = $('prev-month');
  const nextBtn = $('next-month');
  const todayBtn = $('today-btn');
  const modeBtns = document.querySelectorAll('[data-cal-mode]');
  const alldayForm = $('allday-form');
  const alldayText = $('allday-text');
  const alldayDate = $('allday-date');
  const alldayYearly = $('allday-yearly');
  const eventListTitle = $('event-list-title');
  const eventList = $('event-list');
  const eventEmpty = $('event-empty');

  // スケジュールタブ（1日の時間ごとの予定）
  const dayPanel = $('panel-day');
  const dayTitle = $('day-title');
  const dayForm = $('day-form');
  const dayText = $('day-text');
  const dayStart = $('day-start');
  const dayEnd = $('day-end');
  const dayRepeat = $('day-repeat');
  const dayDays = $('day-days');
  const daySkipHoliday = $('day-skip-holiday');
  const dayDayBoxes = dayDays.querySelectorAll('input[type="checkbox"][value]');
  const allday = $('allday');
  const alldayList = $('allday-list');
  const timeline = $('timeline');
  const tlGrid = $('tl-grid');

  const tabBtns = document.querySelectorAll('.tabs [role="tab"]');

  let todos = load();
  let filter = 'all';
  let listDate = null;  // タスク一覧の日付絞り込み（'YYYY-MM-DD' または null）
  let dayDate = todayKey(); // スケジュールタブで表示中の日付
  const now = new Date();
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth(); // 0-11
  let calMode = 'month';           // 'month'（月ごと）または 'year'（1年）
  try { if (localStorage.getItem(CAL_MODE_KEY) === 'year') calMode = 'year'; } catch { /* 無視 */ }

  dueInput.value = toKey(now);
  alldayDate.value = toKey(now);

  // ---------- 日付・時刻ユーティリティ ----------

  function toKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function fromKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(key, n) {
    const d = fromKey(key);
    d.setDate(d.getDate() + n);
    return toKey(d);
  }

  function holidayName(key) {
    return window.JapaneseHolidays ? window.JapaneseHolidays.name(key) : '';
  }

  function todayKey() {
    return toKey(new Date());
  }

  function formatDate(key, withYear = false) {
    const d = fromKey(key);
    const base = `${d.getMonth() + 1}月${d.getDate()}日（${WEEKDAYS[d.getDay()]}）`;
    return withYear ? `${d.getFullYear()}年${base}` : base;
  }

  // 'HH:MM' → 分
  function toMinutes(t) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  }

  // 'HH:MM' → 'H:MM'
  function formatTime(t) {
    return t ? t.replace(/^0(\d)/, '$1') : '';
  }

  function formatRange(t) {
    if (!t.start) return '';
    return t.end ? `${formatTime(t.start)}〜${formatTime(t.end)}` : formatTime(t.start);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  // 開始・終了の組み合わせを整える（終了だけ／終了が開始以前なら終了を消す）
  function normalizeTimes(start, end) {
    if (!start) return { start: '', end: '' };
    if (end && toMinutes(end) <= toMinutes(start)) end = '';
    return { start, end: end || '' };
  }

  // ---------- 保存 ----------

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!Array.isArray(data)) return [];
      // kind: 'task'（タスクタブ）または 'event'（スケジュールタブの予定）
      // 以前のデータは、時刻があれば予定、なければタスクとして扱う
      return data.map(t => ({ due: '', start: '', end: '', kind: t.start ? 'event' : 'task', ...t }));
    } catch {
      return [];
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    } catch {
      /* ストレージが使えない環境ではメモリ上のみで動作 */
    }
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function addTodo(kind, text, due, start, end, extra = {}) {
    todos.push({ id: newId(), kind, text, completed: false, due, ...normalizeTimes(start, end), ...extra });
    save();
    render();
  }

  const isTask = (t) => t.kind === 'task';
  const isEvent = (t) => t.kind === 'event';
  const isAllday = (t) => t.kind === 'allday'; // カレンダータブのイベント（誕生日・遠足など）
  const isDone = (t) => isTask(t) && t.completed; // 完了はタスクだけ

  // その日に当たるイベント（「毎年」のくり返しを含む）
  function alldayOn(key) {
    return todos.filter(t => isAllday(t) && t.due && (
      t.due === key ||
      (t.repeat === 'yearly' && t.due.slice(5) === key.slice(5) && t.due <= key)));
  }

  // スケジュールの予定がその日にあるか（くり返しを含む）
  const REPEAT_LABELS = {
    daily: '毎日', weekdays: '平日', school: '平日（祝日は休み）', weekly: '毎週',
  };

  function repeatLabel(t) {
    if (t.repeat !== 'days') return REPEAT_LABELS[t.repeat] || '';
    const names = [...(t.days || [])].sort().map(d => '日月火水木金土'[d]).join('・');
    return `毎週 ${names}` + (t.skipHoliday ? '（祝日は休み）' : '');
  }

  function occursOn(t, key) {
    if (!t.repeat) return t.due === key;
    if (!t.due || key < t.due) return false;
    if (t.until && key > t.until) return false;
    if (t.skip && t.skip.includes(key)) return false;
    const dow = fromKey(key).getDay();
    switch (t.repeat) {
      case 'daily': return true;
      case 'weekdays': return dow >= 1 && dow <= 5;
      case 'school': return dow >= 1 && dow <= 5 && !holidayName(key);
      case 'weekly': return dow === fromKey(t.due).getDay();
      case 'days': return (t.days || []).includes(dow) && !(t.skipHoliday && holidayName(key));
      default: return t.due === key;
    }
  }

  function eventsOn(key) {
    return todos.filter(t => isEvent(t) && occursOn(t, key));
  }

  // カレンダー用：その日の「未完了タスク数」「イベント数」
  function dayStats(items) {
    const openTasks = items.filter(t => isTask(t) && !t.completed).length;
    const alldays = items.filter(isAllday).length;
    return { openTasks, alldays, active: openTasks + alldays };
  }

  // カレンダーのマス内の並び：イベント → 未完了タスク → 完了タスク
  function byCalendarOrder(a, b) {
    return (isAllday(b) - isAllday(a)) || (isDone(a) - isDone(b)) || byDueAndTime(a, b);
  }

  function calendarLabel(t) {
    if (isTask(t)) return (t.completed ? '✓ ' : '☐ ') + t.text;
    return t.text;
  }

  // カレンダーのマスに出すもの：その日のイベント＋期日のタスク
  function itemsOn(key, byDate) {
    return [...alldayOn(key), ...(byDate.get(key) || [])];
  }

  function removeTodo(id) {
    todos = todos.filter(t => t.id !== id);
    save();
    render();
  }

  // 「毎年」のイベントは全部の年から消えるので確認する
  function removeWithConfirm(t) {
    if (isAllday(t) && t.repeat === 'yearly' &&
        !confirm(`「${t.text}」は毎年のイベントです。すべての年から削除しますか？`)) return;
    removeTodo(t.id);
  }

  function setCompleted(todo, completed) {
    todo.completed = completed;
    save();
    render();
  }

  // 期日の早い順（期日なしは最後）→ 開始時刻順（時刻なしは先頭）
  function byDueAndTime(a, b) {
    if (a.due !== b.due) {
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due < b.due ? -1 : 1;
    }
    if (a.start === b.start) return 0;
    if (!a.start) return -1;
    if (!b.start) return 1;
    return a.start < b.start ? -1 : 1;
  }

  // ---------- 描画 ----------

  function render() {
    renderCalendar();
    renderDayView();
    renderList();
  }

  // ----- カレンダー（月ごと / 1年） -----

  // カレンダーにはタスクだけを表示する（スケジュールの予定は出さない）
  function groupByDate() {
    const byDate = new Map();
    for (const t of todos) {
      if (!isTask(t) || !t.due) continue;
      if (!byDate.has(t.due)) byDate.set(t.due, []);
      byDate.get(t.due).push(t);
    }
    return byDate;
  }

  function renderCalendar() {
    const isYear = calMode === 'year';
    monthView.hidden = isYear;
    yearView.hidden = !isYear;
    modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.calMode === calMode)));
    prevBtn.setAttribute('aria-label', isYear ? '前の年' : '前の月');
    nextBtn.setAttribute('aria-label', isYear ? '次の年' : '次の月');
    todayBtn.textContent = isYear ? '今年' : '今月';
    if (isYear) renderYear(); else renderMonth();
    renderEventList();
  }

  // 表示中の月（1年表示なら年）のイベント一覧
  function renderEventList() {
    const isYear = calMode === 'year';
    eventListTitle.textContent = isYear ? `${viewYear}年のイベント` : `${viewMonth + 1}月のイベント`;
    const ym = `${viewYear}-${pad2(viewMonth + 1)}`;
    const inPeriod = (key) => isYear ? key.startsWith(`${viewYear}-`) : key.startsWith(ym);

    const rows = [];
    for (const t of todos.filter(isAllday)) {
      if (t.repeat === 'yearly') {
        const key = `${viewYear}-${t.due.slice(5)}`;
        if (key >= t.due && inPeriod(key)) rows.push({ key, t });
      } else if (inPeriod(t.due)) {
        rows.push({ key: t.due, t });
      }
    }
    rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    eventList.textContent = '';
    for (const { key, t } of rows) {
      const li = document.createElement('li');
      li.className = 'event-row';

      const date = document.createElement('button');
      date.type = 'button';
      date.className = 'event-date';
      date.textContent = formatDate(key);
      date.setAttribute('aria-label', `${formatDate(key)}のスケジュールを開く`);
      date.addEventListener('click', () => openDay(key));

      const text = document.createElement('span');
      text.className = 'event-text';
      text.textContent = t.text;

      li.append(date, text);
      if (t.repeat === 'yearly') {
        const tag = document.createElement('span');
        tag.className = 'event-tag';
        tag.textContent = '毎年';
        li.appendChild(tag);
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'delete';
      del.textContent = '×';
      del.setAttribute('aria-label', `「${t.text}」を削除`);
      del.addEventListener('click', () => removeWithConfirm(t));
      li.appendChild(del);

      eventList.appendChild(li);
    }
    eventEmpty.hidden = rows.length > 0;
  }

  function renderYear() {
    calTitle.textContent = `${viewYear}年`;
    yearView.textContent = '';

    const byDate = groupByDate();
    const today = todayKey();

    for (let m = 0; m < 12; m++) {
      const box = document.createElement('div');
      box.className = 'mini-month';

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'mini-title';
      if (viewYear === new Date().getFullYear() && m === new Date().getMonth()) head.classList.add('current');
      head.textContent = `${m + 1}月`;
      head.setAttribute('aria-label', `${m + 1}月を月ごとの表示で開く`);
      head.addEventListener('click', () => {
        viewMonth = m;
        setCalMode('month');
      });
      box.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'mini-grid';
      WEEKDAYS.forEach((w, i) => {
        const s = document.createElement('span');
        s.className = 'mini-wd' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '');
        s.textContent = w;
        s.setAttribute('aria-hidden', 'true');
        grid.appendChild(s);
      });

      const firstWeekday = new Date(viewYear, m, 1).getDay();
      for (let i = 0; i < firstWeekday; i++) grid.appendChild(document.createElement('span'));

      const daysInMonth = new Date(viewYear, m + 1, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(viewYear, m, d);
        const key = toKey(date);
        const dayTodos = itemsOn(key, byDate);
        const { openTasks, alldays, active } = dayStats(dayTodos);

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'mini-day';
        cell.textContent = d;
        if (date.getDay() === 0) cell.classList.add('sun');
        if (date.getDay() === 6) cell.classList.add('sat');
        if (key === today) cell.classList.add('today');
        if (openTasks > 0 && key < today) cell.classList.add('overdue');
        else if (active > 0) cell.classList.add('has-tasks');
        if (alldays > 0) cell.classList.add('has-allday');
        else if (dayTodos.length) cell.classList.add('done-only');
        const holiday = holidayName(key);
        if (holiday) cell.classList.add('holiday');

        const label = `${m + 1}月${d}日` + (holiday ? `（${holiday}）` : '') + (dayTodos.length ? `、${dayTodos.length}件` : '');
        cell.setAttribute('aria-label', label);
        cell.title = dayTodos.length
          ? `${label}\n` + [...dayTodos].sort(byCalendarOrder).map(calendarLabel).join('\n')
          : label;
        cell.addEventListener('click', () => openDay(key));
        grid.appendChild(cell);
      }

      box.appendChild(grid);
      yearView.appendChild(box);
    }
  }

  function renderMonth() {
    calTitle.textContent = `${viewYear}年${viewMonth + 1}月`;
    calDays.textContent = '';

    const byDate = groupByDate();
    const today = todayKey();
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

    for (let i = 0; i < cells; i++) {
      const date = new Date(viewYear, viewMonth, 1 - firstWeekday + i);
      const key = toKey(date);
      const dayTodos = itemsOn(key, byDate);
      const { openTasks, alldays, active } = dayStats(dayTodos);

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-day';
      if (date.getMonth() !== viewMonth) cell.classList.add('other-month');
      if (date.getDay() === 0) cell.classList.add('sun');
      if (date.getDay() === 6) cell.classList.add('sat');
      if (key === today) cell.classList.add('today');
      if (openTasks > 0 && key < today) cell.classList.add('overdue');
      const holiday = holidayName(key);
      if (holiday) cell.classList.add('holiday');
      cell.setAttribute('aria-label',
        formatDate(key) + (holiday ? ` ${holiday}` : '') +
        `、イベント${alldays}件、未完了タスク${openTasks}件。押すとその日のスケジュールを表示`);

      const head = document.createElement('span');
      head.className = 'cal-head';
      const num = document.createElement('span');
      num.className = 'cal-num';
      num.textContent = date.getDate();
      head.appendChild(num);
      if (holiday) {
        const hn = document.createElement('span');
        hn.className = 'cal-holiday';
        hn.textContent = holiday;
        head.appendChild(hn);
      }
      cell.appendChild(head);

      if (dayTodos.length) {
        const sorted = [...dayTodos].sort(byCalendarOrder);
        const titles = document.createElement('span');
        titles.className = 'cal-titles';
        for (const t of sorted.slice(0, MAX_TITLES_IN_CELL)) {
          const s = document.createElement('span');
          s.className = 'cal-task' + (isTask(t) ? ' is-todo' : ' is-allday') + (isDone(t) ? ' done' : '');
          s.textContent = calendarLabel(t);
          titles.appendChild(s);
        }
        if (sorted.length > MAX_TITLES_IN_CELL) {
          const more = document.createElement('span');
          more.className = 'cal-more';
          more.textContent = `+${sorted.length - MAX_TITLES_IN_CELL}`;
          titles.appendChild(more);
        }
        cell.appendChild(titles);

        // スマホ幅ではタイトルの代わりに件数バッジを表示
        const badge = document.createElement('span');
        badge.className = 'cal-badge' + (active ? '' : ' done');
        badge.textContent = active || '✓';
        cell.appendChild(badge);
      }

      cell.addEventListener('click', () => openDay(key));
      calDays.appendChild(cell);
    }
  }

  // ----- 日表示（時間ごとの予定） -----

  function renderDayView() {
    const today = todayKey();
    dayTitle.textContent = formatDate(dayDate, true);
    dayTitle.classList.toggle('is-today', dayDate === today);
    const holiday = holidayName(dayDate);
    if (holiday) {
      const badge = document.createElement('span');
      badge.className = 'holiday-badge';
      badge.textContent = holiday;
      dayTitle.appendChild(badge);
    }

    const dayTodos = eventsOn(dayDate);

    // 時間指定なし
    const untimed = [...alldayOn(dayDate), ...dayTodos.filter(t => !t.start)];
    alldayList.textContent = '';
    for (const t of untimed) alldayList.appendChild(renderAlldayItem(t));
    allday.hidden = untimed.length === 0;

    // タイムライン
    tlGrid.textContent = '';
    tlGrid.style.height = `${24 * HOUR_PX}px`;
    tlGrid.style.setProperty("--tl-step", `${HOUR_PX / 6}px`); // 10 分ごとの横線の間隔

    for (let h = 0; h < 24; h++) {
      const slot = document.createElement('div');
      slot.className = 'tl-slot';
      slot.style.top = `${h * HOUR_PX}px`;
      slot.style.height = `${HOUR_PX}px`;

      const label = document.createElement('span');
      label.className = 'tl-label';
      label.textContent = `${h}:00`;
      slot.appendChild(label);

      tlGrid.appendChild(slot);
    }

    const events = document.createElement('div');
    events.className = 'tl-events';
    for (const { todo, col, cols } of layoutEvents(dayTodos.filter(t => t.start))) {
      events.appendChild(renderEvent(todo, col, cols));
    }
    tlGrid.appendChild(events);

    if (dayDate === today) {
      const d = new Date();
      const line = document.createElement('div');
      line.className = 'tl-now';
      line.style.top = `${(d.getHours() * 60 + d.getMinutes()) / 60 * HOUR_PX}px`;
      tlGrid.appendChild(line);
    }
  }

  function eventRange(t) {
    const start = toMinutes(t.start);
    const end = t.end ? toMinutes(t.end) : Math.min(start + DEFAULT_MINUTES, 24 * 60);
    return { start, end: Math.max(end, start + 10) }; // 最短でも 10 分（横線 1 マス）で表示
  }

  // 重なる予定を横に並べるための列割り当て
  function layoutEvents(items) {
    const sorted = items
      .map(todo => ({ todo, ...eventRange(todo) }))
      .sort((a, b) => a.start - b.start || b.end - a.end);

    const result = [];
    let cluster = [];
    let colEnds = [];
    let clusterEnd = -1;

    const flush = () => {
      for (const ev of cluster) ev.cols = colEnds.length;
      result.push(...cluster);
      cluster = [];
      colEnds = [];
    };

    for (const ev of sorted) {
      if (ev.start >= clusterEnd && cluster.length) flush();
      let col = colEnds.findIndex(end => end <= ev.start);
      if (col === -1) { col = colEnds.length; colEnds.push(ev.end); } else { colEnds[col] = ev.end; }
      ev.col = col;
      cluster.push(ev);
      clusterEnd = Math.max(clusterEnd, ev.end);
    }
    if (cluster.length) flush();
    return result;
  }

  function renderEvent(todo, col, cols) {
    const { start, end } = eventRange(todo);
    const el = document.createElement('div');
    el.className = 'tl-event';
    el.style.top = `${start / 60 * HOUR_PX}px`;
    el.style.height = `${Math.max((end - start) / 60 * HOUR_PX - 2, 16)}px`;
    el.style.left = `calc(${col / cols * 100}% + 2px)`;
    el.style.width = `calc(${100 / cols}% - 4px)`;
    if (end - start < 25) el.classList.add('short');

    const body = document.createElement('div');
    body.className = 'tl-event-body';
    const time = document.createElement('span');
    time.className = 'tl-event-time';
    time.textContent = formatRange(todo) + (todo.repeat ? ' ↻' : '');
    if (todo.repeat) time.title = `くり返し：${repeatLabel(todo)}`;
    const text = document.createElement('span');
    text.className = 'tl-event-text';
    text.textContent = todo.text;
    body.append(time, text);
    el.title = `${formatRange(todo)} ${todo.text}`;

    if (todo.color) el.dataset.color = todo.color;

    // 予定をタップすると全文が見られ、背景色も選べる
    body.tabIndex = 0;
    body.setAttribute('role', 'button');
    body.setAttribute('aria-label', `「${todo.text}」の詳細と色`);
    body.addEventListener('click', (e) => { e.stopPropagation(); openColorPicker(todo, el); });
    body.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openColorPicker(todo, el); }
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'delete';
    del.textContent = '×';
    del.setAttribute('aria-label', `「${todo.text}」を削除`);
    del.addEventListener('click', (e) => {
      if (!todo.repeat) { removeTodo(todo.id); return; }
      e.stopPropagation();
      openDeleteMenu(todo, el);
    });

    el.append(body, del);
    return el;
  }

  // くり返しの予定の削除：この日だけ／この日以降／すべて
  function openDeleteMenu(todo, anchor) {
    const key = dayDate;
    const menu = document.createElement('div');
    menu.className = 'popover delete-menu';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', `「${todo.text}」の削除`);

    const note = document.createElement('p');
    note.className = 'popover-note';
    note.textContent = `くり返しの予定（${repeatLabel(todo)}）です`;
    menu.appendChild(note);

    const actions = [
      ['この日だけ削除', () => { todo.skip = [...(todo.skip || []), key]; }],
      ['この日以降を削除', () => {
        if (key <= todo.due) todos = todos.filter(t => t.id !== todo.id);
        else todo.until = addDays(key, -1);
      }],
      ['すべての回を削除', () => { todos = todos.filter(t => t.id !== todo.id); }],
    ];
    for (const [label, fn] of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'danger-btn';
      b.textContent = label;
      b.addEventListener('click', () => { fn(); save(); closeColorPicker(); render(); });
      menu.appendChild(b);
    }
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'やめる';
    cancel.addEventListener('click', closeColorPicker);
    menu.appendChild(cancel);

    showPopover(menu, anchor);
  }

  // ----- 予定の背景色 -----

  const EVENT_COLORS = [
    { key: '', name: '青' },
    { key: 'red', name: '赤' },
    { key: 'orange', name: 'オレンジ' },
    { key: 'yellow', name: '黄' },
    { key: 'green', name: '緑' },
    { key: 'purple', name: '紫' },
    { key: 'pink', name: 'ピンク' },
    { key: 'gray', name: 'グレー' },
  ];

  let colorPicker = null;

  function closeColorPicker() {
    if (colorPicker) { colorPicker.remove(); colorPicker = null; }
  }

  function openColorPicker(todo, anchor) {
    closeColorPicker();
    const picker = document.createElement('div');
    picker.className = 'popover color-picker';
    picker.setAttribute('role', 'dialog');
    picker.setAttribute('aria-label', `「${todo.text}」の詳細と色`);

    // 予定の全文（横に並んで切れていても、ここで全部読める）
    const detail = document.createElement('div');
    detail.className = 'event-detail';
    const dTime = document.createElement('span');
    dTime.className = 'event-detail-time';
    dTime.textContent = formatRange(todo) + (todo.repeat ? `　↻ ${repeatLabel(todo)}` : '');
    const dText = document.createElement('span');
    dText.className = 'event-detail-text';
    dText.textContent = todo.text;
    detail.append(dTime, dText);
    picker.appendChild(detail);

    for (const c of EVENT_COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch';
      if (c.key) sw.dataset.color = c.key;
      sw.title = c.name;
      sw.setAttribute('aria-label', c.name);
      sw.setAttribute('aria-pressed', String((todo.color || '') === c.key));
      sw.addEventListener('click', () => {
        if (c.key) todo.color = c.key; else delete todo.color;
        save();
        closeColorPicker();
        render();
      });
      picker.appendChild(sw);
    }
    showPopover(picker, anchor);
  }

  // 予定のすぐ下（入らなければ上）に小さな窓を出す
  function showPopover(picker, anchor) {
    closeColorPicker();
    picker.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(picker);
    colorPicker = picker;

    const r = anchor.getBoundingClientRect();
    const pw = picker.offsetWidth;
    const ph = picker.offsetHeight;
    const vw = document.documentElement.clientWidth;
    picker.style.width = `${pw}px`; // 位置をずらしても折り返さないよう幅を固定
    const left = Math.max(8, Math.min(r.left, vw - pw - 8));
    let top = r.top + Math.min(r.height, 48) + 4;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 4);
    picker.style.left = `${left + window.scrollX}px`;
    picker.style.top = `${top + window.scrollY}px`;
    const current = picker.querySelector('[aria-pressed="true"], button');
    if (current) current.focus();
  }

  document.addEventListener('click', closeColorPicker);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeColorPicker(); });

  function renderAlldayItem(todo) {
    const li = document.createElement('li');
    li.className = 'allday-item' + (isAllday(todo) ? ' is-allday' : '');

    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = todo.text;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'delete';
    del.textContent = '×';
    del.setAttribute('aria-label', `「${todo.text}」を削除`);
    del.addEventListener('click', () => removeWithConfirm(todo));

    li.append(text, del);
    return li;
  }

  // 指定した日のスケジュールを表示（カレンダーの日付クリックなどから）
  function openDay(key) {
    dayDate = key;
    const d = fromKey(key);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    dayStart.value = '';
    dayEnd.value = '';
    renderCalendar();
    renderDayView();
    showTab('day');
  }

  // 今日なら現在時刻の少し前、それ以外は最初の予定（なければ 8 時）までスクロール
  function scrollTimeline() {
    let minutes;
    if (dayDate === todayKey()) {
      const d = new Date();
      minutes = d.getHours() * 60 + d.getMinutes() - 60;
    } else {
      const starts = eventsOn(dayDate).filter(t => t.start).map(t => toMinutes(t.start));
      minutes = starts.length ? Math.min(...starts) - 30 : 8 * 60;
    }
    timeline.scrollTop = Math.max(0, minutes / 60 * HOUR_PX);
  }

  // ----- タスク一覧 -----

  function renderList() {
    list.textContent = '';
    const today = todayKey();

    const tasks = todos.filter(isTask);
    const visible = tasks
      .filter(t =>
        filter === 'active' ? !t.completed :
        filter === 'completed' ? t.completed : true)
      .filter(t => !listDate || t.due === listDate)
      .sort(byDueAndTime);

    for (const todo of visible) {
      list.appendChild(renderItem(todo, today));
    }

    dateChip.hidden = !listDate;
    if (listDate) dateChipLabel.textContent = `${formatDate(listDate)} のタスク`;

    empty.hidden = visible.length > 0;
    empty.textContent = listDate ? 'この日のタスクはありません' : 'タスクはありません';

    const remaining = tasks.filter(t => !t.completed).length;
    count.textContent = `${remaining} 件の未完了タスク`;
    clearBtn.hidden = !tasks.some(t => t.completed);
  }

  function renderItem(todo, today) {
    const li = document.createElement('li');
    li.className = 'todo-item' + (todo.completed ? ' completed' : '');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = todo.completed;
    checkbox.setAttribute('aria-label', '完了にする');
    checkbox.addEventListener('change', () => setCompleted(todo, checkbox.checked));

    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = todo.text;
    text.title = 'ダブルクリックで編集';
    text.addEventListener('dblclick', () => startEdit(li, text, todo));

    const meta = document.createElement('span');
    meta.className = 'meta';

    const due = document.createElement('input');
    due.type = 'date';
    due.className = 'due';
    due.value = todo.due || '';
    due.setAttribute('aria-label', '期日を変更');
    if (!todo.completed && todo.due) {
      if (todo.due < today) due.classList.add('overdue');
      else if (todo.due === today) due.classList.add('is-today');
    }
    due.addEventListener('change', () => {
      todo.due = due.value;
      save();
      render();
    });
    meta.appendChild(due);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'delete';
    del.textContent = '×';
    del.setAttribute('aria-label', '削除');
    del.addEventListener('click', () => removeTodo(todo.id));

    li.append(checkbox, text, meta, del);
    return li;
  }

  function startEdit(li, textEl, todo) {
    const edit = document.createElement('input');
    edit.type = 'text';
    edit.className = 'edit';
    edit.value = todo.text;
    edit.maxLength = 200;
    li.replaceChild(edit, textEl);
    edit.focus();
    edit.select();

    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      if (commit) {
        const value = edit.value.trim();
        if (value) {
          todo.text = value;
        } else {
          todos = todos.filter(t => t.id !== todo.id);
        }
        save();
      }
      render();
    };

    edit.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) finish(true);
      if (e.key === 'Escape') finish(false);
    });
    edit.addEventListener('blur', () => finish(true));
  }

  // ---------- タブ ----------

  function showTab(name) {
    tabBtns.forEach(btn => {
      const active = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
      $(btn.getAttribute('aria-controls')).hidden = !active;
    });
    // 表示されてからでないとスクロール位置を設定できない
    if (name === 'day') scrollTimeline();
    try { localStorage.setItem(TAB_KEY, name); } catch { /* 無視 */ }
  }

  tabBtns.forEach((btn, i) => {
    btn.addEventListener('click', () => showTab(btn.dataset.tab));
    // ← → キーでタブ移動
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const next = tabBtns[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabBtns.length) % tabBtns.length];
      showTab(next.dataset.tab);
      next.focus();
    });
  });

  // ---------- メモ ----------

  const MEMO_KEY = 'todo-list.memos';
  const memoList = $('memo-list');
  const memoEmpty = $('memo-empty');
  const memoCount = $('memo-count');

  let memos = (() => {
    try {
      const data = JSON.parse(localStorage.getItem(MEMO_KEY));
      // 日付のないメモは最後に書いた日のメモにする
      return Array.isArray(data) ? data.map(m => ({ date: toKey(new Date(m.updated)), ...m })) : [];
    } catch { return []; }
  })();

  let memoDate = todayKey(); // 表示中のメモの日付
  const memoTitle = $('memo-title');

  // 文字も写真もないメモ
  const isEmptyMemo = (m) => !m.text.trim() && !(m.photos && m.photos.length);

  function removeMemo(memo) {
    memos = memos.filter(m => m.id !== memo.id);
    for (const id of memo.photos || []) deletePhoto(id);
    saveMemos();
  }

  function saveMemos() {
    try { localStorage.setItem(MEMO_KEY, JSON.stringify(memos)); } catch { /* 無視 */ }
  }

  function formatUpdated(ts) {
    const d = new Date(ts);
    const time = `${d.getHours()}:${pad2(d.getMinutes())}`;
    if (toKey(d) === todayKey()) return `今日 ${time}`;
    const md = `${d.getMonth() + 1}月${d.getDate()}日`;
    return (d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}年${md}`) + ` ${time}`;
  }

  // 入力に合わせて高さを伸ばす
  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight + 2}px`;
  }

  function renderMemos() {
    memoTitle.textContent = formatDate(memoDate, true);
    memoTitle.classList.toggle('is-today', memoDate === todayKey());
    const holiday = holidayName(memoDate);
    if (holiday) {
      const badge = document.createElement('span');
      badge.className = 'holiday-badge';
      badge.textContent = holiday;
      memoTitle.appendChild(badge);
    }

    renderMemoCats();

    memoList.textContent = '';
    const dayMemos = memos.filter(m => m.date === memoDate && catOf(m) === memoCat)
      .sort((a, b) => b.updated - a.updated);
    for (const memo of dayMemos) memoList.appendChild(renderMemo(memo));
    memoEmpty.hidden = dayMemos.length > 0;
    memoCount.textContent = dayMemos.length ? `${dayMemos.length} 件` : '';
    requestAnimationFrame(() => memoList.querySelectorAll('textarea').forEach(autoGrow));
  }

  function renderMemo(memo) {
    const li = document.createElement('li');
    li.className = 'memo';

    const ta = document.createElement('textarea');
    ta.value = memo.text;
    ta.rows = 3;
    ta.placeholder = 'メモを入力';
    ta.setAttribute('aria-label', 'メモ');

    const foot = document.createElement('div');
    foot.className = 'memo-foot';
    const stamp = document.createElement('span');
    stamp.textContent = formatUpdated(memo.updated);

    ta.addEventListener('input', () => {
      memo.text = ta.value;
      memo.updated = Date.now();
      stamp.textContent = formatUpdated(memo.updated);
      autoGrow(ta);
      saveMemos();
    });
    // 空のまま離れたメモは消す（写真を選んでいる途中は消さない）
    ta.addEventListener('blur', () => {
      setTimeout(() => {
        if (picking || !memos.includes(memo) || !isEmptyMemo(memo)) return;
        removeMemo(memo);
        renderMemos();
      }, 300);
    });

    // 写真
    const photos = document.createElement('div');
    photos.className = 'memo-photos';
    for (const id of memo.photos || []) photos.appendChild(renderPhoto(memo, id));

    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.multiple = true;
    file.hidden = true;

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'memo-photo-btn';
    addBtn.textContent = '📷 写真';
    addBtn.setAttribute('aria-label', 'このメモに写真を追加');
    addBtn.addEventListener('pointerdown', () => { picking = true; });
    addBtn.addEventListener('mousedown', (e) => e.preventDefault());
    addBtn.addEventListener('click', () => {
      picking = true;
      file.click();
      // 選ばずに閉じたときのために、しばらくしたら解除
      setTimeout(() => { picking = false; }, 60000);
    });

    file.addEventListener('change', async () => {
      picking = false;
      const files = [...file.files];
      file.value = '';
      if (!files.length) return;
      addBtn.disabled = true;
      addBtn.textContent = '追加中…';
      let failed = 0;
      for (const f of files) {
        try {
          const blob = await shrinkImage(f);
          const id = newId();
          await putPhoto(id, blob);
          memo.photos = [...(memo.photos || []), id];
        } catch { failed++; }
      }
      if (!memos.includes(memo)) memos.push(memo);
      memo.updated = Date.now();
      saveMemos();
      renderMemos();
      if (failed) alert(`${failed} 枚の写真を追加できませんでした。`);
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'memo-delete';
    del.textContent = '削除';
    del.addEventListener('mousedown', (e) => e.preventDefault()); // 先に blur させない
    del.addEventListener('click', () => {
      if (!isEmptyMemo(memo) && !confirm('このメモを削除しますか？')) return;
      removeMemo(memo);
      renderMemos();
    });

    const tools = document.createElement('span');
    tools.className = 'memo-tools';
    tools.append(addBtn, del);
    foot.append(stamp, tools);
    li.append(ta, photos, file, foot);
    return li;
  }

  function renderPhoto(memo, id) {
    const wrap = document.createElement('div');
    wrap.className = 'memo-photo';
    const img = document.createElement('img');
    img.alt = 'メモの写真';
    photoUrl(id).then(url => { if (url) img.src = url; else wrap.classList.add('missing'); });
    img.addEventListener('click', () => { if (img.src) openViewer(img.src); });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'memo-photo-del';
    del.textContent = '×';
    del.setAttribute('aria-label', '写真を削除');
    del.addEventListener('click', () => {
      if (!confirm('この写真を削除しますか？')) return;
      memo.photos = (memo.photos || []).filter(p => p !== id);
      deletePhoto(id);
      memo.updated = Date.now();
      saveMemos();
      renderMemos();
    });
    wrap.append(img, del);
    return wrap;
  }

  // ----- 写真の保存（IndexedDB。localStorage には大きすぎるので） -----

  let picking = false; // 写真を選んでいる途中
  const photoUrls = new Map(); // 写真 id → 表示用 URL
  let photoDbPromise = null;

  function photoDb() {
    if (!photoDbPromise) {
      photoDbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('todo-list-photos', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('photos');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return photoDbPromise;
  }

  async function photoTx(mode, fn) {
    const db = await photoDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', mode);
      const req = fn(tx.objectStore('photos'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  const putPhoto = (id, blob) => photoTx('readwrite', s => s.put(blob, id));

  function deletePhoto(id) {
    const url = photoUrls.get(id);
    if (url) { URL.revokeObjectURL(url); photoUrls.delete(id); }
    photoTx('readwrite', s => s.delete(id)).catch(() => { /* 無視 */ });
  }

  async function photoUrl(id) {
    if (photoUrls.has(id)) return photoUrls.get(id);
    try {
      const blob = await photoTx('readonly', s => s.get(id));
      if (!blob) return '';
      const url = URL.createObjectURL(blob);
      photoUrls.set(id, url);
      return url;
    } catch { return ''; }
  }

  // 容量を節約するため、長い辺を 1600px までに縮めて JPEG にする
  function shrinkImage(file, max = 1600) {
    return new Promise((resolve, reject) => {
      const src = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(src);
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('load')); };
      img.src = src;
    });
  }

  // 写真を大きく表示（タップで閉じる）
  function openViewer(src) {
    const overlay = document.createElement('div');
    overlay.className = 'photo-viewer';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', '写真（タップで閉じる）');
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'メモの写真';
    overlay.appendChild(img);
    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
  }

  // 日付の切り替え（空のメモは先に片付ける）
  function setMemoDate(key) {
    memos = memos.filter(m => !isEmptyMemo(m));
    saveMemos();
    memoDate = key;
    renderMemos();
  }
  $('prev-memo-day').addEventListener('click', () => setMemoDate(addDays(memoDate, -1)));
  $('next-memo-day').addEventListener('click', () => setMemoDate(addDays(memoDate, 1)));
  $('memo-today').addEventListener('click', () => setMemoDate(todayKey()));

  // ----- メモのタブ（授業ごとなど） -----

  const MEMO_CAT_KEY = 'todo-list.memocats';
  const MEMO_CUR_KEY = 'todo-list.memocat';
  const memoCatList = $('memo-cat-list');
  const memoCatEdit = $('memo-cat-edit');
  const memoCatDel = $('memo-cat-del');

  let memoCats = (() => {
    try {
      const data = JSON.parse(localStorage.getItem(MEMO_CAT_KEY));
      return Array.isArray(data) ? data : [];
    } catch { return []; }
  })();
  // 表示中のタブ（'' は「メモ」）
  let memoCat = (() => {
    try {
      const saved = localStorage.getItem(MEMO_CUR_KEY) || '';
      return memoCats.some(c => c.id === saved) ? saved : '';
    } catch { return ''; }
  })();

  // 消えたタブのメモは「メモ」に入れる
  function catOf(m) {
    return m.cat && memoCats.some(c => c.id === m.cat) ? m.cat : '';
  }

  // その日に出すタブ：その日に作ったタブと、その日にメモがあるタブだけ
  // （タブは日にちごと。別の日に空のタブが残らないようにする）
  function catsForDate(date) {
    return memoCats.filter(c => c.date === date
      || memos.some(m => m.date === date && m.cat === c.id && !isEmptyMemo(m)));
  }

  // 表示中のタブがその日にないときは「メモ」に戻す
  function fixMemoCat() {
    if (memoCat && !catsForDate(memoDate).some(c => c.id === memoCat)) {
      memoCat = '';
      saveMemoCats();
    }
  }

  function saveMemoCats() {
    try {
      localStorage.setItem(MEMO_CAT_KEY, JSON.stringify(memoCats));
      localStorage.setItem(MEMO_CUR_KEY, memoCat);
    } catch { /* 無視 */ }
  }

  function renderMemoCats() {
    memoCatList.textContent = '';
    fixMemoCat();
    const tabs = [{ id: '', name: 'メモ' }, ...catsForDate(memoDate)];
    for (const c of tabs) {
      const n = memos.filter(m => m.date === memoDate && catOf(m) === c.id && !isEmptyMemo(m)).length;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'memo-cat';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(c.id === memoCat));
      b.textContent = c.name;
      if (n) {
        const badge = document.createElement('span');
        badge.className = 'memo-cat-count';
        badge.textContent = n;
        badge.setAttribute('aria-label', `${n} 件`);
        b.appendChild(badge);
      }
      b.addEventListener('click', () => setMemoCat(c.id));
      memoCatList.appendChild(b);
    }
    memoCatEdit.hidden = memoCat === '';
    memoCatDel.hidden = memoCat === '';
    const cur = memoCatList.querySelector('[aria-selected="true"]');
    // 選んでいるタブが見えるように横スクロール（ページ自体は動かさない）
    if (cur) {
      const left = cur.offsetLeft - memoCatList.offsetLeft;
      if (left < memoCatList.scrollLeft || left + cur.offsetWidth > memoCatList.scrollLeft + memoCatList.clientWidth) {
        memoCatList.scrollLeft = left - 8;
      }
    }
  }

  function setMemoCat(id) {
    memos = memos.filter(m => !isEmptyMemo(m));
    saveMemos();
    memoCat = id;
    saveMemoCats();
    renderMemos();
  }

  $('memo-cat-add').addEventListener('click', () => {
    const name = (prompt('新しいタブの名前（例：数学、英語）') || '').trim().slice(0, 20);
    if (!name) return;
    const cat = { id: newId(), name, date: memoDate };
    memoCats.push(cat);
    setMemoCat(cat.id);
  });

  memoCatEdit.addEventListener('click', () => {
    const cat = memoCats.find(c => c.id === memoCat);
    if (!cat) return;
    const name = prompt('タブの名前', cat.name);
    if (name === null || !name.trim()) return;
    cat.name = name.trim().slice(0, 20);
    saveMemoCats();
    renderMemos();
  });

  // 削除ボタン：この日のタブを消す（この日の中のメモは「メモ」に移す）
  memoCatDel.addEventListener('click', () => {
    const cat = memoCats.find(c => c.id === memoCat);
    if (!cat) return;
    const count = memos.filter(m => m.date === memoDate && m.cat === cat.id && !isEmptyMemo(m)).length;
    const msg = count
      ? `タブ「${cat.name}」を削除しますか？\n中のメモ ${count} 件は「メモ」に移ります。`
      : `タブ「${cat.name}」を削除しますか？`;
    if (!confirm(msg)) return;
    memos = memos.filter(m => !isEmptyMemo(m));
    for (const m of memos) if (m.date === memoDate && m.cat === cat.id) delete m.cat;
    // ほかの日にまだメモが残っているタブは、その日のために残しておく
    if (memos.some(m => m.cat === cat.id)) {
      if (cat.date === memoDate) delete cat.date;
    } else {
      memoCats = memoCats.filter(c => c.id !== cat.id);
    }
    saveMemoCats();
    saveMemos();
    setMemoCat('');
  });

  $('memo-add').addEventListener('click', () => {
    // 空のメモがすでにあればそれを使う
    let memo = memos.find(m => m.date === memoDate && catOf(m) === memoCat && isEmptyMemo(m));
    if (!memo) {
      memo = { id: newId(), date: memoDate, cat: memoCat, text: '', updated: Date.now() };
      memos.push(memo);
    }
    memo.updated = Date.now();
    renderMemos();
    const ta = memoList.querySelector('textarea');
    if (ta) ta.focus();
  });

  // ---------- 操作 ----------

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) return;
    addTodo('task', value, dueInput.value, '', '');
    input.value = '';
  });

  dayForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = dayText.value.trim();
    if (!value) return;
    // 予定は開始時刻が必須
    if (!dayStart.value) {
      alert('開始時刻を入力してください。');
      dayStart.focus();
      return;
    }
    let extra = {};
    if (dayRepeat.value === 'days') {
      const days = [...dayDayBoxes].filter(b => b.checked).map(b => Number(b.value));
      if (!days.length) {
        alert('くり返す曜日を選んでください。');
        dayDayBoxes[0].focus();
        return;
      }
      extra = { repeat: 'days', days, skipHoliday: daySkipHoliday.checked };
    } else if (dayRepeat.value) {
      extra = { repeat: dayRepeat.value };
    }
    addTodo('event', value, dayDate, dayStart.value, dayEnd.value, extra);
    dayText.value = '';
    dayStart.value = '';
    dayEnd.value = '';
    dayRepeat.value = '';
    updateDayDays();
    setDayFormOpen(false);
  });

  // 「+」で予定の入力欄を開く／閉じる
  const dayAddToggle = $('day-add-toggle');
  function setDayFormOpen(open) {
    dayForm.hidden = !open;
    dayAddToggle.setAttribute('aria-expanded', String(open));
    dayAddToggle.setAttribute('aria-label', open ? '入力欄を閉じる' : '予定を追加');
    dayAddToggle.classList.toggle('open', open);
    if (open) {
      dayText.focus();
    } else {
      dayText.value = '';
      dayStart.value = '';
      dayEnd.value = '';
      dayRepeat.value = '';
      updateDayDays();
    }
  }
  dayAddToggle.addEventListener('click', () => setDayFormOpen(dayForm.hidden));
  dayForm.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { setDayFormOpen(false); dayAddToggle.focus(); }
  });

  // 「曜日を選ぶ」のときだけ曜日のチェックを出す（最初は表示中の日の曜日にチェック）
  function updateDayDays() {
    const show = dayRepeat.value === 'days';
    if (show && dayDays.hidden) {
      const dow = fromKey(dayDate).getDay();
      dayDayBoxes.forEach(b => { b.checked = Number(b.value) === dow; });
      daySkipHoliday.checked = false;
    }
    dayDays.hidden = !show;
  }
  dayRepeat.addEventListener('change', updateDayDays);

  alldayForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = alldayText.value.trim();
    if (!value || !alldayDate.value) return;
    todos.push({
      id: newId(), kind: 'allday', text: value, completed: false,
      due: alldayDate.value, start: '', end: '',
      repeat: alldayYearly.checked ? 'yearly' : '',
    });
    save();
    alldayText.value = '';
    alldayYearly.checked = false;
    // 追加した日が見えるように表示を移動
    const d = fromKey(alldayDate.value);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    render();
  });

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filter = btn.dataset.filter;
      filterBtns.forEach(b => b.classList.toggle('active', b === btn));
      renderList();
    });
  });

  clearBtn.addEventListener('click', () => {
    todos = todos.filter(t => !isDone(t));
    save();
    render();
  });

  clearDateBtn.addEventListener('click', () => {
    listDate = null;
    renderList();
  });

  function setCalMode(mode) {
    calMode = mode;
    try { localStorage.setItem(CAL_MODE_KEY, mode); } catch { /* 無視 */ }
    renderCalendar();
  }

  modeBtns.forEach(btn => btn.addEventListener('click', () => setCalMode(btn.dataset.calMode)));

  // 月ごとなら 1 か月、1年なら 12 か月移動
  const movePeriod = (dir) => {
    const d = new Date(viewYear, viewMonth + dir * (calMode === 'year' ? 12 : 1), 1);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    renderCalendar();
  };
  prevBtn.addEventListener('click', () => movePeriod(-1));
  nextBtn.addEventListener('click', () => movePeriod(1));
  todayBtn.addEventListener('click', () => {
    const d = new Date();
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    renderCalendar();
  });

  $('day-today').addEventListener('click', () => openDay(todayKey()));
  $('prev-day').addEventListener('click', () => openDay(addDays(dayDate, -1)));
  $('next-day').addEventListener('click', () => openDay(addDays(dayDate, 1)));

  // ---------- カレンダーアプリへの書き出し（.ics） ----------

  // iCalendar のテキスト用エスケープ
  function icsEscape(s) {
    return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  // 1 行 75 バイトまでに折り返す（日本語は 1 文字 3 バイト）
  function icsFold(line) {
    const enc = new TextEncoder();
    const out = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      const limit = out.length ? 74 : 75; // 継続行は先頭の空白 1 バイト分少ない
      if (bytes + b > limit) {
        out.push(cur);
        cur = '';
        bytes = 0;
      }
      cur += ch;
      bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }

  // 'YYYY-MM-DD' + 分 → 'YYYYMMDDTHHMMSS'（端末のタイムゾーンの時刻）
  function icsDateTime(key, minutes) {
    const d = fromKey(key);
    d.setMinutes(minutes);
    return toKey(d).replace(/-/g, '') + `T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;
  }

  function buildIcs(dateKey, items) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ToDo List//JA',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];
    for (const t of items) {
      lines.push('BEGIN:VEVENT', `UID:${t.id}-${dateKey.replace(/-/g, '')}@todo-list`, `DTSTAMP:${stamp}`);
      if (t.start) {
        const { start, end } = eventRange(t);
        lines.push(`DTSTART:${icsDateTime(dateKey, start)}`, `DTEND:${icsDateTime(dateKey, end)}`);
      } else {
        // 時間指定なしは終日の予定にする
        lines.push(`DTSTART;VALUE=DATE:${dateKey.replace(/-/g, '')}`,
                   `DTEND;VALUE=DATE:${addDays(dateKey, 1).replace(/-/g, '')}`);
      }
      lines.push(`SUMMARY:${icsEscape(t.text)}`, 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  function exportDay() {
    const items = [...alldayOn(dayDate), ...eventsOn(dayDate).sort(byDueAndTime)];
    if (!items.length) {
      alert('この日の予定はありません。');
      return;
    }
    const blob = new Blob([buildIcs(dayDate, items)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (isIOS) {
      // iPhone の Safari は .ics を開くと「すべてを追加」でカレンダーに取り込める
      location.href = url;
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = `schedule-${dayDate}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
  }

  $('export-ics').addEventListener('click', exportDay);

  // 日表示の「現在時刻」の線を 1 分ごとに更新
  setInterval(() => { if (!dayPanel.hidden) renderDayView(); }, 60 * 1000);

  let initialTab = 'tasks';
  try {
    const saved = localStorage.getItem(TAB_KEY);
    if (['tasks', 'day', 'calendar', 'memo'].includes(saved)) initialTab = saved;
  } catch { /* 無視 */ }
  render();
  renderMemos();
  showTab(initialTab);

  // ----- 新しい版の確認（スマホのキャッシュ対策） -----
  // 開いたときと、アプリに戻ってきたときに、公開中の index.html のバージョン番号を見て、
  // 今のものより新しければ読み込み直す。データは localStorage にあるので消えない。
  (function checkForUpdate() {
    if (location.protocol === 'file:') return;
    const script = document.querySelector('script[src*="app.js?v="]');
    const current = script && (script.getAttribute('src').match(/[?&]v=(\w+)/) || [])[1];
    if (!current) return;
    const check = () => {
      fetch('index.html', { cache: 'no-store' })
        .then(r => (r.ok ? r.text() : ''))
        .then(html => {
          const latest = (html.match(/app\.js\?v=(\w+)/) || [])[1];
          if (!latest || latest === current) return;
          try {
            // 同じ版への読み込み直しは 1 回だけ（くり返し読み込むのを防ぐ）
            if (sessionStorage.getItem('todo-list.reloaded') === latest) return;
            sessionStorage.setItem('todo-list.reloaded', latest);
          } catch { /* 無視 */ }
          location.replace(`${location.pathname}?v=${latest}`);
        })
        .catch(() => { /* オフラインなどは無視 */ });
    };
    check();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  })();
})();
