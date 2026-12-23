import { addDays, diffDays, formatShortDate, formatFullDate, escapeHTML, validPressure, temperature } from './utils.js';

export function parseWeight(text) {
  const match = /^(\d+(?:[.,]\d+)?)\s*(kg|kgs|lb|lbs)$/i.exec(String(text || '').trim());
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  return value > 0 ? { value, unit: match[2].toLowerCase().slice(0,2) } : null;
}

function edit(date, label) {
  return `<button class="card-action sage" data-action="open-log" data-date="${date}">${label}</button>`;
}

function list(title, rows, open = false) {
  if (!rows.length) return '';
  return `<details class="card trends" ${open ? 'open' : ''}>
    <summary>${title} <small>${rows.length}</small></summary>${rows.join('')}</details>`;
}

function notes(logs, dates) {
  return list('Doctor’s notes', dates.filter(d => logs[d].doctor).reverse().map(d =>
    `<div class="trend-row">${edit(d,formatFullDate(d))}<p>${escapeHTML(logs[d].doctor)}</p></div>`));
}

// The horizontal distance between readings is proportional to elapsed days.
function plot(title, points, unit, digits) {
  if (!points.length) return '';
  const last = points.at(-1);
  const label = n => Number(n.toFixed(digits));
  const readings = points.slice().reverse().map(([date, value]) =>
    `<div class="trend-row split">${edit(date,formatFullDate(date))}<b>${label(value)} ${unit}</b></div>`);
  const recent = points.filter(([d]) => diffDays(d,last[0]) < 30);
  const selectable = recent.length >= 2 && recent.length < points.length;
  const range = selectable ? `<label class="range-label">Show
    <select data-action="trend-range">
      <option value="recent">30 days to ${formatShortDate(last[0])}</option>
      <option value="all">All dates</option>
    </select></label>
    <div data-range="recent">${graph(title,recent,unit,digits)}</div>
    <div data-range="all" hidden>${graph(title,points,unit,digits)}</div>` :
    graph(title,points,unit,digits);
  return `<section class="card trends">
    <div class="split"><h2 class="card-title">${title}</h2><b>${label(last[1])} ${unit}</b></div>
    <small>Latest · ${formatFullDate(last[0])}</small>${range}
    <details><summary>All readings · ${points.length}</summary>${readings.join('')}</details>
  </section>`;
}

function graph(title, points, unit, digits) {
  const [first] = points;
  const last = points.at(-1);
  const label = n => Number(n.toFixed(digits));
  const values = points.map(p => p[1]);
  const min = Math.min(...values), max = Math.max(...values);
  const pad = Math.max((max - min) * .15, digits === 2 ? .05 : .1);
  const low = min - pad, high = max + pad;
  const span = diffDays(first[0],last[0]);
  const xy = points.map(([date,value]) => [
    52 + 232 * diffDays(first[0],date) / (span || 1),
    12 + 92 * (high - value) / (high - low)
  ]);
  return !span ? '<p>Log another day to see a trend.</p>' : `
    <svg viewBox="0 0 296 132" role="img" aria-label="${title} in ${unit}, ${formatFullDate(first[0])} to ${formatFullDate(last[0])}. Readings below.">
      ${[0,.5,1].map(t => `<path d="M46 ${12+92*t}H288" stroke="var(--border-strong)"/>
        <text x="41" y="${16+92*t}" text-anchor="end">${label(high-t*(high-low))}</text>`).join('')}
      ${xy.map(([x,y],i) => `
        ${i && diffDays(points[i-1][0],points[i][0]) === 1 ? `<path d="M${xy[i-1].join(' ')}L${x} ${y}" stroke="var(--sage)" stroke-width="2"/>` : ''}
        <circle cx="${x}" cy="${y}" r="3.2" fill="var(--sage-deep)" stroke="white"><title>${formatFullDate(points[i][0])} · ${values[i]} ${unit}</title></circle>`).join('')}
      <text x="46" y="126">${formatShortDate(first[0])}</text>
      <text x="288" y="126" text-anchor="end">${formatShortDate(last[0])}</text>
    </svg>`;
}

