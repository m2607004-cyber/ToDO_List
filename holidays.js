/*
 * 日本の祝日（「国民の祝日に関する法律」に基づく計算）
 *
 * - 固定日の祝日、ハッピーマンデー（第◯月曜）、春分・秋分の日（計算式）
 * - 振替休日（祝日が日曜 → 次の祝日でない日）
 * - 国民の休日（祝日に挟まれた平日）
 * - 2019〜2021 年の特例（即位関連、東京オリンピック・パラリンピックに伴う移動）
 *
 * 2000〜2099 年を対象とします。春分・秋分の日は正式には前年 2 月の官報で
 * 決まるため、先の年は計算による予測です。今後法改正があれば修正が必要です。
 *
 * 使い方: JapaneseHolidays.name('2026-01-01') → '元日'（祝日でなければ ''）
 */
(() => {
  'use strict';

  const cache = new Map();

  const pad2 = (n) => String(n).padStart(2, '0');
  const key = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;

  // m 月の第 n 月曜日の日付
  function nthMonday(y, m, n) {
    const firstWeekday = new Date(y, m - 1, 1).getDay();
    return 1 + ((8 - firstWeekday) % 7) + (n - 1) * 7;
  }

  // 春分日・秋分日（1980〜2099 年で有効な近似式）
  function equinoxDay(y, base) {
    return Math.floor(base + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  }

  function baseHolidays(y) {
    const h = new Map();
    const add = (m, d, name) => h.set(key(y, m, d), name);

    add(1, 1, '元日');
    add(1, nthMonday(y, 1, 2), '成人の日');
    add(2, 11, '建国記念の日');
    if (y >= 2020) add(2, 23, '天皇誕生日');
    add(3, equinoxDay(y, 20.8431), '春分の日');
    add(4, 29, y >= 2007 ? '昭和の日' : 'みどりの日');
    add(5, 3, '憲法記念日');
    if (y >= 2007) add(5, 4, 'みどりの日');
    add(5, 5, 'こどもの日');

    // 海の日
    if (y === 2020) add(7, 23, '海の日');
    else if (y === 2021) add(7, 22, '海の日');
    else if (y >= 2003) add(7, nthMonday(y, 7, 3), '海の日');
    else add(7, 20, '海の日');

    // 山の日
    if (y === 2020) add(8, 10, '山の日');
    else if (y === 2021) add(8, 8, '山の日');
    else if (y >= 2016) add(8, 11, '山の日');

    // 敬老の日
    if (y >= 2003) add(9, nthMonday(y, 9, 3), '敬老の日');
    else add(9, 15, '敬老の日');

    add(9, equinoxDay(y, 23.2488), '秋分の日');

    // スポーツの日（2019 年までは体育の日）
    if (y === 2020) add(7, 24, 'スポーツの日');
    else if (y === 2021) add(7, 23, 'スポーツの日');
    else if (y >= 2020) add(10, nthMonday(y, 10, 2), 'スポーツの日');
    else add(10, nthMonday(y, 10, 2), '体育の日');

    add(11, 3, '文化の日');
    add(11, 23, '勤労感謝の日');
    if (y <= 2018) add(12, 23, '天皇誕生日');

    // 2019 年の特例
    if (y === 2019) {
      add(5, 1, '天皇の即位の日');
      add(10, 22, '即位礼正殿の儀の行われる日');
    }
    return h;
  }

  function holidaysOfYear(y) {
    if (cache.has(y)) return cache.get(y);

    const base = baseHolidays(y);
    const all = new Map(base);

    // 国民の休日：前日と翌日が祝日で、日曜でも祝日でもない日
    for (let d = new Date(y, 0, 2); d.getFullYear() === y; d.setDate(d.getDate() + 1)) {
      const k = key(y, d.getMonth() + 1, d.getDate());
      if (base.has(k) || d.getDay() === 0) continue;
      const prev = new Date(d); prev.setDate(d.getDate() - 1);
      const next = new Date(d); next.setDate(d.getDate() + 1);
      const pk = key(prev.getFullYear(), prev.getMonth() + 1, prev.getDate());
      const nk = key(next.getFullYear(), next.getMonth() + 1, next.getDate());
      if (base.has(pk) && base.has(nk)) all.set(k, '国民の休日');
    }

    // 振替休日：日曜の祝日の後で、最初の祝日でない日
    for (const k of [...base.keys()].sort()) {
      const [yy, mm, dd] = k.split('-').map(Number);
      const d = new Date(yy, mm - 1, dd);
      if (d.getDay() !== 0) continue;
      do { d.setDate(d.getDate() + 1); }
      while (all.has(key(d.getFullYear(), d.getMonth() + 1, d.getDate())));
      if (d.getFullYear() === y) all.set(key(y, d.getMonth() + 1, d.getDate()), '振替休日');
    }

    cache.set(y, all);
    return all;
  }

  function name(dateKey) {
    const y = Number(dateKey.slice(0, 4));
    if (!(y >= 2000 && y <= 2099)) return '';
    return holidaysOfYear(y).get(dateKey) || '';
  }

  window.JapaneseHolidays = { name, ofYear: holidaysOfYear };
})();
