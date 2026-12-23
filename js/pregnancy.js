import { tryingTrends, pregnancyTrends } from './trends.js';
import { addDays, diffDays, getTodayISO, formatShortDate, formatFullDate, escapeHTML } from './utils.js';

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
}

export function validRecord(p) {
  return p && typeof p === 'object' && validDate(p.due) && validDate(p.started) &&
    (!p.lmp || (validDate(p.lmp) && p.lmp < p.due)) && (!p.ended || (validDate(p.ended) && p.ended >= p.started));
}

export function age(p, date) {
  const left = diffDays(date, p.due);
  const days = 280 - left;
  return {
    days, left,
    label: days < 0 ? 'Before pregnancy' : Math.floor(days / 7) + 'w ' + days % 7 + 'd',
    trimester: days < 98 ? 'First' : days < 196 ? 'Second' : 'Third',
  };
}

export function setupSheet(analysis, positive) {
  const p = analysis.settings.pregnancy;
  const today = getTodayISO();
  const last = analysis.currentCycle?.start;
  const lmp = p ? p.lmp : last && last <= today && diffDays(last, today) <= 300 ? last : '';
  return `
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Pregnancy tracking">
      <div class="sheet-grabber"></div>
      <div class="sheet-header"><h2 class="sheet-title">${positive ? 'Positive test logged' : 'Pregnancy tracking'}</h2></div>
      <div class="sheet-body">
        <p class="settings-row-desc">${p ? 'Update your dates here.' : 'Would you like to track your pregnancy? Your history stays here and period and fertility predictions pause. You can stop anytime in Settings.'}</p>
        <label class="settings-row-title">First day of your last period
          <input class="input-field" id="preg-lmp" type="date" max="${today}" value="${lmp || ''}">
        </label>
        <label class="settings-row-title">Due date from your care team
          <input class="input-field" id="preg-due" type="date" value="${p?.confirmed ? p.due : ''}">
        </label>
        <p class="settings-row-desc">Enter either date. We estimate 40 weeks from your last period. A due date from your care team takes priority. Clear it to use the estimate again.</p>
        <p id="preg-error" role="alert" class="settings-row-desc" style="color:var(--rose-deep)"></p>
      </div>
      <div class="sheet-footer">
        <button class="btn btn-secondary" data-action="close-modal">${p ? 'Cancel' : 'Maybe later'}</button>
        <button class="btn btn-sage" data-action="save-pregnancy">${p ? 'Save dates' : 'Start tracking'}</button>
      </div>
    </div>`;
}

export function pregnancyCard(p, date, entry) {
  const a = age(p, date);
  const countdown = a.left === 0 ? 'Due date today' : a.left > 0 ? a.left + (a.left === 1 ? ' day' : ' days') + ' to due date' : -a.left + (a.left === -1 ? ' day' : ' days') + ' past due date';
  return `<section class="hero-card phase-fertile">
    <div class="hero-ring-wrap">
      <svg class="hero-ring-svg" viewBox="0 0 244 244" aria-hidden="true">
        <circle cx="122" cy="122" r="104" fill="none" stroke="#efe8e1" stroke-width="11"/>
        <circle cx="122" cy="122" r="104" fill="none" stroke="#6e9f86" stroke-width="11" stroke-linecap="round" pathLength="280" stroke-dasharray="${Math.max(0,Math.min(280,a.days))} 280"/>
        ${[98,196].map(d => `<circle cx="226" cy="122" r="4" fill="white" transform="rotate(${360*d/280} 122 122)"/>`).join('')}
      </svg>
      <div class="hero-ring-center">
        <span class="hero-eyebrow sage">${a.days < 0 ? 'Selected date' : a.trimester + ' trimester'}</span>
        <div class="hero-main ${a.days < 0 ? 'compact' : ''}">${a.label}</div>
        <div class="hero-sub">${a.days < 0 ? '' : countdown}</div>
      </div>
    </div>
    <div class="hero-actions">
      <button class="btn btn-sage" data-action="open-log" data-date="${date}">Daily log</button>
      ${vitaminButton(date, entry)}
    </div>
    <button class="dive-link" data-action="go-math">Due ${formatFullDate(p.due)} ›</button>
  </section>`;
}

