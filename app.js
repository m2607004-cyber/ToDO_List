(() => {
  'use strict';

  const STORAGE_KEY = 'todo-list.v1';
  const TAB_KEY = 'todo-list.tab';
  const CAL_MODE_KEY = 'todo-list.calmode';
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
  const MAX_TITLES_IN_CELL = 2;
  const HOUR_PX = 48;          // 日表示の 1 時間あたりの高さ
  const DEFAULT_MINUTES = 60;  // 終了時刻なしの予定の表示上の長さ

  const $ = (id) => document.getElementById(id);

  // タスクタブ
  const form = $('todo-form');
  const input = $('todo-input');
  const dueInput = $('todo-due');
  const startInput = $('todo-start');
  const endInput = $('todo-end');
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

  // スケジュールタブ（1日の時間ごとの予定）
  const dayPanel = $('panel-day');
  const dayTitle = $('day-title');
  const dayForm = $('day-form');
  const dayText = $('day-text');
  const dayStart = $('day-start');
  const dayEnd = $('day-end');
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
      return data.map(t => ({ due: '', start: '', end: '', ...t }));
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

  function addTodo(text, due, start, end) {
    todos.push({ id: newId(), text, completed: false, due, ...normalizeTimes(start, end) });
    save();
    render();
  }

  function removeTodo(id) {
    todos = todos.filter(t => t.id !== id);
    save();
    render();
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

  function groupByDate() {
    const byDate = new Map();
    for (const t of todos) {
      if (!t.due) continue;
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
        const dayTodos = byDate.get(key) || [];
        const open = dayTodos.filter(t => !t.completed).length;

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'mini-day';
        cell.textContent = d;
        if (date.getDay() === 0) cell.classList.add('sun');
        if (date.getDay() === 6) cell.classList.add('sat');
        if (key === today) cell.classList.add('today');
        if (open > 0) cell.classList.add(key < today ? 'overdue' : 'has-tasks');
        else if (dayTodos.length) cell.classList.add('done-only');
        const holiday = holidayName(key);
        if (holiday) cell.classList.add('holiday');

        const label = `${m + 1}月${d}日` + (holiday ? `（${holiday}）` : '') + (dayTodos.length ? `、予定${dayTodos.length}件` : '');
        cell.setAttribute('aria-label', label);
        cell.title = dayTodos.length
          ? `${label}\n` + [...dayTodos].sort(byDueAndTime).map(t => `${t.start ? formatTime(t.start) + ' ' : ''}${t.text}`).join('\n')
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
      const dayTodos = byDate.get(key) || [];
      const open = dayTodos.filter(t => !t.completed).length;

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-day';
      if (date.getMonth() !== viewMonth) cell.classList.add('other-month');
      if (date.getDay() === 0) cell.classList.add('sun');
      if (date.getDay() === 6) cell.classList.add('sat');
      if (key === today) cell.classList.add('today');
      if (open > 0 && key < today) cell.classList.add('overdue');
      const holiday = holidayName(key);
      if (holiday) cell.classList.add('holiday');
      cell.setAttribute('aria-label',
        formatDate(key) + (holiday ? ` ${holiday}` : '') +
        `、予定${dayTodos.length}件` + (open ? `（未完了${open}件）` : '') + '。押すと時間ごとの予定を表示');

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
        const sorted = [...dayTodos].sort((a, b) => (a.completed - b.completed) || byDueAndTime(a, b));
        const titles = document.createElement('span');
        titles.className = 'cal-titles';
        for (const t of sorted.slice(0, MAX_TITLES_IN_CELL)) {
          const s = document.createElement('span');
          s.className = 'cal-task' + (t.completed ? ' done' : '');
          s.textContent = (t.start ? formatTime(t.start) + ' ' : '') + t.text;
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
        badge.className = 'cal-badge' + (open ? '' : ' done');
        badge.textContent = open || '✓';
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

    const dayTodos = todos.filter(t => t.due === dayDate);

    // 時間指定なし
    const untimed = dayTodos.filter(t => !t.start);
    alldayList.textContent = '';
    for (const t of untimed) alldayList.appendChild(renderAlldayItem(t));
    allday.hidden = untimed.length === 0;

    // タイムライン
    tlGrid.textContent = '';
    tlGrid.style.height = `${24 * HOUR_PX}px`;

    for (let h = 0; h < 24; h++) {
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'tl-slot';
      slot.style.top = `${h * HOUR_PX}px`;
      slot.style.height = `${HOUR_PX}px`;
      slot.setAttribute('aria-label', `${h}時から予定を追加`);

      const label = document.createElement('span');
      label.className = 'tl-label';
      label.textContent = `${h}:00`;
      slot.appendChild(label);

      slot.addEventListener('click', () => {
        dayStart.value = `${pad2(h)}:00`;
        dayEnd.value = h < 23 ? `${pad2(h + 1)}:00` : '23:59';
        dayText.focus();
      });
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
    return { start, end: Math.max(end, start + 15) };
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
    el.className = 'tl-event' + (todo.completed ? ' completed' : '');
    el.style.top = `${start / 60 * HOUR_PX}px`;
    el.style.height = `${Math.max((end - start) / 60 * HOUR_PX - 2, 20)}px`;
    el.style.left = `calc(${col / cols * 100}% + 2px)`;
    el.style.width = `calc(${100 / cols}% - 4px)`;
    if (end - start < 45) el.classList.add('short');

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = todo.completed;
    check.setAttribute('aria-label', '完了にする');
    check.addEventListener('change', () => setCompleted(todo, check.checked));

    const body = document.createElement('div');
    body.className = 'tl-event-body';
    const time = document.createElement('span');
    time.className = 'tl-event-time';
    time.textContent = formatRange(todo);
    const text = document.createElement('span');
    text.className = 'tl-event-text';
    text.textContent = todo.text;
    body.append(time, text);
    el.title = `${formatRange(todo)} ${todo.text}`;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'delete';
    del.textContent = '×';
    del.setAttribute('aria-label', `「${todo.text}」を削除`);
    del.addEventListener('click', () => removeTodo(todo.id));

    el.append(check, body, del);
    return el;
  }

  function renderAlldayItem(todo) {
    const li = document.createElement('li');
    li.className = 'allday-item' + (todo.completed ? ' completed' : '');

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = todo.completed;
    check.setAttribute('aria-label', '完了にする');
    check.addEventListener('change', () => setCompleted(todo, check.checked));

    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = todo.text;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'delete';
    del.textContent = '×';
    del.setAttribute('aria-label', `「${todo.text}」を削除`);
    del.addEventListener('click', () => removeTodo(todo.id));

    li.append(check, text, del);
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
      const starts = todos.filter(t => t.due === dayDate && t.start).map(t => toMinutes(t.start));
      minutes = starts.length ? Math.min(...starts) - 30 : 8 * 60;
    }
    timeline.scrollTop = Math.max(0, minutes / 60 * HOUR_PX);
  }

  // ----- タスク一覧 -----

  function renderList() {
    list.textContent = '';
    const today = todayKey();

    const visible = todos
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

    const remaining = todos.filter(t => !t.completed).length;
    count.textContent = `${remaining} 件の未完了タスク`;
    clearBtn.hidden = !todos.some(t => t.completed);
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

    const timeInput = (value, label, onChange) => {
      const el = document.createElement('input');
      el.type = 'time';
      el.className = 'time';
      el.value = value;
      el.setAttribute('aria-label', label);
      el.addEventListener('change', () => onChange(el.value));
      return el;
    };
    const updateTimes = (start, end) => {
      Object.assign(todo, normalizeTimes(start, end));
      save();
      render();
    };
    meta.appendChild(timeInput(todo.start, '開始時刻を変更', v => updateTimes(v, todo.end)));
    if (todo.start) {
      const sep = document.createElement('span');
      sep.className = 'sep';
      sep.textContent = '〜';
      meta.append(sep, timeInput(todo.end, '終了時刻を変更', v => updateTimes(todo.start, v)));
    }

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

  // ---------- 操作 ----------

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) return;
    addTodo(value, dueInput.value, startInput.value, endInput.value);
    input.value = '';
    startInput.value = '';
    endInput.value = '';
  });

  dayForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = dayText.value.trim();
    if (!value) return;
    addTodo(value, dayDate, dayStart.value, dayEnd.value);
    dayText.value = '';
    dayStart.value = '';
    dayEnd.value = '';
  });

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filter = btn.dataset.filter;
      filterBtns.forEach(b => b.classList.toggle('active', b === btn));
      renderList();
    });
  });

  clearBtn.addEventListener('click', () => {
    todos = todos.filter(t => !t.completed);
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
  $('show-in-list').addEventListener('click', () => {
    listDate = dayDate;
    dueInput.value = dayDate;
    renderList();
    showTab('tasks');
  });

  // 日表示の「現在時刻」の線を 1 分ごとに更新
  setInterval(() => { if (!dayPanel.hidden) renderDayView(); }, 60 * 1000);

  let initialTab = 'tasks';
  try {
    const saved = localStorage.getItem(TAB_KEY);
    if (['tasks', 'day', 'calendar'].includes(saved)) initialTab = saved;
  } catch { /* 無視 */ }
  render();
  showTab(initialTab);
})();