export function cycleStats(cycle, analysis, dates) {
  const {logs, todayISO, settings} = analysis;
  const start = cycle.start < settings.ttcStart ? settings.ttcStart : cycle.start;
  const end = !cycle.end || cycle.end > todayISO ? todayISO : cycle.end;
  const days = dates.filter(d => d >= start && d <= end);
  const window = cycle.isCurrent ? analysis.currentFertile :
    analysis.fertileWindows.find(w => w.isPast && w.ovulation >= cycle.start && w.ovulation <= cycle.end);
  const windowDays = window ? Array.from({length: diffDays(window.start,window.end)+1}, (_,i) => addDays(window.start,i))
    .filter(d => d >= start && d <= end) : [];
  return {
    ovulation: window?.ovulation,
    coverage: windowDays.filter(d => logs[d]?.intimacy === 'unprotected').length,
    elapsed: windowDays.length,
    vitamins: days.filter(d => logs[d].vitamin).length,
    total: diffDays(start,end)+1,
    tests: days.filter(d => logs[d].pregnancyTest),
  };
}

export function tryingTrends(analysis, rows, dates, heading) {
  const {logs, settings} = analysis;
  const unit = settings.tempUnit === 'C' ? 'C' : 'F';
  const points = dates.filter(d => logs[d].bbt).map(d => [d,temperature(logs[d],unit)]);
  const summaries = rows.slice().reverse().map(c => {
    const s = cycleStats(c, analysis, dates);
    const day = d => diffDays(c.start,d)+1;
    const tests = s.tests.map(d => {
      const dpo = s.ovulation && d > s.ovulation ? ' · ~' + diffDays(s.ovulation,d) + ' DPO' : '';
      return edit(d,formatShortDate(d) + ' · ' + escapeHTML(logs[d].pregnancyTest) + dpo);
    });
    return `<div class="trend-row">
      <div class="split"><strong>${formatFullDate(c.start)}</strong><small>${c.isCurrent ? 'Current' : c.cycleLength+' days'}</small></div>
      <div class="trend-stats">
        <span>Est. ovulation<b>${s.ovulation ? 'Day '+day(s.ovulation) : '—'}</b></span>
        <span>Intimacy<b>${s.elapsed ? s.coverage+' / '+s.elapsed : '—'}</b></span>
        <span>Vitamins<b>${s.vitamins} / ${s.total}</b></span>
      </div>
      ${c.lhPeakDate ? `<small>LH high or peak · Day ${day(c.lhPeakDate)}</small>` : ''}
      ${tests.length ? `<div class="trend-tests">Pregnancy tests${tests.join('')}</div>` : ''}
    </div>`;
  });
  const current = rows.at(-1)?.isCurrent ? summaries.shift() : '';
  return `<section class="card trends">${heading}
    ${current || '<p>Log a period to start your cycle summary.</p>'}
    <details><summary>How these counts work</summary>
      <p>Intimacy counts days marked unprotected in the estimated fertile window. Vitamins count days marked taken. Both totals cover elapsed days since you started trying.</p>
    </details>
  </section>
  ${plot('Basal temperature',points,'°'+unit,2)}
  ${list('Previous TTC cycles', summaries)}
  ${notes(logs,dates)}`;
}

export function groupWeeks(start, dates, logs) {
  const weeks = new Map();
  for (const date of dates) {
    const week = Math.floor(diffDays(start,date)/7);
    if (!weeks.has(week)) weeks.set(week,{week, dates:[], vitamins:0, symptoms:new Map(), weights:[], visits:0});
    const row = weeks.get(week), entry = logs[date];
    row.dates.push(date);
    if (entry.vitamin) row.vitamins++;
    if (entry.doctor) row.visits++;
    for (const id of new Set(entry.symptoms || [])) row.symptoms.set(id,(row.symptoms.get(id)||0)+1);
    const weight = parseWeight(entry.weight);
    if (weight) row.weights.push(weight);
  }
  return [...weeks.values()].sort((a,b) => b.week-a.week);
}