export function vitaminButton(date, entry) {
  return `<button class="btn ${entry.vitamin ? 'btn-sage' : 'btn-secondary'}" data-action="vitamin" data-date="${date}" aria-pressed="${!!entry.vitamin}" ${date > getTodayISO() ? 'disabled' : ''}>${entry.vitamin ? '✓ ' : ''}Prenatal vitamin</button>`;
}

export function ttcCard(analysis, date, entry) {
  const days = analysis.daysUntilNextPeriod;
  const title = days == null ? 'Pregnancy test' : days > 0 ? 'Test in about ' + days + (days === 1 ? ' day' : ' days') : 'If your period hasn’t started, you can test now';
  return `<section class="card">
    <h2 class="card-title">${date === getTodayISO() ? title : 'Log for ' + formatShortDate(date)}</h2>
    <p class="settings-row-desc">Most tests work from the first day of a missed period.${days == null ? '' : ' Expected period · ' + formatShortDate(analysis.nextPeriodStart)}</p>
    <div class="hero-actions">
      <button class="btn btn-sage" data-action="open-log" data-focus="ttc" data-date="${date}">Log test</button>
      ${vitaminButton(date, entry)}
    </div>
  </section>`;
}

export function ttcHistory(analysis) {
  const {settings, logs, cycles} = analysis;
  if (!settings.ttcStart || settings.mode !== 'ttc') return '';
  const today = analysis.todayISO;
  const [y,m,d] = settings.ttcStart.split('-').map(Number);
  const [year,month,day] = today.split('-').map(Number);
  const months = Math.max(0, (year-y)*12 + month-m - Number(day < d));
  const dates = Object.keys(logs).filter(d => d >= settings.ttcStart && d <= today).sort();
  const rows = cycles.filter(c => !c.pregnancyGap && (!c.end || c.end >= settings.ttcStart) && c.start <= today);
  const heading = `<h2 class="card-title">Trying since ${formatFullDate(settings.ttcStart)}</h2>
    <p class="settings-row-desc">${months ? months + (months === 1 ? ' month' : ' months') : 'Less than a month'} · ${rows.length} ${rows.length === 1 ? 'cycle' : 'cycles'} tracked</p>`;
  return tryingTrends(analysis, rows, dates, heading);
}

export const milestoneLabels = {
  ultrasound: 'First ultrasound',
  heartbeat: 'First heartbeat heard',
  movement: 'First movement felt',
};

export function timelineEvents(p, logs, today) {
  const start = addDays(p.due, -280);
  const through = p.ended || today;
  const events = [];
  const positive = Object.keys(logs).filter(d => d >= start && d <= through &&
    logs[d]?.pregnancyTest === 'positive').sort()[0];
  if (positive) events.push({date:positive, label:'First positive test', source:'Daily log'});
  for (const [key,label] of Object.entries(milestoneLabels)) {
    const date = p.milestones?.[key];
    if (validDate(date) && date <= through) events.push({date,label,source:'Saved'});
  }
  for (const [days,label] of [[98,'Second trimester'],[196,'Third trimester'],[280,'Due date']]) {
    const date = addDays(start,days);
    if (!p.ended || date <= through) events.push({date,label,source:'Estimated'});
  }
  return events.sort((a,b) => a.date.localeCompare(b.date));
}

export function milestoneTimeline(p, logs, today) {
  const events = timelineEvents(p,logs,today);
  if (p.ended && !events.length) return '';
  return `<details class="trends milestones ${p.ended ? '' : 'card'}">
    <summary>Pregnancy milestones</summary>
    <ol>${events.map(({date,label,source}) => `
      <li class="${date > today ? 'upcoming' : ''}">
        <strong>${label}</strong>
        <small><time datetime="${date}">${formatFullDate(date)}</time> · ${source}</small>
      </li>`).join('')}
    </ol>
    ${p.ended ? '' : `<button class="btn btn-secondary btn-full" data-action="edit-milestones">Add or edit milestones</button>`}
  </details>`;
}