export function pregnancyTrends(start, logs, dates, symptoms, today, timeline = '') {
  const ordered = dates.slice().sort();
  const readings = ordered.map(d => [d,parseWeight(logs[d].weight)]);
  const missingUnit = readings.some(([d,w]) => logs[d].weight && !w);
  const weights = ['kg','lb'].map(unit => plot('Weight',
    readings.filter(([,w]) => w?.unit === unit).map(([d,w]) => [d,w.value]),unit,2)).join('');
  const bpDates = ordered.filter(d => validPressure(logs[d].bp));
  const pressure = bpDates.slice().reverse().map(d =>
    `<div class="trend-row split">${edit(d,formatFullDate(d))}<b>${logs[d].bp} mmHg</b></div>`);
  const groups = groupWeeks(start,ordered,logs);
  const hasCurrent = groups[0]?.week === Math.floor(diffDays(start,today)/7);
  const weeks = groups.map(row => {
    const from = addDays(start,row.week*7);
    const count = Math.min(7,diffDays(from,today)+1);
    const top = [...row.symptoms].sort((a,b)=>b[1]-a[1]);
    const common = top.filter(([,n]) => n === top[0][1]).map(([id]) => symptoms.find(s => s.id === id)?.label || id);
    const first = row.weights[0], last = row.weights.at(-1);
    const delta = row.weights.length > 1 && row.weights.every(w => w.unit === first.unit)
      ? Number((last.value-first.value).toFixed(2)) : null;
    return `<div class="trend-row">
      <div class="split"><strong>${row.week}w 0d${count > 1 ? ' – '+row.week+'w '+(count-1)+'d' : ''}</strong>
        <small>${formatShortDate(from)}${count > 1 ? ' – '+formatShortDate(addDays(from,count-1)) : ''}</small></div>
      <div class="trend-stats">
        <span>Vitamins<b>${row.vitamins} / ${count}</b></span>
        <span>Weight change<b>${delta === null ? '—' : (delta > 0 ? '+' : '')+delta+' '+first.unit}</b></span>
        <span>Doctor’s notes<b>${row.visits}</b></span>
      </div>
      ${common.length ? `<p>Most logged · ${escapeHTML(common.join(', '))} (${top[0][1]}d${common.length > 1 ? ' each' : ''})</p>` : ''}
      <details><summary>Daily logs · ${row.dates.length}</summary><div class="trend-tests">${row.dates.slice().reverse().map(d => edit(d, formatShortDate(d)+' · View log')).join('')}</div></details>
    </div>`;
  });
  return `<section class="card trends"><h2 class="card-title">This week</h2>
    ${hasCurrent ? weeks.shift() : '<p>No entries this week yet.</p>'}
    <details><summary>How to read this week</summary>
      <p>Vitamins show days marked taken out of elapsed days. Weight change compares the first and last readings in the same unit this week.</p>
    </details>
  </section>
  ${pressureChart(logs,bpDates,pressure)}
  ${weights}
  ${missingUnit ? '<div class="card settings-row-desc">Include lb or kg in each weight to show it on the chart.</div>' : ''}
  ${timeline}
  ${list('Previous weeks',weeks)}
  ${notes(logs,ordered)}`;
}

function pressureChart(logs, dates, readings) {
  if (!dates.length) return '';
  const last = dates.at(-1);
  const data = dates.map(d => logs[d].bp.split('/').map(Number));
  const lo = Math.min(...data.flat()) - 5, hi = Math.max(...data.flat()) + 5;
  const span = diffDays(dates[0],last);
  const y = v => 12 + 92*(hi-v)/(hi-lo);
  const chart = span ? `<svg viewBox="0 0 296 132" role="img" aria-label="Blood pressure in mmHg. Exact readings below.">
    ${[lo,Math.round((lo+hi)/2),hi].map(v => `<path d="M40 ${y(v)}H288" stroke="var(--border-strong)"/>
      <text x="32" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}
    ${data.map(([top,bottom],i) => {
      const x = 48 + 236*diffDays(dates[0],dates[i])/span;
      return `<g><title>${formatFullDate(dates[i])} · ${top}/${bottom} mmHg</title>
        <path d="M${x} ${y(top)}V${y(bottom)}" stroke="var(--border-strong)" stroke-width="3"/>
        <circle cx="${x}" cy="${y(top)}" r="3.5" fill="var(--rose-deep)"/>
        <circle cx="${x}" cy="${y(bottom)}" r="3.5" fill="var(--sage-deep)"/></g>`;
    }).join('')}
    <text x="40" y="126">${formatShortDate(dates[0])}</text>
    <text x="288" y="126" text-anchor="end">${formatShortDate(last)}</text>
  </svg>` : '';
  return `<section class="card trends">
    <div class="split"><h2 class="card-title">Blood pressure</h2><b>${logs[last].bp} mmHg</b></div>
    <small>Latest · ${formatFullDate(last)}</small>
    ${span ? '<p><span style="color:var(--rose-deep)">● Systolic</span> &nbsp; <span style="color:var(--sage-deep)">● Diastolic</span></p>' : ''}
    ${chart}
    <details><summary>All readings · ${dates.length}</summary>${readings.join('')}</details>
  </section>`;
}