export function milestoneSheet(p) {
  return `<div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Pregnancy milestones">
      <div class="sheet-grabber"></div>
      <div class="sheet-header"><h2 class="sheet-title">Pregnancy milestones</h2></div>
      <div class="sheet-body">
        <p class="settings-row-desc">Add only the dates you want to remember. Clear a date and save to remove it.</p>
        ${Object.entries(milestoneLabels).map(([key,label]) => {
          const saved = p.milestones?.[key];
          return `<div>
            <div class="split milestone-label">
              <label for="milestone-${key}" class="settings-row-title">${label}</label>
              <button class="card-action sage" aria-label="Clear ${label}" data-action="clear-milestone" data-key="${key}">Clear</button>
            </div>
            <input class="input-field" id="milestone-${key}" type="date" max="${getTodayISO()}" value="${validDate(saved) ? saved : ''}">
          </div>`;
        }).join('')}
        <p class="settings-row-desc">Estimated dates follow your due date. The first positive test comes from your daily logs.</p>
        <div id="milestone-error" role="alert" class="settings-row-desc"></div>
      </div>
      <div class="sheet-footer">
        <button class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button class="btn btn-sage" data-action="save-milestones">Save dates</button>
      </div>
    </div>`;
}

export function pregnancySummary(p, logs, math, symptoms) {
  const start = addDays(p.due, -280);
  const dates = Object.keys(logs).filter(d => {
    const e = logs[d];
    return d >= start && d <= (p.ended || getTodayISO()) &&
      (e.bp || e.vitamin || e.pregnancyTest || e.weight || e.doctor || e.note || e.symptoms?.length || e.moods?.length);
  }).sort().reverse();
  return `<header class="top-header"><h1 class="page-title">${math ? 'Pregnancy dates' : 'History'}</h1></header>
    <section class="card"><h2 class="card-title">${math ? '' : age(p,getTodayISO()).label + ' · '}Due ${formatFullDate(p.due)}</h2>
      <p class="settings-row-desc">${p.confirmed ? 'Using the due date from your care team.' : 'Estimated from the first day of your last period.'}</p>
      ${math ? `<p class="log-note-preview">We count weeks and days from ${formatFullDate(start)}, 280 days before your due date. The second trimester starts at 14 weeks and the third at 28 weeks. These dates are estimates.</p>
        <button class="btn btn-sage" data-action="pregnancy-setup">Edit dates</button>` :
        `<span class="date-subtitle">${dates.length} ${dates.length === 1 ? 'day' : 'days'} logged since ${formatShortDate(start)}</span>`}
    </section>
    ${math ? '' : pregnancyTrends(start, logs, dates, symptoms, getTodayISO(), milestoneTimeline(p, logs, getTodayISO()))}
    ${math || !dates.length ? '' : `<details class="card trends"><summary>All daily entries</summary>${dates.map(d => {
      const e = logs[d];
      const details = [e.bp && e.bp + ' mmHg', e.vitamin && 'Prenatal vitamin', e.pregnancyTest && 'Test · ' + e.pregnancyTest,
        e.weight && e.weight, ...(e.symptoms || []).map(id => symptoms.find(s => s.id === id)?.label || id), ...(e.moods || [])].filter(Boolean);
      return `<section class="trend-row"><div class="card-header">
        <h2 class="card-title">${formatShortDate(d)} · ${age(p,d).label}</h2>
        <button class="card-action sage" data-action="open-log" data-date="${d}">View log</button></div>
        <div class="settings-row-desc">${escapeHTML(details.join(' · '))}</div>
        ${e.doctor ? `<p class="log-note-preview"><strong>Doctor’s notes</strong><br>${escapeHTML(e.doctor)}</p>` : ''}
        ${e.note ? `<p class="log-note-preview">${escapeHTML(e.note)}</p>` : ''}
      </section>`;
    }).join('')}</details>`}`;
}
