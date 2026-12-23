/**
 * bb.flo — Main application controller & renderer.
 * Simple, private, Flo-inspired cycle & TTC tracker built for iPhone PWA.
 */

import {
  BIRTH_CONTROL_METHODS,
  analyzeCycles,
  getDayInfo,
  buildDoctorSummary,
  buildCSV,
  buildSymptomPatterns,
  isPeriodFlow,
} from './cycle.js';
import {
  APP_VERSION,
  StorageWriteError,
  loadState,
  eraseAppData,
  saveState,
  cleanLogEntry,
  createBackupPayload,
  validateBackupJSON,
  compareBackup,
  shareOrDownloadFile,
  getBackupFilename,
  requestPersistentStorage,
  isStoragePersisted,
} from './store.js';
import {
  milestoneLabels, milestoneTimeline, milestoneSheet,
  validDate, setupSheet, age, pregnancyCard, pregnancySummary, ttcCard, ttcHistory,
} from './pregnancy.js';
import { icons } from './icons.js';
import {
  getTodayISO,
  validPressure,
  temperature,
  addDays,
  diffDays,
  dayOfWeek,
  daysInMonth,
  getStartOfWeek,
  parseISO,
  formatShortDate,
  formatFullDate,
  formatMonthYear,
  formatWeekdayShort,
  formatDayHeader,
  escapeHTML,
  clamp,
} from './utils.js';

// Option dictionaries
const FLOW_OPTIONS = [
  { id: 'spotting', label: 'Spotting', color: 'rose' },
  { id: 'light', label: 'Light', color: 'rose' },
  { id: 'medium', label: 'Medium', color: 'rose' },
  { id: 'heavy', label: 'Heavy', color: 'rose' },
];

const MUCUS_OPTIONS = [
  { id: 'dry', label: 'Dry', color: 'neutral' },
  { id: 'sticky', label: 'Sticky', color: 'neutral' },
  { id: 'creamy', label: 'Creamy', color: 'neutral' },
  { id: 'watery', label: 'Watery', color: 'sage' },
  { id: 'egg_white', label: 'Egg white', color: 'sage' },
];

const INTIMACY_OPTIONS = [
  { id: 'protected', label: 'Protected', color: 'neutral' },
  { id: 'unprotected', label: 'Unprotected', color: 'honey' },
];

const SYMPTOM_OPTIONS = [
  { id: 'cramps', label: 'Cramps' },
  { id: 'bloating', label: 'Bloating' },
  { id: 'headache', label: 'Headache' },
  { id: 'fatigue', label: 'Fatigue' },
  { id: 'tender_breasts', label: 'Tender breasts' },
  { id: 'backache', label: 'Backache' },
  { id: 'acne', label: 'Acne' },
  { id: 'nausea', label: 'Nausea' },
  { id: 'cravings', label: 'Cravings' },
  { id: 'insomnia', label: 'Poor sleep' },
  { id: 'pelvic_pain', label: 'Ovulation twinge' },
  { id: 'dizziness', label: 'Dizziness' },
];

const PREGNANCY_SYMPTOMS = [
  ...SYMPTOM_OPTIONS.filter(s => s.id !== 'pelvic_pain'),
  { id: 'vomiting', label: 'Vomiting' },
  { id: 'aversions', label: 'Food aversions' },
  { id: 'preg_spotting', label: 'Spotting' },
  { id: 'preg_bleeding', label: 'Bleeding' },
];

const MOOD_OPTIONS = [
  { id: 'calm', label: 'Calm' },
  { id: 'happy', label: 'Happy' },
  { id: 'energetic', label: 'Energetic' },
  { id: 'sensitive', label: 'Sensitive' },
  { id: 'irritable', label: 'Irritable' },
  { id: 'anxious', label: 'Anxious' },
  { id: 'low', label: 'Low' },
  { id: 'brain_fog', label: 'Brain fog' },
];

const LH_OPTIONS = [
  { id: 'negative', label: 'Negative', color: 'neutral' },
  { id: 'positive', label: 'High / Pos', color: 'sage' },
  { id: 'peak', label: 'Peak', color: 'honey' },
];

const PREGNANCY_OPTIONS = [
  { id: 'negative', label: 'Negative', color: 'neutral' },
  { id: 'faint', label: 'Faint line', color: 'honey' },
  { id: 'positive', label: 'Positive', color: 'rose' },
];

function labelFor(list, id) {
  return list.find((item) => item.id === id)?.label || id;
}

// App State
const todayISO = getTodayISO();
const parsedToday = parseISO(todayISO);

const appState = {
  tab: 'today', // 'today' | 'calendar' | 'history' | 'settings'
  selectedDate: todayISO,
  calYear: parsedToday.year,
  calMonth: parsedToday.month,
  data: { logs: {}, settings: {} },
  analysis: null,
  storagePersisted: false,
  modal: null, // null | { type: 'log', date, draft, showTTC } | { type: 'onboarding' } | { type: 'restore', payload }
  toastTimer: null,
  calSwipeStartX: null,
};

const viewRoot = document.getElementById('view-root');
const tabBar = document.getElementById('tab-bar');
const modalRoot = document.getElementById('modal-root');
const toastEl = document.getElementById('toast');
const restoreInput = document.getElementById('restore-file-input');

// Hydrate tab icons
tabBar.querySelectorAll('[data-icon]').forEach((el) => {
  const name = el.getAttribute('data-icon');
  if (icons[name]) el.innerHTML = icons[name]();
});

function recompute() {
  appState.analysis = analyzeCycles(
    appState.data.logs,
    appState.data.settings,
    getTodayISO()
  );
}

function ensureTryingDate() {
  const {settings} = appState.data;
  if (settings.mode === 'ttc' && !settings.ttcStart) settings.ttcStart = getTodayISO();
}

function reportSaveError(error) {
  if (!(error instanceof StorageWriteError)) throw error;
  window.alert('bb.flo couldn’t save your changes on this device. Keep the app open and export a backup from Settings before closing it.');
}

async function persist() {
  ensureTryingDate();
  await saveState(appState.data);
  recompute();
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  if (appState.toastTimer) clearTimeout(appState.toastTimer);
  appState.toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, 2400);
}

function updateTabBar() {
  const isTTC = !!appState.data.settings.pregnancy || appState.data.settings.mode === 'ttc';
  tabBar.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === appState.tab;
    btn.classList.toggle('active', active);
    btn.classList.toggle('ttc-accent', active && isTTC);
  });
}

// ---------- SVG Ring Helper (Flo-inspired centerpiece) ----------

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const span = Math.max(0.5, Math.min(359.5, endDeg - startDeg));
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, startDeg + span);
  const largeArc = span > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function renderCycleRingSVG(analysis, dayInfo) {
  const size = 244;
  const cx = size / 2;
  const cy = size / 2;
  const r = 104;
  const stroke = 11;

  const avgCycle = analysis.avgCycleLength || 28;
  const avgPeriod = Math.min(analysis.avgPeriodLength || 5, Math.floor(avgCycle * 0.4));
  const luteal = analysis.lutealLength || 14;

  const periodEndDeg = (avgPeriod / avgCycle) * 360;
  const ovDayInCycle = Math.max(avgPeriod + 2, avgCycle - luteal);
  const fertStartDeg = (Math.max(avgPeriod + 0.5, ovDayInCycle - 5) / avgCycle) * 360;
  const fertEndDeg = (Math.min(avgCycle - 1, ovDayInCycle + 1.5) / avgCycle) * 360;
  const ovDeg = (ovDayInCycle / avgCycle) * 360;

  let markerHTML = '';
  if (analysis.currentCycle && dayInfo.cycleDay) {
    const clampedDay = clamp(dayInfo.cycleDay - 0.5, 0.4, avgCycle - 0.1);
    const markerDeg = (clampedDay / avgCycle) * 360;
    const pt = polarToCartesian(cx, cy, r, markerDeg);
    let markerColor = '#2D2522';
    if (dayInfo.phase === 'period') markerColor = '#A95040';
    else if (dayInfo.phase === 'ovulation') markerColor = '#C78A4B';
    else if (dayInfo.phase === 'fertile') markerColor = '#3F6B55';
    else if (dayInfo.phase === 'late') markerColor = '#C78A4B';

    markerHTML = `
      <circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="10.5" fill="#FFFFFF" stroke="${markerColor}" stroke-width="3" />
    `;
  }

  const ovPt = polarToCartesian(cx, cy, r, ovDeg);

  return `
    <svg class="hero-ring-svg" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#EFE8E1" stroke-width="${stroke}" />
      ${analysis.currentCycle ? `
        <path d="${describeArc(cx, cy, r, 1, periodEndDeg)}" fill="none" stroke="#C86D5B" stroke-width="${stroke}" stroke-linecap="round" opacity="0.88" />
        <path d="${describeArc(cx, cy, r, fertStartDeg, fertEndDeg)}" fill="none" stroke="#6E9F86" stroke-width="${stroke}" stroke-linecap="round" opacity="0.72" />
        <circle cx="${ovPt.x.toFixed(2)}" cy="${ovPt.y.toFixed(2)}" r="4.5" fill="#C78A4B" stroke="#FFFFFF" stroke-width="1.5" />
      ` : ''}
      ${markerHTML}
    </svg>
  `;
}

// ---------- View Renderers ----------

function periodEstimate(analysis) {
  const {currentCycle, nextPeriodStart, periodStartRange, includedCompletedCount: count} = analysis;
  if (!currentCycle || !nextPeriodStart) return null;
  const date = periodStartRange
    ? formatShortDate(periodStartRange.earliest) + ' – ' + formatShortDate(periodStartRange.latest)
    : 'Around ' + formatShortDate(nextPeriodStart);
  const basis = currentCycle.lhPeakDate ? 'Based on your LH log'
    : analysis.manualOverride ? 'Based on your manual cycle length'
    : !count ? 'Early estimate · using the default cycle length'
    : count === 1 ? 'Early estimate · one completed cycle'
    : 'Based on ' + count + ' completed cycles';
  return {date, basis};
}

function renderTodayView() {
  const analysis = appState.analysis;
  const { settings } = analysis;
  const pregnancy = settings.pregnancy;
  const isTTC = !pregnancy && settings.mode === 'ttc';
  const today = getTodayISO();
  const selDate = appState.selectedDate || today;
  const dayInfo = getDayInfo(selDate, analysis);
  const headerInfo = formatDayHeader(selDate);
  const estimate = periodEstimate(analysis);

  // Week strip centered around today (shows 4 days back, today, 2 days forward; shifts if user picks another date)
  const anchor = Math.abs(diffDays(today, selDate)) <= 3 ? today : selDate;
  const weekStart = addDays(anchor, -4);
  const weekDaysHTML = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const info = getDayInfo(d, analysis);
    const classes = ['week-day'];
    if (d === today) classes.push('is-today');
    if (d === selDate) classes.push('is-selected');
    if (info.isActualPeriod) classes.push('is-period');
    else if (info.isPredictedPeriod) classes.push('is-predicted-period');
    else if (info.isOvulation) classes.push('is-ovulation');
    else if (info.isFertile) classes.push('is-fertile');

    const dots = [];
    if (info.isSpotting) dots.push('<span class="tiny-dot spotting"></span>');
    if (info.entry?.lhTest === 'peak' || info.entry?.pregnancyTest === 'positive') {
      dots.push('<span class="tiny-dot honey"></span>');
    } else if (info.entry?.intimacy) {
      dots.push('<span class="tiny-dot sage"></span>');
    } else if (info.hasLog && !info.isActualPeriod) {
      dots.push('<span class="tiny-dot soft"></span>');
    }

    const { day } = parseISO(d);
    return `
      <button type="button" class="${classes.join(' ')}" data-action="select-date" data-date="${d}" aria-label="${escapeHTML(formatFullDate(d))}">
        <span class="week-day-label">${escapeHTML(formatWeekdayShort(d).slice(0, 1))}</span>
        <span class="week-day-num">${day}</span>
        <span class="week-day-dots">${dots.join('')}</span>
      </button>
    `;
  }).join('');

  // Hero Ring Copy
  let heroPhaseClass = `phase-${dayInfo.phase}`;
  let eyebrow = '';
  let eyebrowClass = '';
  let mainText = '';
  let mainCompact = false;
  let subText = '';
  let metaPill = '';
  let metaClass = '';

  if (!analysis.currentCycle) {
    eyebrow = settings.pregnancies.length || settings.postBirthControl ? 'Cycle tracking' : 'Welcome';
    mainText = 'Ready to begin';
    mainCompact = true;
    subText = settings.pregnancies.length || (settings.postBirthControl && settings.birthControlStopped)
      ? 'Log your next period when it starts' : 'Log your last period start date';
    metaPill = '100% private · On this phone';
  } else if (dayInfo.isActualPeriod) {
    const periodMatch = analysis.periods.find((p) => dayInfo.date >= p.start && dayInfo.date <= p.end);
    const pDay = periodMatch ? diffDays(periodMatch.start, dayInfo.date) + 1 : dayInfo.cycleDay;
    eyebrow = 'Period';
    eyebrowClass = 'rose';
    mainText = `Day ${pDay}`;
    subText = `Cycle Day ${dayInfo.cycleDay || pDay}`;
    metaPill = dayInfo.entry?.flow ? `${labelFor(FLOW_OPTIONS, dayInfo.entry.flow)} flow` : 'Flow logged';
    metaClass = 'rose';
  } else if (isTTC) {
    if (dayInfo.phase === 'ovulation') {
      eyebrow = 'Peak Fertility';
      eyebrowClass = 'honey';
      mainText = 'Ovulation';
      mainCompact = true;
      subText = dayInfo.lhConfirmed ? 'Anchored to your LH peak' : 'Estimated peak day';
      metaPill = `Cycle Day ${dayInfo.cycleDay}`;
      metaClass = 'honey';
    } else if (dayInfo.phase === 'fertile') {
      eyebrow = 'Fertile Window';
      eyebrowClass = 'sage';
      const dToOv = analysis.currentFertile ? diffDays(dayInfo.date, analysis.currentFertile.ovulation) : null;
      mainText = dToOv === 1 ? 'Peak tomorrow' : dayInfo.isPeakFertile ? 'High chance' : 'Fertile';
      mainCompact = true;
      subText = dToOv > 0 ? `Ovulation est. in ${dToOv} ${dToOv === 1 ? 'day' : 'days'}` : 'Peak window';
      metaPill = `Cycle Day ${dayInfo.cycleDay}`;
      metaClass = 'sage';
    } else if (dayInfo.phase === 'luteal' && dayInfo.dpo && dayInfo.dpo > 0) {
      eyebrow = 'Two-Week Wait';
      eyebrowClass = 'sage';
      mainText = `${dayInfo.dpo} DPO`;
      subText =
        analysis.daysUntilNextPeriod !== null && analysis.daysUntilNextPeriod > 0
          ? `Period est. in ${analysis.daysUntilNextPeriod}d`
          : `Cycle Day ${dayInfo.cycleDay}`;
      metaPill = analysis.nextPeriodStart ? `Next period ~${formatShortDate(analysis.nextPeriodStart)}` : 'Luteal phase';
    } else if (dayInfo.phase === 'late') {
      const lateDays = analysis.nextPeriodStart ? diffDays(analysis.nextPeriodStart, dayInfo.date) : 0;
      eyebrow = 'Period Expected';
      eyebrowClass = 'honey';
      mainText = lateDays > 0 ? `${lateDays}d late` : 'Today';
      mainCompact = lateDays === 0;
      subText = `Cycle Day ${dayInfo.cycleDay}`;
      metaPill = 'Consider testing or waiting';
      metaClass = 'honey';
    } else {
      const dToOv = analysis.currentFertile ? diffDays(dayInfo.date, analysis.currentFertile.ovulation) : null;
      eyebrow = 'TTC Mode';
      eyebrowClass = 'sage';
      if (dToOv !== null && dToOv > 0) {
        mainText = `${dToOv} ${dToOv === 1 ? 'day' : 'days'}`;
        subText = 'until est. ovulation';
        metaPill = `Fertile window ~${formatShortDate(analysis.currentFertile.start)}`;
        metaClass = 'sage';
      } else {
        mainText = `Day ${dayInfo.cycleDay}`;
        subText = dayInfo.phaseLabel;
        metaPill = analysis.nextPeriodStart ? `Next period ~${formatShortDate(analysis.nextPeriodStart)}` : '';
      }
    }
  } else {
    // Track Cycle Mode
    const dUntil = analysis.nextPeriodStart ? diffDays(dayInfo.date, analysis.nextPeriodStart) : null;
    if (selDate === today && estimate) {
      const days = analysis.currentCycleDay;
      eyebrow = 'Cycle day';
      mainText = String(days);
      const until = diffDays(today, analysis.periodStartRange?.earliest || analysis.nextPeriodStart);
      const through = diffDays(today, analysis.periodStartRange?.latest || analysis.nextPeriodStart);
      if (until > 0 && dayInfo.isOvulation) {
        eyebrow = 'Estimated';
        mainText = 'Ovulation';
        mainCompact = true;
        subText = `Cycle Day ${days}`;
      } else if (until > 0) {
        eyebrow = 'Next period';
        mainText = analysis.periodStartRange ? `${until}–${through} days` : `~${until} ${until === 1 ? 'day' : 'days'}`;
        mainCompact = mainText.length > 7;
        subText = `Cycle Day ${days}`;
      } else {
        subText = 'Near estimated start';
      }
      metaPill = 'Period start · ' + estimate.date;
      metaClass = 'rose';
      if (through < 0) {
        subText = 'Past the estimate';
        metaPill = 'Estimated start · ' + estimate.date;
      }
    } else if (dayInfo.isPredictedPeriod) {
      eyebrow = 'Predicted';
      eyebrowClass = 'rose';
      mainText = 'Period due';
      mainCompact = true;
      subText = selDate === today ? 'Expected around today' : formatShortDate(selDate);
      metaPill = `Cycle Day ${dayInfo.cycleDay || '—'}`;
      metaClass = 'rose';
    } else if (dayInfo.phase === 'ovulation') {
      eyebrow = 'Mid-Cycle';
      eyebrowClass = 'honey';
      mainText = 'Ovulation';
      mainCompact = true;
      subText = `Estimated · Day ${dayInfo.cycleDay}`;
      metaPill = dUntil !== null && dUntil > 0 ? `Next period in ${dUntil}d` : 'Fertile window';
      metaClass = 'honey';
    } else {
      eyebrow = dayInfo.phaseLabel;
      eyebrowClass = dayInfo.phase === 'fertile' ? 'sage' : '';
      mainText = dayInfo.cycleDay ? `Day ${dayInfo.cycleDay}` : 'Cycle';
      subText = formatShortDate(selDate);
      metaPill = dayInfo.phase === 'fertile' ? 'Fertile window est.' : `Avg ${analysis.avgCycleLength}d cycle`;
      if (dayInfo.phase === 'fertile') metaClass = 'sage';
    }
  }

  // Footnote
  let footnote = '';
  if (analysis.currentCycle) {
    if (analysis.manualOverride) {
      footnote = `Using manual override: ${analysis.avgCycleLength}d cycle · ${analysis.avgPeriodLength}d period`;
    } else if (analysis.usingDefaults) {
      footnote = `Using ${analysis.avgCycleLength}d default cycle · Estimates refine as you log`;
    } else {
      const range =
        analysis.cycleMin && analysis.cycleMax && analysis.cycleMin !== analysis.cycleMax
          ? ` (${analysis.cycleMin}–${analysis.cycleMax}d)`
          : '';
      footnote = `Avg ${analysis.avgCycleLength}d cycle${range} · ${analysis.includedCompletedCount} logged`;
    }
    if (!isTTC && dayInfo.isFertile && !dayInfo.isOvulation && selDate === today) subText = 'Est. fertile window';
    if (!isTTC && estimate) footnote = dayInfo.isActualPeriod ? 'Next start · ' + estimate.date + ' · ' + estimate.basis : estimate.basis;
    if (settings.postBirthControl) {
      footnote += ' · Timing can vary';
    }
  }

  // Context-aware primary & secondary buttons (includes smart "Period ended" action!)
  const activePeriod = analysis.periods.find((p) => selDate >= p.start && selDate <= p.end);
  const periodDayNum = activePeriod ? diffDays(activePeriod.start, selDate) + 1 : 0;
  const yesterdayISO = addDays(selDate, -1);
  const yesterdayInfo = getDayInfo(yesterdayISO, analysis);
  const canAskPeriodContinue =
    !dayInfo.isActualPeriod &&
    yesterdayInfo.isActualPeriod &&
    analysis.currentCycle &&
    diffDays(analysis.currentCycle.start, selDate) >= 1 &&
    diffDays(analysis.currentCycle.start, selDate) <= 7 &&
    settings.dismissedPeriodContinueFor !== analysis.currentCycle.start;

  let primaryActionBtn;
  let secondaryActionBtn;
  let extraActionHTML = '';

  if (dayInfo.isActualPeriod && periodDayNum > 1) {
    primaryActionBtn = `<button type="button" class="btn btn-primary" data-action="open-log" data-date="${selDate}">${icons.edit()} Edit flow</button>`;
    secondaryActionBtn = `<button type="button" class="btn btn-outline" data-action="end-period" data-date="${selDate}">${icons.check()} Period ended</button>`;
    extraActionHTML = `<button type="button" class="muted-link" style="margin-top:6px; position:relative; z-index:1;" data-action="open-log" data-date="${selDate}">Log symptoms, mood, or note</button>`;
  } else if (dayInfo.isActualPeriod) {
    primaryActionBtn = `<button type="button" class="btn btn-primary" data-action="open-log" data-date="${selDate}">${icons.edit()} Edit flow</button>`;
    secondaryActionBtn = `<button type="button" class="btn btn-secondary" data-action="open-log" data-date="${selDate}">${icons.plus()} Daily log</button>`;
  } else if (canAskPeriodContinue) {
    primaryActionBtn = `<button type="button" class="btn btn-primary" data-action="quick-period-start" data-date="${selDate}">${icons.dropFilled()} Still on period</button>`;
    secondaryActionBtn = `<button type="button" class="btn btn-outline" data-action="mark-period-ended" data-date="${yesterdayISO}">${icons.check()} Period ended</button>`;
  } else {
    primaryActionBtn = `<button type="button" class="btn btn-primary" data-action="quick-period-start" data-date="${selDate}">${icons.dropFilled()} Log period</button>`;
    secondaryActionBtn = `<button type="button" class="btn btn-secondary" data-action="open-log" data-date="${selDate}">${icons.plus()} Daily log</button>`;
  }

  // Snapshot pills for selected date
  const entry = dayInfo.entry || {};
  const snapshotPills = [];
  if (entry.vitamin) snapshotPills.push('<span class="chip sage">Prenatal vitamin</span>');
  if (entry.bp) snapshotPills.push(`<span class="chip">${escapeHTML(entry.bp)} mmHg</span>`);
  if (entry.weight) snapshotPills.push(`<span class="chip">${escapeHTML(entry.weight)}</span>`);
  if (entry.doctor) snapshotPills.push('<span class="chip sage">Doctor’s notes</span>');
  if (entry.flow) {
    snapshotPills.push(`<span class="chip rose">${icons.drop()} ${escapeHTML(labelFor(FLOW_OPTIONS, entry.flow))}</span>`);
  }
  if (entry.mucus) {
    const cls = entry.mucus === 'egg_white' || entry.mucus === 'watery' ? 'sage' : '';
    snapshotPills.push(`<span class="chip ${cls}">${escapeHTML(labelFor(MUCUS_OPTIONS, entry.mucus))} discharge</span>`);
  }
  if (entry.intimacy) {
    const cls = entry.intimacy === 'unprotected' ? 'honey' : '';
    snapshotPills.push(`<span class="chip ${cls}">${icons.heart()} ${escapeHTML(labelFor(INTIMACY_OPTIONS, entry.intimacy))}</span>`);
  }
  if (entry.lhTest) {
    const cls = entry.lhTest === 'peak' ? 'honey' : entry.lhTest === 'positive' ? 'sage' : '';
    snapshotPills.push(`<span class="chip ${cls}">LH: ${escapeHTML(labelFor(LH_OPTIONS, entry.lhTest))}</span>`);
  }
  if (entry.pregnancyTest) {
    const cls = entry.pregnancyTest === 'positive' ? 'rose' : entry.pregnancyTest === 'faint' ? 'honey' : '';
    snapshotPills.push(`<span class="chip ${cls}">Test: ${escapeHTML(labelFor(PREGNANCY_OPTIONS, entry.pregnancyTest))}</span>`);
  }
  if (entry.bbt !== undefined && entry.bbt !== null && entry.bbt !== '') {
    snapshotPills.push(`<span class="chip sage">${icons.thermometer()} ${escapeHTML(temperature(entry, settings.tempUnit))}°${escapeHTML(settings.tempUnit)}</span>`);
  }
  (entry.symptoms || []).forEach((s) => {
    snapshotPills.push(`<span class="chip">${escapeHTML(labelFor([...SYMPTOM_OPTIONS, ...PREGNANCY_SYMPTOMS], s))}</span>`);
  });
  (entry.moods || []).forEach((m) => {
    snapshotPills.push(`<span class="chip">${escapeHTML(labelFor(MOOD_OPTIONS, m))}</span>`);
  });

  // Backup reminder banner (default: monthly; configurable in Settings: Off / 2 wks / 1 mo)
  const logCount = Object.keys(appState.data.logs).length;
  const reminderDays =
    settings.backupReminderDays === undefined ? 30 : Number(settings.backupReminderDays);
  const backupRefISO = settings.lastBackupAt || settings.backupClockStartAt;
  const daysSinceBackupRef = backupRefISO
    ? Math.floor((Date.now() - new Date(backupRefISO).getTime()) / 86400000)
    : 0;
  const daysSinceDismiss = settings.backupBannerDismissedAt
    ? Math.floor((Date.now() - new Date(settings.backupBannerDismissedAt).getTime()) / 86400000)
    : 999;
  const showBackupBanner =
    reminderDays > 0 &&
    logCount >= 1 &&
    daysSinceBackupRef >= reminderDays &&
    daysSinceDismiss >= 7;
  const backupBannerTitle = settings.lastBackupAt
    ? 'Time for a quick backup?'
    : 'Save your first backup?';
  const backupBannerSub = settings.lastBackupAt
    ? `Last exported ${daysSinceBackupRef} days ago · ${logCount} logged`
    : `${logCount} ${logCount === 1 ? 'day' : 'days'} logged on this device`;


  viewRoot.innerHTML = `
    <header class="top-header">
      <div class="brand-group">
        <h1 class="brand-title">bb<span class="brand-dot">.</span>flo</h1>
        <span class="date-subtitle">${escapeHTML(headerInfo.prefix)}</span>
      </div>
      <button type="button" class="mode-pill ${pregnancy || isTTC ? 'ttc' : ''}" data-action="${pregnancy ? 'pregnancy-setup' : 'toggle-mode'}" aria-label="${pregnancy ? 'Edit pregnancy dates' : 'Switch tracking mode'}">
        <span class="mode-dot"></span>
        <span>${pregnancy ? 'Pregnancy' : isTTC ? 'TTC mode' : 'Track cycle'}</span>
      </button>
    </header>

    <section class="week-strip" aria-label="This week">
      ${weekDaysHTML}
    </section>

    ${pregnancy ? pregnancyCard(pregnancy, selDate, entry) : `
    <section class="hero-card ${heroPhaseClass}">
      <div class="hero-ring-wrap">
        ${renderCycleRingSVG(analysis, dayInfo)}
        <div class="hero-ring-center">
          <span class="hero-eyebrow ${eyebrowClass}">${escapeHTML(eyebrow)}</span>
          <div class="hero-main ${mainCompact ? 'compact' : ''}">${escapeHTML(mainText)}</div>
          <div class="hero-sub">${escapeHTML(subText)}</div>
        </div>
      </div>

      <div class="hero-actions">
        ${primaryActionBtn}
        ${secondaryActionBtn}
      </div>
      ${extraActionHTML}
      ${metaPill ? `<span class="hero-meta-pill ${metaClass}">${escapeHTML(metaPill)}</span>` : ''}

      ${footnote ? `<div class="hero-footnote">${escapeHTML(footnote)}</div>` : ''}
      <button type="button" class="dive-link" data-action="go-math">
        ${icons.math()} See how this is calculated ${icons.arrowRight()}
      </button>
    </section>

    `}
    ${isTTC ? ttcCard(analysis, selDate, entry) : ''}
    ${showBackupBanner ? `
      <div class="banner">
        <div class="banner-text">
          <strong>${escapeHTML(backupBannerTitle)}</strong>
          <span>${escapeHTML(backupBannerSub)}</span>
        </div>
        <div class="banner-actions">
          <button type="button" class="btn btn-outline btn-sm" data-action="backup-json">Save</button>
          <button type="button" class="icon-btn ghost" data-action="dismiss-backup-banner" aria-label="Snooze 1 week">${icons.close()}</button>
        </div>
      </div>
    ` : ''}

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHTML(headerInfo.prefix === 'Today' ? 'Logged today' : `Logged · ${formatShortDate(selDate)}`)}</h2>
        <button type="button" class="card-action ${isTTC ? 'sage' : ''}" data-action="open-log" data-date="${selDate}">
          ${snapshotPills.length > 0 || entry.note ? 'Edit' : 'Add'}
        </button>
      </div>
      ${snapshotPills.length > 0 || entry.note ? `
        <div class="chip-row">${snapshotPills.join('')}</div>
        ${entry.note ? `<p class="log-note-preview">"${escapeHTML(entry.note)}"</p>` : ''}
      ` : `
        <div class="chip-row">
          ${pregnancy ? '' : `
          <button type="button" class="chip chip-quick" data-action="open-log" data-date="${selDate}" data-focus="flow">${icons.plus()} Flow / spotting</button>
          <button type="button" class="chip chip-quick" data-action="open-log" data-date="${selDate}" data-focus="mucus">${icons.plus()} Discharge</button>
          `}
          <button type="button" class="chip chip-quick" data-action="open-log" data-date="${selDate}" data-focus="symptoms">${icons.plus()} Symptoms</button>
          ${pregnancy ? '' : `<button type="button" class="chip chip-quick" data-action="open-log" data-date="${selDate}" data-focus="intimacy">${icons.plus()} Intimacy</button>`}
          ${isTTC ? `<button type="button" class="chip chip-quick" data-action="open-log" data-date="${selDate}" data-focus="ttc">${icons.plus()} LH / Test</button>` : ''}
        </div>
      `}
    </section>
  `;
}

function renderCalendarView() {
  const analysis = appState.analysis;
  const estimate = periodEstimate(analysis);
  const { calYear, calMonth } = appState;
  const today = getTodayISO();
  const selDate = appState.selectedDate || today;

  const firstOfMonth = `${calYear}-${String(calMonth).padStart(2, '0')}-01`;
  const startDow = dayOfWeek(firstOfMonth);
  const totalDays = daysInMonth(calYear, calMonth);
  const gridStart = addDays(firstOfMonth, -startDow);
  const cellCount = Math.ceil((startDow + totalDays) / 7) * 7;

  const pregnancy = analysis.settings.pregnancy;
  const cellsHTML = Array.from({ length: cellCount }, (_, i) => {
    const d = addDays(gridStart, i);
    const { month, day } = parseISO(d);
    const info = getDayInfo(d, analysis);
    const classes = ['cal-cell'];
    const pregnancyDay = pregnancy ? age(pregnancy, d) : null;
    if (pregnancy?.due === d) classes.push('is-ovulation');
    if (month !== calMonth) classes.push('outside');
    if (d === today) classes.push('is-today');
    if (d === selDate) classes.push('is-selected');
    if (info.isActualPeriod) classes.push('is-period');
    else if (info.isPredictedPeriod) classes.push('is-predicted-period');
    else if (info.isOvulation) classes.push('is-ovulation');
    else if (info.isFertile) classes.push('is-fertile');

    const dots = [];
    if (info.isSpotting) dots.push('<span class="tiny-dot spotting"></span>');
    if (info.entry?.lhTest === 'peak' || info.entry?.pregnancyTest === 'positive') {
      dots.push('<span class="tiny-dot honey"></span>');
    } else if (info.entry?.intimacy) {
      dots.push('<span class="tiny-dot sage"></span>');
    } else if (info.hasLog && !info.isActualPeriod) {
      dots.push('<span class="tiny-dot soft"></span>');
    }

    return `
      <button type="button" class="${classes.join(' ')}" data-action="cal-select-date" data-date="${d}" aria-label="${escapeHTML(formatFullDate(d))}">
        <span class="cal-day-num">${day}</span>
        <span class="cal-dots">${pregnancyDay && pregnancyDay.days >= 0 && d <= (pregnancy.due > today ? pregnancy.due : today) && pregnancyDay.days % 7 === 0
          ? `<span class="week-label">${pregnancyDay.days / 7}w</span>` : ''}${dots.join('')}</span>
      </button>
    `;
  }).join('');

  // Selected day detail panel
  const selInfo = getDayInfo(selDate, analysis);
  const entry = selInfo.entry || {};
  const detailPills = [];
  if (entry.vitamin) detailPills.push('<span class="chip sage">Prenatal vitamin</span>');
  if (entry.bp) detailPills.push(`<span class="chip">${escapeHTML(entry.bp)} mmHg</span>`);
  if (entry.weight) detailPills.push(`<span class="chip">${escapeHTML(entry.weight)}</span>`);
  if (entry.doctor) detailPills.push('<span class="chip sage">Doctor’s notes</span>');
  if (entry.flow) detailPills.push(`<span class="chip rose">${escapeHTML(labelFor(FLOW_OPTIONS, entry.flow))}</span>`);
  if (entry.mucus) detailPills.push(`<span class="chip ${entry.mucus === 'egg_white' || entry.mucus === 'watery' ? 'sage' : ''}">${escapeHTML(labelFor(MUCUS_OPTIONS, entry.mucus))}</span>`);
  if (entry.intimacy) detailPills.push(`<span class="chip ${entry.intimacy === 'unprotected' ? 'honey' : ''}">${icons.heart()} ${escapeHTML(labelFor(INTIMACY_OPTIONS, entry.intimacy))}</span>`);
  if (entry.lhTest) detailPills.push(`<span class="chip sage">LH: ${escapeHTML(labelFor(LH_OPTIONS, entry.lhTest))}</span>`);
  if (entry.pregnancyTest) detailPills.push(`<span class="chip honey">Test: ${escapeHTML(labelFor(PREGNANCY_OPTIONS, entry.pregnancyTest))}</span>`);
  if (entry.bbt) detailPills.push(`<span class="chip sage">${escapeHTML(temperature(entry, analysis.settings.tempUnit))}°${escapeHTML(analysis.settings.tempUnit)}</span>`);
  (entry.symptoms || []).forEach((s) => detailPills.push(`<span class="chip">${escapeHTML(labelFor([...SYMPTOM_OPTIONS, ...PREGNANCY_SYMPTOMS], s))}</span>`));
  (entry.moods || []).forEach((m) => detailPills.push(`<span class="chip">${escapeHTML(labelFor(MOOD_OPTIONS, m))}</span>`));

  viewRoot.innerHTML = `
    <header class="top-header">
      <h1 class="page-title">Calendar</h1>
      <button type="button" class="btn btn-secondary btn-sm" data-action="cal-jump-today">Today</button>
    </header>

    <section class="card" id="cal-card">
      <div class="cal-header">
        <h2 class="cal-month-title">${escapeHTML(formatMonthYear(calYear, calMonth))}</h2>
        <div class="cal-nav-group">
          <button type="button" class="icon-btn" data-action="cal-prev" aria-label="Previous month">${icons.chevronLeft()}</button>
          <button type="button" class="icon-btn" data-action="cal-next" aria-label="Next month">${icons.chevronRight()}</button>
        </div>
      </div>

      <div class="cal-weekdays" style="margin-top: 12px;">
        <div class="cal-weekday">S</div>
        <div class="cal-weekday">M</div>
        <div class="cal-weekday">T</div>
        <div class="cal-weekday">W</div>
        <div class="cal-weekday">T</div>
        <div class="cal-weekday">F</div>
        <div class="cal-weekday">S</div>
      </div>

      <div class="cal-grid" id="cal-grid">
        ${cellsHTML}
      </div>

      <div class="cal-legend">
        ${pregnancy ? '<span class="legend-item"><span class="legend-swatch ovulation"></span>Due date</span>' : `
        <span class="legend-item"><span class="legend-swatch period"></span>Period</span>
        <span class="legend-item"><span class="legend-swatch predicted"></span>Predicted</span>
        <span class="legend-item"><span class="legend-swatch fertile"></span>Fertile est.</span>
        <span class="legend-item"><span class="legend-swatch ovulation"></span>Ovulation est.</span>
        <span class="legend-item"><span class="legend-swatch spotting"></span>Spotting</span>
        `}
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHTML(formatFullDate(selDate))}</h2>
          <div class="date-subtitle" style="margin-top: 2px;">
            ${pregnancy ? (selDate > today && selDate > pregnancy.due ? 'After due date' : age(pregnancy, selDate).label) : selInfo.cycleDay ? `Cycle Day ${selInfo.cycleDay} · ` : ''}${pregnancy ? '' : escapeHTML(selInfo.phaseLabel)}
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-log" data-date="${selDate}">
          ${selInfo.hasLog ? 'Edit log' : 'Add log'}
        </button>
      </div>
      ${detailPills.length > 0 || entry.note ? `
        <div class="chip-row">${detailPills.join('')}</div>
        ${entry.note ? `<p class="log-note-preview">"${escapeHTML(entry.note)}"</p>` : ''}
      ` : `<div class="date-subtitle">Nothing logged for this day.</div>`}
    </section>

    ${analysis.predictedPeriods.length > 0 ? `
      <section class="card">
        <div class="card-header" style="margin-bottom: 10px;">
          <h2 class="card-title">Next 3 predicted periods</h2>
          <button type="button" class="card-action sage" data-action="go-math">See math</button>
        </div>
        ${estimate && analysis.settings.mode === 'track' ? `<p class="settings-row-desc">Next estimated start · ${estimate.date}<br>${estimate.basis}. Shaded dates show estimated bleeding days.</p>` : ''}
        <div class="upcoming-list">
          ${analysis.predictedPeriods.slice(0, 3).map((p, idx) => {
            const away = diffDays(today, p.start);
            const awayLabel = idx === 0 && analysis.settings.mode === 'track' ? 'Estimate' : away < 0 ? `${Math.abs(away)}d late` : away === 0 ? 'Today' : `in ${away}d`;
            const fw = analysis.fertileWindows.find((f) => f.start > addDays(p.start, -22) && f.end < p.start);
            const sub = idx === 0 && analysis.currentFertile
              ? `Est. ovulation ~${formatShortDate(analysis.currentFertile.ovulation)}`
              : fw
                ? `Fertile window ~${formatShortDate(fw.start)} – ${formatShortDate(fw.end)}`
                : `${analysis.avgPeriodLength}d period est.`;
            return `
              <button type="button" class="upcoming-item" style="width:100%; text-align:left;" data-action="cal-select-date" data-date="${p.start}">
                <div>
                  <div class="upcoming-dates">${escapeHTML(formatShortDate(p.start))} – ${escapeHTML(formatShortDate(p.end))}</div>
                  <div class="upcoming-sub">${escapeHTML(sub)}</div>
                </div>
                <span class="upcoming-away">${escapeHTML(awayLabel)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </section>
    ` : ''}
  `;
}

function renderHistoryChartSVG(analysis) {
  const {cycles, avgCycleLength, cycleMin, cycleMax} = analysis;
  const completed = cycles.filter((c) => !c.isCurrent && !c.pregnancyGap && c.cycleLength > 0).slice(-8);
  if (completed.length === 0) return '';

  const width = 340;
  const height = 152;
  const padLeft = 28;
  const padBottom = 26;
  const padTop = 18;
  const chartW = width - padLeft - 8;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(cycleMax || 0, avgCycleLength + 6, ...completed.map((c) => c.cycleLength), 35);
  const minVal = Math.max(0, Math.min(cycleMin || 18, 18, ...completed.map((c) => c.cycleLength)) - 2);
  const range = Math.max(10, maxVal - minVal);
  const yFor = (val) => padTop + chartH - ((val - minVal) / range) * chartH;

  const slotW = chartW / completed.length;
  const barW = Math.min(28, slotW * 0.56);
  const avgY = yFor(avgCycleLength);

  const bars = completed.map((c, idx) => {
    const x = padLeft + idx * slotW + (slotW - barW) / 2;
    const y = yFor(c.cycleLength);
    const barH = Math.max(6, padTop + chartH - y);
    const fill = c.excluded ? '#DDD3CB' : c.isPossibleOutlier ? '#C78A4B' : '#C86D5B';
    const label = formatShortDate(c.start);
    const valueY = Math.abs(y - 5 - avgY) < 10 ? avgY - 7 : y - 5;
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="${fill}" opacity="${c.excluded ? 0.65 : 0.9}" />
      <text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(11,valueY).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#6F615B">${c.cycleLength}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#9A8C85">${escapeHTML(label)}</text>
    `;
  }).join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" style="width: 100%; max-width: 420px; display: block;" role="img" aria-label="Cycle lengths chart">
        ${cycleMax > cycleMin ? `<rect x="${padLeft}" y="${yFor(cycleMax)}" width="${chartW}" height="${yFor(cycleMin)-yFor(cycleMax)}" fill="var(--sage-soft)" rx="3"/>` : ''}
        <line x1="${padLeft}" x2="${width - 6}" y1="${avgY.toFixed(1)}" y2="${avgY.toFixed(1)}" stroke="#5C8E75" stroke-width="1.3" stroke-dasharray="4 4" />
        <text x="2" y="${(avgY + 3).toFixed(1)}" font-size="9.5" font-weight="600" fill="#3F6B55">${avgCycleLength}</text>
        ${bars}
      </svg>
    </div>
  `;
}

function renderHistoryView() {
  const analysis = appState.analysis;
  const { cycles, avgCycleLength, avgPeriodLength, cycleMin, cycleMax, usingDefaults } = analysis;
  const reversed = [...cycles].reverse();

  const cycleRange =
    analysis.includedCompletedCount >= 2 && cycleMin !== null && cycleMax !== null
      ? cycleMin === cycleMax
        ? 'Steady'
        : `${cycleMin}–${cycleMax} days`
      : 'Needs 2+ cycles';

  const cyclesListHTML = reversed.length === 0
    ? `
      <div class="card empty-state">
        <div class="empty-icon">${icons.history()}</div>
        <h3 class="empty-title">No cycle history yet</h3>
        <p class="empty-text">Once you log your period days, bb.flo will track your average cycle length, range, and patterns here.</p>
        <button type="button" class="btn btn-primary btn-sm" data-action="quick-period-start" data-date="${getTodayISO()}">Log period start</button>
      </div>
    `
    : `<div class="cycle-list">
        ${reversed.map((c) => {
          const badgeClass = c.isCurrent
            ? 'current'
            : c.isPossibleOutlier
              ? 'outlier'
              : '';
          const badgeText = c.beforeStop ? 'Earlier' : c.pregnancyGap ? 'Paused' : c.isCurrent
            ? `Day ${diffDays(c.start, getTodayISO()) + 1}`
            : `${c.cycleLength} days`;
          const dateRange = c.end
            ? `${formatShortDate(c.start)} – ${formatShortDate(c.end)}`
            : `${formatShortDate(c.start)} – Present`;

          return `
            <div class="cycle-item ${c.excluded ? 'excluded' : ''}">
              <div class="cycle-item-top">
                <div>
                  <div class="cycle-item-dates">${escapeHTML(dateRange)}</div>
                  <div class="cycle-item-sub">
                    ${c.periodLength}d period${c.lhPeakDate ? ` · LH peak ${escapeHTML(formatShortDate(c.lhPeakDate))}` : ''}${c.isPossibleOutlier && !c.excluded ? ' · Unusual length' : ''}
                  </div>
                </div>
                <span class="cycle-badge ${badgeClass}">${escapeHTML(badgeText)}</span>
              </div>
              ${c.beforeStop ? '<span class="date-subtitle">Before stop date · excluded from averages</span>' : c.pregnancyGap ? '<span class="date-subtitle">Pregnancy · excluded from averages</span>' : !c.isCurrent ? `
                <div class="cycle-item-footer">
                  <span>${c.excluded ? 'Excluded from average' : 'Included in average'}</span>
                  <button type="button" class="cycle-toggle-btn" data-action="toggle-exclude-cycle" data-start="${c.start}">
                    ${c.excluded ? 'Include' : 'Exclude outlier'}
                  </button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>`;

  const chartHTML = renderHistoryChartSVG(analysis);
  const patterns = buildSymptomPatterns(analysis);
  const hasPatterns =
    patterns.topPeriodSymptoms.length > 0 ||
    patterns.topOverallSymptoms.length > 0 ||
    patterns.topPeriodMoods.length > 0 ||
    patterns.fertileMucusSummary !== null;

  const patternsHTML = hasPatterns
    ? `
      <section class="card">
        <div class="card-header" style="margin-bottom: 6px;">
          <h2 class="card-title">Your patterns</h2>
          <span class="date-subtitle">${patterns.totalLoggedDays} days logged</span>
        </div>

        ${patterns.fertileMucusSummary ? `
          <div class="phase-row" style="background: var(--sage-soft); margin-bottom: 8px;">
            <span class="phase-row-name" style="color: var(--sage-deep);">${icons.leaf()} Fertile discharge</span>
            <span class="phase-row-rule" style="color: var(--sage-deep);">
              ${patterns.fertileMucusSummary.minDay === patterns.fertileMucusSummary.maxDay
                ? `Day ${patterns.fertileMucusSummary.avgDay}`
                : `Days ${patterns.fertileMucusSummary.minDay}–${patterns.fertileMucusSummary.maxDay} (avg ${patterns.fertileMucusSummary.avgDay})`}
            </span>
          </div>
        ` : ''}

        ${patterns.topPeriodSymptoms.length > 0 ? `
          <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-top: 6px;">Most common on your period</div>
          ${patterns.topPeriodSymptoms.map((s) => `
            <div class="pattern-row">
              <span class="pattern-name">${escapeHTML(labelFor(SYMPTOM_OPTIONS, s.id))}</span>
              <span class="pattern-count">${s.periodCount}/${patterns.periodCount} ${patterns.periodCount === 1 ? 'period' : 'periods'}</span>
            </div>
          `).join('')}
        ` : patterns.topOverallSymptoms.length > 0 ? `
          <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-top: 6px;">Most logged symptoms</div>
          ${patterns.topOverallSymptoms.map((s) => `
            <div class="pattern-row">
              <span class="pattern-name">${escapeHTML(labelFor(SYMPTOM_OPTIONS, s.id))}</span>
              <span class="pattern-count">${s.dayCount} ${s.dayCount === 1 ? 'day' : 'days'}</span>
            </div>
          `).join('')}
        ` : ''}

        ${patterns.topPeriodMoods.length > 0 ? `
          <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin: 12px 0 6px;">Period moods</div>
          <div class="chip-row">
            ${patterns.topPeriodMoods.map((m) => `<span class="chip">${escapeHTML(labelFor(MOOD_OPTIONS, m.id))} · ${m.dayCount}d</span>`).join('')}
          </div>
        ` : ''}
      </section>
    `
    : '';

  viewRoot.innerHTML = `
    <header class="top-header">
      <h1 class="page-title">History</h1>
      <button type="button" class="card-action sage" data-action="go-math">See the math →</button>
    </header>

    ${ttcHistory(analysis)}
    <section class="stats-grid">
      <div class="stat-card">
        <span class="stat-label">Avg cycle</span>
        <span class="stat-value">${avgCycleLength}d</span>
        <span class="stat-sub">${analysis.manualOverride ? 'Manual setting' : usingDefaults ? 'Default estimate' : escapeHTML(cycleRange)}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Avg period</span>
        <span class="stat-value">${avgPeriodLength}d</span>
        <span class="stat-sub">${analysis.manualOverride ? 'Manual setting' : analysis.includedPeriodsForAvg.length ? analysis.includedPeriodsForAvg.length + ' logged' : 'Default estimate'}</span>
      </div>
    </section>

    ${analysis.settings.postBirthControl && (analysis.settings.birthControlStopped || analysis.settings.birthControlMethod) ? `
      <div class="card settings-row-desc">
        <strong>Stopped birth control</strong> · ${escapeHTML([analysis.settings.birthControlMethod,
          analysis.settings.birthControlStopped && formatFullDate(analysis.settings.birthControlStopped)].filter(Boolean).join(' · '))}
      </div>` : ''}
    ${chartHTML ? `
      <section class="card">
        <div class="card-header" style="margin-bottom: 4px;">
          <h2 class="card-title">Cycle lengths</h2>
          <span class="date-subtitle" style="color: var(--sage-deep);">--- avg</span>
        </div>
        ${chartHTML}
        ${analysis.includedCompletedCount >= 2 ? `<p class="settings-row-desc">${analysis.cycleVariability ? `Green band · ${cycleMin}–${cycleMax} days. A ${analysis.cycleVariability}-day spread across ${analysis.includedCompletedCount} recent cycles.` : `Your last ${analysis.includedCompletedCount} included cycles were all ${cycleMin} days.`}</p>` : '<p class="settings-row-desc">Two completed cycles are needed to compare lengths.</p>'}
        ${analysis.completedCycles.some(c => c.excluded) ? '<span class="settings-row-desc">Gray bars are excluded from averages.</span>' : ''}
      </section>
    ` : ''}

    ${patternsHTML}

    ${cycles.length ? `<details class="card trends"><summary>Cycle details · ${cycles.length}</summary>${cyclesListHTML}</details>` : cyclesListHTML}
    ${analysis.settings.pregnancies.map(p => `<section class="card">
      <h2 class="card-title">Pregnancy tracking</h2>
      <p class="settings-row-desc">${formatFullDate(p.started)} – ${formatFullDate(p.ended)} · Logs saved in Calendar</p>
      ${milestoneTimeline(p, analysis.logs, getTodayISO())}
    </section>`).join('')}


    <section class="card">
      <div class="card-header" style="margin-bottom: 8px;">
        <h2 class="card-title">Doctor-ready summary</h2>
      </div>
      <p class="settings-row-desc" style="margin: 0 0 12px;">Quickly copy your last 6 cycles or export a spreadsheet for an OB-GYN visit.</p>
      <div style="display: flex; gap: 10px;">
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-action="copy-summary">${icons.copy()} Copy summary</button>
        <button type="button" class="btn btn-outline btn-sm" style="flex:1;" data-action="export-csv">${icons.download()} Export CSV</button>
      </div>
    </section>
  `;
}

function renderMathView() {
  const analysis = appState.analysis;
  const {
    settings,
    periods,
    recentCyclesForAvg,
    includedPeriodsForAvg,
    excludedCount,
    avgCycleLength,
    avgPeriodLength,
    lutealLength,
    usingDefaults,
    currentCycle,
    currentFertile,
    nextPeriodStart,
  } = analysis;

  const patterns = buildSymptomPatterns(analysis);

  // Step 2: Live average cycle equation
  let cycleEqHTML = '';
  if (analysis.manualOverride) {
    cycleEqHTML = `
      <div class="formula-box">
        Manual override enabled in Settings:<br/>
        <span class="formula-result">${avgCycleLength} days</span> (ignores rolling avg)
      </div>
    `;
  } else if (usingDefaults) {
    cycleEqHTML = `
      <div class="formula-box">
        No eligible completed cycles yet → using default:<br/>
        <span class="formula-result">${avgCycleLength} days</span> (editable in Settings)
      </div>
    `;
  } else {
    const lens = recentCyclesForAvg.map((c) => c.cycleLength);
    const sum = lens.reduce((a, b) => a + b, 0);
    const rawAvg = (sum / lens.length).toFixed(2).replace(/\.00$/, '');
    cycleEqHTML = `
      <div class="formula-box">
        (${lens.join(' + ')}) ÷ ${lens.length} = ${rawAvg}<br/>
        Rounded → <span class="formula-result">${avgCycleLength} days</span>
      </div>
    `;
  }

  // Step 3: Live average period equation
  let periodEqHTML = '';
  if (analysis.manualOverride) {
    periodEqHTML = `
      <div class="formula-box">
        Manual override enabled in Settings:<br/>
        <span class="formula-result">${avgPeriodLength} days</span>
      </div>
    `;
  } else if (includedPeriodsForAvg.length === 0) {
    periodEqHTML = `
      <div class="formula-box">
        No eligible finished periods yet → using default:<br/>
        <span class="formula-result">${avgPeriodLength} days</span>
      </div>
    `;
  } else {
    const pLens = includedPeriodsForAvg.map((p) => p.periodLength);
    const pSum = pLens.reduce((a, b) => a + b, 0);
    const pRaw = (pSum / pLens.length).toFixed(2).replace(/\.00$/, '');
    periodEqHTML = `
      <div class="formula-box">
        (${pLens.join(' + ')}) ÷ ${pLens.length} = ${pRaw}<br/>
        Rounded → <span class="formula-result">${avgPeriodLength} days</span>
      </div>
    `;
  }

  // Step 4 & 5: Live next period & ovulation equations
  let nextPeriodEqHTML = '';
  let ovulationEqHTML = '';
  let fertileEqHTML = '';

  if (!currentCycle) {
    nextPeriodEqHTML = `<div class="formula-box">last_period_start + ${avgCycleLength} days<br/><span class="formula-result">Log Day 1 to see your date</span></div>`;
    ovulationEqHTML = `<div class="formula-box">next_period − ${lutealLength} days<br/><span class="formula-result sage">Or LH peak + 1 day</span></div>`;
    fertileEqHTML = `<div class="formula-box">[ovulation − 5d, ovulation + 1d]<br/><span class="formula-result sage">6-day fertile window</span></div>`;
  } else if (currentCycle.lhPeakDate) {
    ovulationEqHTML = `
      <div class="formula-box">
        LH test (${formatShortDate(currentCycle.lhPeakDate)}) + 1 day<br/>
        → <span class="formula-result honey">${escapeHTML(formatShortDate(currentFertile.ovulation))}</span> (biology-anchored)
      </div>
    `;
    nextPeriodEqHTML = `
      <div class="formula-box">
        ovulation (${formatShortDate(currentFertile.ovulation)}) + ${lutealLength}d luteal<br/>
        → <span class="formula-result">${escapeHTML(formatShortDate(nextPeriodStart))}</span>
      </div>
    `;
    fertileEqHTML = `
      <div class="formula-box">
        [${formatShortDate(currentFertile.ovulation)} − 5d, + 1d]<br/>
        → <span class="formula-result sage">${escapeHTML(formatShortDate(currentFertile.start))} – ${escapeHTML(formatShortDate(currentFertile.end))}</span>
      </div>
    `;
  } else {
    nextPeriodEqHTML = `
      <div class="formula-box">
        ${escapeHTML(formatShortDate(currentCycle.start))} + ${avgCycleLength} days<br/>
        → <span class="formula-result">${escapeHTML(formatShortDate(nextPeriodStart))}</span>
      </div>
    `;
    ovulationEqHTML = `
      <div class="formula-box">
        ${escapeHTML(formatShortDate(nextPeriodStart))} − ${lutealLength}d luteal<br/>
        → <span class="formula-result honey">${escapeHTML(formatShortDate(currentFertile.ovulation))}</span>
      </div>
    `;
    fertileEqHTML = `
      <div class="formula-box">
        [${escapeHTML(formatShortDate(currentFertile.ovulation))} − 5d, + 1d]<br/>
        → <span class="formula-result sage">${escapeHTML(formatShortDate(currentFertile.start))} – ${escapeHTML(formatShortDate(currentFertile.end))}</span>
      </div>
    `;
  }

  viewRoot.innerHTML = `
    <header class="top-header">
      <h1 class="page-title">How it works</h1>
      <span class="date-subtitle">No black box</span>
    </header>

    <section class="insight-card">
      <div class="insight-icon sage">${icons.math()}</div>
      <div>
        <h3 class="insight-title">100% transparent calendar math</h3>
        <p class="insight-text">bb.flo doesn’t use hidden AI or sell guesses. Every date below uses <strong>your actual logged numbers</strong> and simple open formulas.</p>
      </div>
    </section>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num">1</span>
        <h2 class="formula-title">Spotting & period detection</h2>
      </div>
      <div class="formula-box">
        Period days = {Light, Medium, Heavy}<br/>
        Spotting = ignored for Cycle Day 1<br/>
        Logged so far: <span class="formula-result">${periods.length} ${periods.length === 1 ? 'period' : 'periods'}</span> · ${patterns.totalSpottingDays} spotting ${patterns.totalSpottingDays === 1 ? 'day' : 'days'}
      </div>
      <p class="formula-explain">A 1-day unlogged gap inside a bleed stays grouped as the same period. Two or more unlogged days separate one period from the next.</p>
    </article>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num">2</span>
        <h2 class="formula-title">Average cycle length</h2>
      </div>
      ${cycleEqHTML}
      ${settings.postBirthControl && settings.birthControlStopped ? `<p class="formula-explain">Averages include only cycles and periods starting on or after ${formatFullDate(settings.birthControlStopped)}.</p>` : ''}
      <p class="formula-explain">
        Rolling average of up to your last <strong>6 completed, non-excluded cycles</strong> (rounded, clamped 18–60d). Cycles under 21d or over 45d are flagged as unusual so you can exclude outliers in History${excludedCount > 0 ? ` — currently excluding ${excludedCount}` : ''}.
      </p>
    </article>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num">3</span>
        <h2 class="formula-title">Average period length</h2>
      </div>
      ${periodEqHTML}
      <p class="formula-explain">Mean duration of up to your last 6 <strong>finished</strong>, non-excluded periods. An in-progress period waits until it ends (or 2+ days after its last bleed day) so logging Day 1 won’t skew predictions down to 1 day.</p>
    </article>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num">4</span>
        <h2 class="formula-title">Next predicted period</h2>
      </div>
      ${nextPeriodEqHTML}
      ${periodEstimate(analysis) ? `<p class="formula-explain"><strong>${periodEstimate(analysis).date}</strong> · ${periodEstimate(analysis).basis}.
        ${analysis.periodStartRange ? 'The range adds your shortest and longest recent cycle lengths to the first day of this cycle.' : 'One date is shown when there is no observed range or a manual setting or LH test determines the estimate.'}
        Your period can start outside the estimate. Don’t use these dates as contraception.</p>` : ''}
      <p class="formula-explain">Normally counts forward from Day 1 by your average cycle length. If you log a <strong>Positive/Peak LH test</strong>, it dynamically adjusts from that ovulation estimate instead.</p>
    </article>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num honey">5</span>
        <h2 class="formula-title">Estimated ovulation day</h2>
      </div>
      ${ovulationEqHTML}
      <p class="formula-explain">Ovulation happens roughly a <strong>luteal phase</strong> (${lutealLength} days, editable in Settings) before the next period. Logging an LH surge overrides the calendar estimate with biology (+1 day).</p>
    </article>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num sage">6</span>
        <h2 class="formula-title">6-day fertile window</h2>
      </div>
      ${fertileEqHTML}
      <p class="formula-explain">Sperm can survive up to ~5 days inside the body, while an egg lives ~12–24 hours after release. <strong>Peak fertility</strong> is the day before ovulation and ovulation day itself.</p>
    </article>

    <article class="formula-card">
      <div class="formula-step">
        <span class="formula-num sage">7</span>
        <h2 class="formula-title">Cycle phases & DPO</h2>
      </div>
      <div class="phase-table">
        <div class="phase-row">
          <span class="phase-row-name"><span class="legend-swatch period"></span>Period</span>
          <span class="phase-row-rule">Logged Light / Medium / Heavy</span>
        </div>
        <div class="phase-row">
          <span class="phase-row-name"><span class="tiny-dot soft"></span>Follicular</span>
          <span class="phase-row-rule">After period → before fertile window</span>
        </div>
        <div class="phase-row">
          <span class="phase-row-name"><span class="legend-swatch fertile"></span>Fertile / Peak</span>
          <span class="phase-row-rule">Ovulation − 5d → Ovulation + 1d</span>
        </div>
        <div class="phase-row">
          <span class="phase-row-name"><span class="tiny-dot honey"></span>Luteal & DPO</span>
          <span class="phase-row-rule">DPO = date − est. ovulation</span>
        </div>
      </div>
    </article>

    <section class="card" style="background: var(--honey-soft); border-color: rgba(199, 138, 75, 0.25);">
      <h3 class="insight-title" style="color: #6B4720; margin-bottom: 4px;">What calendar math can’t know</h3>
      <p class="insight-text" style="color: #7A542A;">
        Real ovulation can shift with stress, sleep, travel, illness, or natural cycle variability. Calendar predictions are estimates only — not medical advice or guaranteed contraception.
      </p>
    </section>
  `;
}

function renderSettingsView() {
  const analysis = appState.analysis;
  const { settings } = appState.data;
  const pregnancy = settings.pregnancy;
  const isTTC = !pregnancy && settings.mode === 'ttc';
  const logCount = Object.keys(appState.data.logs).length;
  const lastBackupText = settings.lastBackupAt
    ? `Last export: ${new Date(settings.lastBackupAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
    : 'No backup exported yet';

  const hasLoggedCycles = analysis.includedCompletedCount > 0;
  const hasLoggedPeriods = analysis.includedPeriodsForAvg.length > 0;
  const showOverrideToggle = hasLoggedCycles || hasLoggedPeriods;
  const manualOverride = Boolean(settings.manualOverride);

  const cyclePrefDesc = manualOverride
    ? 'Manual override active'
    : hasLoggedCycles
      ? `Calculated from ${analysis.includedCompletedCount} logged ${analysis.includedCompletedCount === 1 ? 'cycle' : 'cycles'}`
      : 'Default until you complete 1 cycle';
  const periodPrefDesc = manualOverride
    ? 'Manual override active'
    : hasLoggedPeriods
      ? `Calculated from ${analysis.includedPeriodsForAvg.length} logged ${analysis.includedPeriodsForAvg.length === 1 ? 'period' : 'periods'}`
      : 'Default until you log a period';
  const suggestTurnOffPostBC =
    settings.postBirthControl &&
    (analysis.includedCompletedCount >= 6 ||
      (analysis.includedCompletedCount >= 3 && analysis.cycleVariability <= 7));

  viewRoot.innerHTML = `
    <header class="top-header">
      <h1 class="page-title">Settings</h1>
      <span class="date-subtitle">v${APP_VERSION}</span>
    </header>

    ${pregnancy ? `
      <div class="settings-group-label">Pregnancy</div>
      <section class="card settings-btn-stack">
        <h2 class="card-title">Due ${formatFullDate(pregnancy.due)}</h2>
        <p class="settings-row-desc">Period and fertility predictions are paused. Update your due date if your care team changes it.</p>
        <button class="btn btn-sage" data-action="pregnancy-setup">Edit pregnancy dates</button>
        <button class="btn btn-secondary" data-action="stop-pregnancy">Stop pregnancy tracking</button>
      </section>
    ` : `
    <div class="settings-group-label">Mode</div>
    <section class="card">
      <div class="segmented">
        <button type="button" class="seg-btn ${!isTTC ? 'active' : ''}" data-action="set-mode" data-mode="track">Track Cycle</button>
        <button type="button" class="seg-btn ${isTTC ? 'active ttc' : ''}" data-action="set-mode" data-mode="ttc">Trying to Conceive</button>
      </div>
      <p class="settings-row-desc" style="margin: 10px 2px 0;">
        ${isTTC
          ? 'Highlights fertile window, ovulation countdown, DPO, and unlocks LH tests, pregnancy tests & BBT in your daily log.'
          : 'Focuses on cycle day, next period estimate, spotting vs. flow, discharge, intimacy, and symptoms.'}
      </p>
    </section>

    ${isTTC ? `<section class="card settings-btn-stack">
      <label class="settings-row-title">Trying since
        <input class="input-field" type="date" data-action="trying-since" max="${getTodayISO()}" value="${settings.ttcStart || getTodayISO()}">
      </label><p class="settings-row-desc">Used for your TTC history. Adjust this if you started earlier.</p>
      <button class="btn btn-sage" data-action="pregnancy-setup">Set up pregnancy tracking</button>
    </section>` : ''}
    <div class="settings-group-label">Cycle Preferences</div>
    <section class="card">
      <div class="settings-row">
        <div class="settings-row-info">
          <span class="settings-row-title">Cycle length</span>
          <span class="settings-row-desc" ${!manualOverride && hasLoggedCycles ? 'style="color: var(--sage-deep); font-weight: 600;"' : ''}>${escapeHTML(cyclePrefDesc)}</span>
        </div>
        ${manualOverride || !hasLoggedCycles ? `
          <div class="stepper">
            <button type="button" class="stepper-btn" data-action="step-setting" data-key="defaultCycleLength" data-delta="-1" aria-label="Decrease">−</button>
            <span class="stepper-val">${settings.defaultCycleLength}d</span>
            <button type="button" class="stepper-btn" data-action="step-setting" data-key="defaultCycleLength" data-delta="1" aria-label="Increase">+</button>
          </div>
        ` : `
          <span class="cycle-badge current" style="font-size: 14px; padding: 6px 13px;">${analysis.avgCycleLength}d</span>
        `}
      </div>

      <div class="settings-row">
        <div class="settings-row-info">
          <span class="settings-row-title">Period length</span>
          <span class="settings-row-desc" ${!manualOverride && hasLoggedPeriods ? 'style="color: var(--sage-deep); font-weight: 600;"' : ''}>${escapeHTML(periodPrefDesc)}</span>
        </div>
        ${manualOverride || !hasLoggedPeriods ? `
          <div class="stepper">
            <button type="button" class="stepper-btn" data-action="step-setting" data-key="defaultPeriodLength" data-delta="-1" aria-label="Decrease">−</button>
            <span class="stepper-val">${settings.defaultPeriodLength}d</span>
            <button type="button" class="stepper-btn" data-action="step-setting" data-key="defaultPeriodLength" data-delta="1" aria-label="Increase">+</button>
          </div>
        ` : `
          <span class="cycle-badge current" style="font-size: 14px; padding: 6px 13px;">${analysis.avgPeriodLength}d</span>
        `}
      </div>

      <div class="settings-row">
        <div class="settings-row-info">
          <span class="settings-row-title">Luteal phase</span>
          <span class="settings-row-desc">Ovulation to period · Leave at 14 if unsure</span>
        </div>
        <div class="stepper">
          <button type="button" class="stepper-btn" data-action="step-setting" data-key="lutealLength" data-delta="-1" aria-label="Decrease">−</button>
          <span class="stepper-val">${settings.lutealLength}d</span>
          <button type="button" class="stepper-btn" data-action="step-setting" data-key="lutealLength" data-delta="1" aria-label="Increase">+</button>
        </div>
      </div>

      <div class="settings-row">
        <div class="settings-row-info">
          <span class="settings-row-title">Recently off birth control</span>
          <span class="settings-row-desc">Add a stop date to start a new baseline</span>
        </div>
        <label class="switch">
          <input type="checkbox" data-action="toggle-setting" aria-label="Recently off birth control" data-key="postBirthControl" ${settings.postBirthControl ? 'checked' : ''} />
          <span class="switch-slider"></span>
        </label>
      </div>
      ${settings.postBirthControl ? `
        <div class="settings-btn-stack bc-fields">
          <label class="settings-row-title">Date stopped (optional)
            <input class="input-field" type="date" data-action="bc-date" max="${getTodayISO()}" value="${settings.birthControlStopped || ''}">
          </label>
          <label class="settings-row-title">Method (optional)
            <select class="input-field" data-action="bc-method">
              <option value="">Not specified</option>
              ${BIRTH_CONTROL_METHODS.map(m => `<option ${settings.birthControlMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </label>
          <p class="settings-row-desc">With a stop date, averages use only cycles and periods that started on or after it. Earlier logs stay in History. Turn this off to include them again. The method is for your records.</p>
        </div>` : ''}
      ${suggestTurnOffPostBC ? `
        <div class="phase-row" style="background: var(--sage-soft); margin: 4px 0 8px;">
          <span class="phase-row-rule" style="color: var(--sage-deep); text-align: left;">
            ${analysis.includedCompletedCount} cycles logged. You can keep this setting as long as it helps.
          </span>
          <button type="button" class="btn btn-outline btn-sm" style="min-height: 30px; padding: 4px 10px; font-size: 12px;" data-action="turn-off-post-bc">Turn off</button>
        </div>
      ` : ''}

      <div class="settings-row">
        <div class="settings-row-info">
          <span class="settings-row-title">Temperature unit</span>
          <span class="settings-row-desc">For optional BBT logging</span>
        </div>
        <div class="segmented compact">
          <button type="button" class="seg-btn ${settings.tempUnit === 'F' ? 'active' : ''}" data-action="set-temp-unit" data-unit="F">°F</button>
          <button type="button" class="seg-btn ${settings.tempUnit === 'C' ? 'active' : ''}" data-action="set-temp-unit" data-unit="C">°C</button>
        </div>
      </div>

      ${showOverrideToggle ? `
        <div style="margin-top: 12px;">
          <button type="button" class="btn ${manualOverride ? 'btn-sage' : 'btn-outline'} btn-full btn-sm" data-action="toggle-manual-override">
            ${manualOverride ? 'Use automatic averages instead' : 'Override cycle & period lengths manually'}
          </button>
        </div>
      ` : ''}

      <p class="settings-row-desc" style="margin: 10px 2px 0;">
        <strong>Luteal phase:</strong> most people leave this at <strong>14 days</strong> unless LH tests or BBT consistently show otherwise.
      </p>
    </section>

    `}
    <div class="settings-group-label">Backup & Privacy (On-Device)</div>
    <section class="card">
      <div class="settings-row" style="padding-top: 0;">
        <div class="settings-row-info">
          <span class="settings-row-title">${logCount} logged ${logCount === 1 ? 'day' : 'days'} stored locally</span>
          <span class="settings-row-desc">${escapeHTML(lastBackupText)}${appState.storagePersisted ? ' · Protected storage' : ''}</span>
        </div>
        <span style="color: var(--sage-deep);">${icons.lock()}</span>
      </div>

      <div class="settings-row">
        <div class="settings-row-info">
          <span class="settings-row-title">Backup reminder</span>
          <span class="settings-row-desc">Gentle banner on Today</span>
        </div>
        <div class="segmented three">
          <button type="button" class="seg-btn ${Number(settings.backupReminderDays) === 0 ? 'active' : ''}" data-action="set-backup-reminder" data-days="0">Off</button>
          <button type="button" class="seg-btn ${Number(settings.backupReminderDays) === 14 ? 'active' : ''}" data-action="set-backup-reminder" data-days="14">2 wks</button>
          <button type="button" class="seg-btn ${(settings.backupReminderDays === undefined ? 30 : Number(settings.backupReminderDays)) === 30 ? 'active' : ''}" data-action="set-backup-reminder" data-days="30">1 mo</button>
        </div>
      </div>

      <div class="settings-btn-stack" style="margin-top: 12px;">
        <button type="button" class="btn btn-primary btn-full" data-action="backup-json">
          ${icons.upload()} Back Up to Files (JSON)
        </button>
        <button type="button" class="btn btn-outline btn-full" data-action="check-backup">
          ${icons.check()} Check a backup
        </button>
        <button type="button" class="btn btn-outline btn-full" data-action="trigger-restore">
          ${icons.download()} Restore from File
        </button>
        <button type="button" class="btn btn-secondary btn-full ${logCount === 0 ? 'is-disabled' : ''}" data-action="export-csv" aria-disabled="${logCount === 0 ? 'true' : 'false'}">
          ${icons.copy()} Export CSV Spreadsheet
        </button>
      </div>
      <p class="settings-row-desc" style="margin: 10px 2px 0;">
        On iPhone, "Back Up to Files" opens the Share menu — tap <strong>Save to Files</strong> to store it on your iPhone or in iCloud Drive.<br/>
        <strong>Check a backup</strong> compares a saved file with this device without changing anything. The export date alone can’t confirm a file was saved.
      </p>
    </section>

    <div class="settings-group-label">Add to iPhone Home Screen</div>
    <section class="card">
      <div style="display:flex; align-items:center; gap:10px;">
        <span style="color: var(--rose-deep);">${icons.shareBox()}</span>
        <span class="settings-row-title">Use bb.flo like a native app</span>
      </div>
      <ol class="guide-steps">
        <li>Open this page in <strong>Safari</strong> on your iPhone.</li>
        <li>Tap the <strong>Share</strong> button at the bottom.</li>
        <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
      </ol>
    </section>

    <div class="settings-group-label">Start over</div>
    <section class="card">
      <p class="settings-row-desc" style="margin: 0 0 10px;">
        This erases all your logs, notes and settings from this copy of bb.flo. You’ll see the welcome screen again.
      </p>
      <p class="settings-row-desc" style="margin: 0 0 14px;">
        <strong>Saved backup files stay in Files or iCloud Drive.</strong> To keep your latest entries, use Back Up to Files above before you start over.
      </p>
      <button type="button" class="btn btn-danger-soft btn-full" data-action="clear-all-data">
        ${icons.trash()} Erase my data and start over
      </button>
    </section>

    <div class="privacy-footer">
      <strong>bb.flo</strong> has no accounts, no ads, no analytics, and no servers.<br/>
      Your health data stays only on this device unless you save a backup file — you can delete saved backup files anytime in the iPhone Files app.<br/>
      Predictions are estimates only — not medical advice or guaranteed contraception.
    </div>
  `;
}

function renderActiveView() {
  updateTabBar();
  const p = appState.data.settings.pregnancy;
  if (p && ['history', 'math'].includes(appState.tab)) {
    viewRoot.innerHTML = pregnancySummary(p, appState.data.logs, appState.tab === 'math', PREGNANCY_SYMPTOMS);
    return;
  }
  if (appState.tab === 'today') renderTodayView();
  else if (appState.tab === 'calendar') renderCalendarView();
  else if (appState.tab === 'history') renderHistoryView();
  else if (appState.tab === 'math') renderMathView();
  else if (appState.tab === 'settings') renderSettingsView();
}

// ---------- Modals (Daily Log, Onboarding, Restore Preview) ----------

function hasRecentPeriodBefore(dateISO, lookbackDays = 3) {
  for (let i = 1; i <= lookbackDays; i++) {
    const d = addDays(dateISO, -i);
    if (isPeriodFlow(appState.data.logs[d]?.flow)) return true;
  }
  return false;
}

function openLogSheet(dateISO, focusSection = null, presetFlow = null) {
  const existing = appState.data.logs[dateISO] || {};
  const draft = {
    vitamin: !!existing.vitamin,
    doctor: existing.doctor || '',
    bp: existing.bp || '',
    weight: existing.weight || '',
    flow: existing.flow || presetFlow || null,
    mucus: existing.mucus || null,
    intimacy: existing.intimacy || null,
    symptoms: [...(existing.symptoms || [])],
    moods: [...(existing.moods || [])],
    lhTest: existing.lhTest || null,
    pregnancyTest: existing.pregnancyTest || null,
    bbt: temperature(existing, appState.data.settings.tempUnit) ?? '',
    bbtUnit: appState.data.settings.tempUnit,
    note: existing.note || '',
  };
  const showTTC =
    appState.data.settings.mode === 'ttc' ||
    focusSection === 'ttc' ||
    Boolean(existing.lhTest || existing.pregnancyTest || existing.bbt);

  appState.modal = {
    type: 'log',
    date: dateISO,
    draft,
    showTTC,
    focusSection,
    startOffsetDays: 0, // 0 = this day, 1/2/3 = earlier days, 'custom' = date picker
    customStartDate: '',
  };
  renderModal();

  if (focusSection) {
    setTimeout(() => {
      const target = modalRoot.querySelector(`[data-section="${focusSection}"]`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }
}

function openOnboardingModal() {
  appState.modal = {
    type: 'onboarding',
    draft: {
      mode: appState.data.settings.mode || 'track',
      lastPeriodStart: '',
      postBirthControl: false,
      defaultCycleLength: appState.data.settings.defaultCycleLength || 28,
    },
  };
  renderModal();
}

function closeModal() {
  const closing = appState.modal;
  modalRoot.classList.remove('open');
  modalRoot.setAttribute('aria-hidden', 'true');
  setTimeout(() => {
    if (appState.modal === closing && !modalRoot.classList.contains('open')) {
      appState.modal = null;
      modalRoot.innerHTML = '';
    }
  }, 240);
}

function renderModal() {
  if (!appState.modal) {
    closeModal();
    return;
  }

  if (appState.modal.type === 'milestones') {
    modalRoot.innerHTML = milestoneSheet(appState.data.settings.pregnancy);
  } else if (appState.modal.type === 'pregnancy') {
    modalRoot.innerHTML = setupSheet(appState.analysis, appState.modal.positive);
  } else if (appState.modal.type === 'log') {
    const { date, draft, showTTC, startOffsetDays, customStartDate } = appState.modal;
    const header = formatDayHeader(date);
    const unit = appState.data.settings.tempUnit || 'F';
    const settings = appState.data.settings;
    const pregnant = (settings.pregnancy && date >= addDays(settings.pregnancy.due, -280) && (!draft.flow || date >= settings.pregnancy.started)) ||
      settings.pregnancies.some(p => date >= p.started && date < p.ended) ||
      draft.symptoms.some(id => ['preg_spotting', 'preg_bleeding', 'aversions', 'vomiting'].includes(id)) && !draft.flow;
    const testOptions = `
              <div class="log-section">
                <div class="log-section-head">
                  <h3 class="log-section-title" style="color: var(--sage-deep);">Pregnancy test</h3>
                </div>
                <div class="pill-select-grid">
                  ${PREGNANCY_OPTIONS.map((opt) => `
                    <button type="button" class="pill-option ${draft.pregnancyTest === opt.id ? `selected ${opt.color === 'rose' ? 'rose' : opt.color === 'honey' ? 'honey' : ''}` : ''}" data-action="draft-toggle" data-field="pregnancyTest" data-value="${opt.id}">${opt.label}</button>
                  `).join('')}
                </div>
              </div>
    `;
    const isNewPeriodStart =
      isPeriodFlow(draft.flow) && !hasRecentPeriodBefore(date, 3);

    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Daily log">
        <div class="sheet-grabber"></div>
        <div class="sheet-header">
          <button type="button" class="icon-btn" data-action="log-shift-day" data-delta="-1" aria-label="Previous day">${icons.chevronLeft()}</button>
          <div class="sheet-title-group">
            <h2 class="sheet-title">${escapeHTML(header.prefix === 'Today' ? 'Today' : formatShortDate(date))}</h2>
            <span class="sheet-subtitle">${escapeHTML(header.full)}</span>
          </div>
          <button type="button" class="icon-btn" data-action="log-shift-day" data-delta="1" aria-label="Next day">${icons.chevronRight()}</button>
        </div>

        <div class="sheet-body">
          ${pregnant || showTTC || draft.vitamin ? `<label class="settings-row-title">
            <input id="draft-vitamin" type="checkbox" ${draft.vitamin ? 'checked' : ''}> Prenatal vitamin taken
          </label>` : ''}
          ${pregnant ? '' : `
          <div class="log-section" data-section="flow">
            <div class="log-section-head">
              <h3 class="log-section-title">Bleeding & flow</h3>
              <span class="log-section-hint">Spotting won't start a cycle</span>
            </div>
            <div class="flow-grid">
              ${FLOW_OPTIONS.map((opt) => `
                <button type="button" class="option-tile ${draft.flow === opt.id ? 'selected rose' : ''}" data-action="draft-toggle" data-field="flow" data-value="${opt.id}">
                  <span style="color: ${draft.flow === opt.id ? 'var(--rose-deep)' : 'var(--rose)'};">${opt.id === 'spotting' ? icons.drop() : icons.dropFilled()}</span>
                  <span>${opt.label}</span>
                </button>
              `).join('')}
            </div>
            ${isNewPeriodStart ? `
              <div style="margin-top: 6px; padding: 11px 12px; border-radius: 14px; background: var(--rose-soft); border: 1px solid rgba(200, 109, 91, 0.2);">
                <div style="font-size: 12.5px; font-weight: 650; color: var(--rose-deep); margin-bottom: 7px;">
                  When did this period start?
                </div>
                <div class="pill-select-grid" style="gap: 6px;">
                  <button type="button" class="pill-option ${startOffsetDays === 0 ? 'selected rose' : ''}" style="padding: 6px 11px; font-size: 12px;" data-action="set-start-offset" data-offset="0">${date === getTodayISO() ? 'Today' : formatShortDate(date)}</button>
                  <button type="button" class="pill-option ${startOffsetDays === 1 ? 'selected rose' : ''}" style="padding: 6px 11px; font-size: 12px;" data-action="set-start-offset" data-offset="1">1 day ago</button>
                  <button type="button" class="pill-option ${startOffsetDays === 2 ? 'selected rose' : ''}" style="padding: 6px 11px; font-size: 12px;" data-action="set-start-offset" data-offset="2">2 days ago</button>
                  <button type="button" class="pill-option ${startOffsetDays === 3 ? 'selected rose' : ''}" style="padding: 6px 11px; font-size: 12px;" data-action="set-start-offset" data-offset="3">3 days ago</button>
                  <button type="button" class="pill-option ${startOffsetDays === 'custom' ? 'selected rose' : ''}" style="padding: 6px 11px; font-size: 12px;" data-action="set-start-offset" data-offset="custom">Pick date</button>
                </div>
                ${startOffsetDays === 'custom' ? `
                  <input id="draft-period-start" type="date" max="${addDays(date, -1)}" min="${addDays(date, -14)}" class="input-field" style="margin-top: 8px; padding: 8px 11px;" value="${escapeHTML(customStartDate || addDays(date, -4))}" />
                ` : ''}
                ${startOffsetDays !== 0 ? `
                  <div style="font-size: 11.5px; color: var(--rose-deep); margin-top: 6px;">
                    We’ll fill the earlier days so Cycle Day 1 is accurate.
                  </div>
                ` : ''}
              </div>
            ` : ''}
          </div>

          <div class="log-section" data-section="mucus">
            <div class="log-section-head">
              <h3 class="log-section-title">Discharge (cervical mucus)</h3>
              <span class="log-section-hint">Helpful for ovulation</span>
            </div>
            <div class="pill-select-grid">
              ${MUCUS_OPTIONS.map((opt) => `
                <button type="button" class="pill-option ${draft.mucus === opt.id ? `selected ${opt.color === 'sage' ? 'sage' : ''}` : ''}" data-action="draft-toggle" data-field="mucus" data-value="${opt.id}">${opt.label}</button>
              `).join('')}
            </div>
          </div>

          <div class="log-section" data-section="intimacy">
            <div class="log-section-head">
              <h3 class="log-section-title">Intimacy</h3>
            </div>
            <div class="pill-select-grid">
              ${INTIMACY_OPTIONS.map((opt) => `
                <button type="button" class="pill-option ${draft.intimacy === opt.id ? `selected ${opt.color === 'honey' ? 'honey' : ''}` : ''}" data-action="draft-toggle" data-field="intimacy" data-value="${opt.id}">${opt.label}</button>
              `).join('')}
            </div>
          </div>

          `}
          <div class="log-section" data-section="symptoms">
            <div class="log-section-head">
              <h3 class="log-section-title">Symptoms</h3>
              <span class="log-section-hint">Tap all that apply</span>
            </div>
            <div class="pill-select-grid">
              ${(pregnant ? PREGNANCY_SYMPTOMS : SYMPTOM_OPTIONS).map((opt) => `
                <button type="button" class="pill-option ${draft.symptoms.includes(opt.id) ? 'selected rose' : ''}" data-action="draft-multi" data-field="symptoms" data-value="${opt.id}">${opt.label}</button>
              `).join('')}
            </div>
          </div>

          <div class="log-section" data-section="moods">
            <div class="log-section-head">
              <h3 class="log-section-title">Mood</h3>
            </div>
            <div class="pill-select-grid">
              ${MOOD_OPTIONS.map((opt) => `
                <button type="button" class="pill-option ${draft.moods.includes(opt.id) ? 'selected' : ''}" data-action="draft-multi" data-field="moods" data-value="${opt.id}">${opt.label}</button>
              `).join('')}
            </div>
          </div>

          ${pregnant ? `
            ${testOptions}
            <label class="log-section-title">Weight (optional)
              <input id="draft-weight" class="input-field" maxlength="24" placeholder="Include lb or kg" value="${escapeHTML(draft.weight)}">
            </label>
          ` : showTTC ? `
            <div class="ttc-box" data-section="ttc">
              <div class="log-section">
                <div class="log-section-head">
                  <h3 class="log-section-title" style="color: var(--sage-deep);">LH / Ovulation test</h3>
                  <span class="log-section-hint">Peak updates ovulation</span>
                </div>
                <div class="pill-select-grid">
                  ${LH_OPTIONS.map((opt) => `
                    <button type="button" class="pill-option ${draft.lhTest === opt.id ? `selected ${opt.color === 'honey' ? 'honey' : opt.color === 'sage' ? 'sage' : ''}` : ''}" data-action="draft-toggle" data-field="lhTest" data-value="${opt.id}">${opt.label}</button>
                  `).join('')}
                </div>
              </div>

              ${testOptions}

              <div class="log-section">
                <div class="log-section-head">
                  <h3 class="log-section-title" style="color: var(--sage-deep);">Basal body temp (BBT)</h3>
                </div>
                <div class="bbt-row">
                  <input id="draft-bbt" type="number" step="0.01" inputmode="decimal" class="input-field" placeholder="${unit === 'F' ? '97.80' : '36.55'}" value="${escapeHTML(draft.bbt)}" />
                  <span class="bbt-unit">°${unit}</span>
                </div>
              </div>
            </div>
          ` : `
            <div>
              <button type="button" class="muted-link" data-action="reveal-ttc-fields">Log LH test, pregnancy test, or BBT</button>
            </div>
          `}

          ${!pregnant && draft.weight ? `<label class="log-section-title">Weight
            <input id="draft-weight" class="input-field" maxlength="24" value="${escapeHTML(draft.weight)}">
          </label>` : ''}
          ${pregnant || draft.bp ? `
            <div class="log-section">
              <div class="log-section-title">Blood pressure (optional) · mmHg</div>
              <div class="bp-pair">
                <input class="input-field" id="draft-top" inputmode="numeric" maxlength="3" aria-label="Systolic, top number" placeholder="Top" value="${escapeHTML(draft.bp.split('/')[0])}">
                <span>/</span>
                <input class="input-field" id="draft-bottom" inputmode="numeric" maxlength="3" aria-label="Diastolic, bottom number" placeholder="Bottom" value="${escapeHTML(draft.bp.split('/')[1])}">
              </div>
            </div>` : ''}
          ${pregnant || showTTC || draft.doctor ? `
            <label class="log-section-title">Doctor’s notes (optional)
              <textarea id="draft-doctor" maxlength="2000" class="textarea-field" placeholder="Questions, results or next steps">${escapeHTML(draft.doctor)}</textarea>
            </label>
          ` : ''}
          <div class="log-section" data-section="note">
            <div class="log-section-head">
              <h3 class="log-section-title">Note</h3>
            </div>
            <textarea id="draft-note" class="textarea-field" placeholder="Medications, stress, travel, anything worth remembering...">${escapeHTML(draft.note)}</textarea>
          </div>
        </div>

        <div class="sheet-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
          <button type="button" class="btn btn-primary" style="flex:1;" data-action="save-log">${icons.check()} Save log</button>
        </div>
      </div>
    `;
  } else if (appState.modal.type === 'onboarding') {
    const { draft } = appState.modal;
    modalRoot.innerHTML = `
      <div class="modal-backdrop"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Welcome to bb.flo">
        <div class="sheet-grabber"></div>
        <div class="sheet-body" style="padding-top: 18px;">
          <div class="onboarding-hero">
            <div class="onboarding-logo">bb</div>
            <h2 class="page-title" style="font-size: 24px;">Welcome to bb<span class="brand-dot">.</span>flo</h2>
            <p class="settings-row-desc" style="margin: 6px auto 0; max-width: 300px;">
              A calm, free, private cycle tracker. No account needed — everything stays on your iPhone.
            </p>
          </div>

          <div class="log-section">
            <h3 class="log-section-title">What are you focusing on right now?</h3>
            <div class="segmented">
              <button type="button" class="seg-btn ${draft.mode === 'track' ? 'active' : ''}" data-action="onboard-mode" data-mode="track">Track Cycle</button>
              <button type="button" class="seg-btn ${draft.mode === 'ttc' ? 'active ttc' : ''}" data-action="onboard-mode" data-mode="ttc">Trying to Conceive</button>
            </div>
          </div>

          <div class="log-section">
            <div class="log-section-head">
              <h3 class="log-section-title">When did your last period start?</h3>
              <span class="log-section-hint">Optional</span>
            </div>
            <input id="onboard-last-period" type="date" max="${getTodayISO()}" class="input-field" value="${escapeHTML(draft.lastPeriodStart)}" />
          </div>

          <div class="settings-row" style="padding: 8px 0;">
            <div class="settings-row-info">
              <span class="settings-row-title">Recently stopped birth control</span>
              <span class="settings-row-desc">Cycles can vary while settling in</span>
            </div>
            <label class="switch">
              <input id="onboard-post-bc" type="checkbox" ${draft.postBirthControl ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
          </div>
        </div>

        <div class="sheet-footer">
          <button type="button" class="btn btn-primary btn-full" data-action="finish-onboarding">Get started</button>
        </div>
      </div>
    `;
  } else if (appState.modal.type === 'restore') {
    const { payload } = appState.modal;
    const checking = appState.modal.checkOnly;
    const title = checking ? 'Backup check' : 'Restore backup';
    const comparison = compareBackup(payload, appState.data);
    const {first, last, missing, extra, different, settingsMatch} = comparison;
    const sameLogs = !(missing || extra || different);
    const exportDate = payload.exportedAt
      ? new Date(payload.exportedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'Unknown date';

    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="sheet-grabber"></div>
        <div class="sheet-header">
          <div style="width:36px;"></div>
          <div class="sheet-title-group">
            <h2 class="sheet-title">${title}</h2>
            <span class="sheet-subtitle">${escapeHTML(exportDate)}</span>
          </div>
          <button type="button" class="icon-btn ghost" data-action="close-modal" aria-label="Close">${icons.close()}</button>
        </div>
        <div class="sheet-body">
          <p style="margin:0; font-size:14.5px; color: var(--text-secondary);">
            <strong>${payload.logCount} logged ${payload.logCount === 1 ? 'day' : 'days'}</strong>
            ${first ? ` · ${formatFullDate(first)} – ${formatFullDate(last)}` : ''}
            ${payload.settings.pregnancy ? ' · Pregnancy tracking' : ''}
          </p>
          <div class="settings-row-desc">
            ${sameLogs ? 'All logs match this device.' : `Only on this device · ${missing}<br>Only in the file · ${extra}<br>Days with different entries · ${different}`}
            <br>${settingsMatch ? 'Settings match.' : 'Settings differ.'}
          </div>
          ${checking ? `
            <p class="settings-row-desc">bb.flo can read this backup. Nothing was changed.</p>
            <button class="btn btn-sage btn-full" data-action="close-modal">Done</button>
          ` : `
            <p class="settings-row-desc">Merge keeps other days and uses the file’s entries on matching dates. Replace removes your current logs and settings and loads the file.</p>
            <div class="settings-btn-stack">
              <button type="button" class="btn btn-primary btn-full" data-action="confirm-restore" data-mode="merge">Merge with current data</button>
              <button type="button" class="btn btn-danger-soft btn-full" data-action="confirm-restore" data-mode="replace">Replace all current data</button>
              <button type="button" class="btn btn-secondary btn-full" data-action="close-modal">Cancel</button>
            </div>
          `}
        </div>
      </div>
    `;
  }

  // Trigger smooth open transition on next frame
  requestAnimationFrame(() => {
    modalRoot.classList.add('open');
    modalRoot.setAttribute('aria-hidden', 'false');
  });
}

function captureDraftTextFields() {
  if (!appState.modal || appState.modal.type !== 'log') return;
  const vitamin = document.getElementById('draft-vitamin');
  if (vitamin) appState.modal.draft.vitamin = vitamin.checked;
  for (const key of ['doctor', 'weight']) {
    const input = document.getElementById('draft-' + key);
    if (input) appState.modal.draft[key] = input.value;
  }
  const top = document.getElementById('draft-top');
  const bottom = document.getElementById('draft-bottom');
  if (top && bottom) appState.modal.draft.bp = top.value || bottom.value ? top.value + '/' + bottom.value : '';
  const noteEl = document.getElementById('draft-note');
  const bbtEl = document.getElementById('draft-bbt');
  if (noteEl) appState.modal.draft.note = noteEl.value;
  if (bbtEl) appState.modal.draft.bbt = bbtEl.value;
}

// ---------- Action Handlers ----------

function captureForSave() {
  captureDraftTextFields();
  const {bp} = appState.modal.draft;
  if (!bp || validPressure(bp)) return true;
  showToast('Enter both blood pressure numbers or clear both');
  document.getElementById('draft-top')?.focus();
  return false;
}

async function handleBackupJSON() {
  const payload = createBackupPayload(appState.data);
  const content = JSON.stringify(payload, null, 2);
  const result = await shareOrDownloadFile(
    content,
    getBackupFilename('json'),
    'application/json'
  );
  if (result.method === 'cancelled') return;
  appState.data.settings.lastBackupAt = new Date().toISOString();
  await persist();
  renderActiveView();
  showToast(
    result.method === 'share'
      ? 'Backup shared · Check Files to confirm'
      : 'Download requested · Check Files to confirm'
  );
}

async function handleExportCSV() {
  if (Object.keys(appState.data.logs).length === 0) {
    showToast('Nothing logged yet to export');
    return;
  }
  const csv = buildCSV(appState.data.logs, appState.data.settings);
  const result = await shareOrDownloadFile(
    csv,
    getBackupFilename('csv'),
    'text/csv;charset=utf-8'
  );
  if (result.method === 'cancelled') return;
  showToast(result.method === 'share' ? 'CSV ready to save' : 'CSV exported');
}

async function handleCopySummary() {
  const summary = buildDoctorSummary(appState.analysis);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(summary);
      showToast('Cycle summary copied');
      return;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = summary;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  showToast('Cycle summary copied');
}

function shouldOfferPregnancy(date, entry) {
  const {settings, logs} = appState.data;
  return settings.mode === 'ttc' && !settings.pregnancy && date <= getTodayISO() &&
    entry?.pregnancyTest === 'positive' && logs[date]?.pregnancyTest !== 'positive';
}

function offerPregnancy() {
  appState.modal = { type: 'pregnancy', positive: true };
  renderModal();
}

async function handleAction(el) {
  const action = el.getAttribute('data-action');
  if (!action) return;

  const {settings, logs} = appState.data;
  const today = getTodayISO();
  switch (action) {
    case 'edit-milestones':
      appState.modal = {type: 'milestones'};
      renderModal();
      break;
    case 'clear-milestone':
      document.getElementById('milestone-' + el.dataset.key).value = '';
      break;
    case 'save-milestones': {
      if (!settings.pregnancy || appState.modal?.type !== 'milestones') return;
      const milestones = {};
      const start = addDays(settings.pregnancy.due, -280);
      for (const key of Object.keys(milestoneLabels)) {
        const input = document.getElementById('milestone-' + key);
        const date = input.value;
        if (input.validity.badInput || (date && date !== settings.pregnancy.milestones?.[key] &&
            (!validDate(date) || date < start || date > today))) {
          document.getElementById('milestone-error').textContent =
            `Choose a date from ${formatFullDate(start)} through today.`;
          input.focus();
          return;
        }
        if (date) milestones[key] = date;
      }
      settings.pregnancy.milestones = milestones;
      await persist();
      closeModal();
      const panel = viewRoot.querySelector('.milestones');
      const scrollTop = viewRoot.scrollTop;
      panel.outerHTML = milestoneTimeline(settings.pregnancy, logs, today);
      viewRoot.querySelector('.milestones').open = true;
      viewRoot.scrollTop = scrollTop;
      showToast('Milestones saved');
      break;
    }
    case 'pregnancy-setup':
      appState.modal = { type: 'pregnancy' };
      renderModal();
      break;
    case 'save-pregnancy': {
      const lmp = document.getElementById('preg-lmp').value;
      const override = document.getElementById('preg-due').value;
      const due = override || (validDate(lmp) && addDays(lmp, 280));
      if (!validDate(due) || (lmp && (!validDate(lmp) || lmp > today || lmp >= due)) ||
          diffDays(today, due) > 280 || diffDays(today, due) < -28) {
        document.getElementById('preg-error').textContent =
          'Check the dates. Enter a recent last period or a due date between four weeks ago and 40 weeks from today.';
        return;
      }
      settings.pregnancy = {
        ...settings.pregnancy,
        lmp, due, confirmed: !!override, started: settings.pregnancy?.started || today,
        cycleStart: settings.pregnancy?.cycleStart || appState.analysis.currentCycle?.start || null,
      };
      settings.onboarded = true;
      await persist();
      closeModal();
      appState.selectedDate = today;
      appState.tab = 'today';
      renderActiveView();
      viewRoot.scrollTop = 0;
      break;
    }
    case 'stop-pregnancy': {
      if (!settings.pregnancy || !window.confirm('Stop pregnancy tracking? Your logs and notes will stay in Calendar. Cycle predictions will resume after you log a new period.')) return;
      settings.pregnancies = [...settings.pregnancies, {...settings.pregnancy, ended: today}];
      settings.pregnancy = null;
      settings.mode = 'track';
      settings.ttcStart = null;
      appState.selectedDate = today;
      await persist();
      renderActiveView();
      break;
    }
    case 'vitamin': {
      const date = el.getAttribute('data-date');
      const entry = logs[date] || {};
      const updated = cleanLogEntry({...entry, vitamin: !entry.vitamin});
      if (updated) logs[date] = updated;
      else delete logs[date];
      await persist();
      renderActiveView();
      break;
    }
    case 'select-date': {
      appState.selectedDate = el.getAttribute('data-date');
      renderTodayView();
      break;
    }
    case 'cal-select-date': {
      const date = el.getAttribute('data-date');
      appState.selectedDate = date;
      const p = parseISO(date);
      appState.calYear = p.year;
      appState.calMonth = p.month;
      renderCalendarView();
      break;
    }
    case 'cal-prev': {
      appState.calMonth -= 1;
      if (appState.calMonth < 1) {
        appState.calMonth = 12;
        appState.calYear -= 1;
      }
      renderCalendarView();
      break;
    }
    case 'cal-next': {
      appState.calMonth += 1;
      if (appState.calMonth > 12) {
        appState.calMonth = 1;
        appState.calYear += 1;
      }
      renderCalendarView();
      break;
    }
    case 'cal-jump-today': {
      const t = getTodayISO();
      const p = parseISO(t);
      appState.selectedDate = t;
      appState.calYear = p.year;
      appState.calMonth = p.month;
      renderCalendarView();
      break;
    }
    case 'toggle-mode': {
      appState.data.settings.mode =
        appState.data.settings.mode === 'ttc' ? 'track' : 'ttc';
      await persist();
      renderActiveView();
      showToast(
        appState.data.settings.mode === 'ttc'
          ? 'Trying to Conceive mode on'
          : 'Track Cycle mode on'
      );
      break;
    }
    case 'set-mode': {
      appState.data.settings.mode = el.getAttribute('data-mode');
      await persist();
      renderActiveView();
      break;
    }
    case 'set-temp-unit': {
      // Preserve the previous unit on readings made before per-entry units existed.
      for (const e of Object.values(logs)) {
        if (e.bbt && !e.bbtUnit) e.bbtUnit = settings.tempUnit;
      }
      settings.tempUnit = el.getAttribute('data-unit');
      await persist();
      renderActiveView();
      break;
    }
    case 'turn-off-post-bc': {
      appState.data.settings.postBirthControl = false;
      await persist();
      renderActiveView();
      showToast('Post-BC notes turned off');
      break;
    }
    case 'toggle-manual-override': {
      const next = !Boolean(appState.data.settings.manualOverride);
      if (next) {
        // Seed manual steppers with current calculated averages so the jump is smooth
        if (appState.analysis.includedCompletedCount > 0) {
          appState.data.settings.defaultCycleLength = appState.analysis.avgCycleLength;
        }
        if (appState.analysis.includedPeriodsForAvg.length > 0) {
          appState.data.settings.defaultPeriodLength = appState.analysis.avgPeriodLength;
        }
      }
      appState.data.settings.manualOverride = next;
      await persist();
      renderActiveView();
      showToast(next ? 'Manual override enabled' : 'Using automatic averages');
      break;
    }
    case 'set-backup-reminder': {
      appState.data.settings.backupReminderDays = Number(el.getAttribute('data-days'));
      await persist();
      renderActiveView();
      const d = appState.data.settings.backupReminderDays;
      showToast(d === 0 ? 'Backup reminders off' : d === 14 ? 'Reminder set: every 2 weeks' : 'Reminder set: monthly');
      break;
    }
    case 'step-setting': {
      const key = el.getAttribute('data-key');
      const delta = Number(el.getAttribute('data-delta'));
      const bounds = {
        defaultCycleLength: [20, 45],
        defaultPeriodLength: [2, 10],
        lutealLength: [10, 17],
      };
      const [min, max] = bounds[key] || [1, 60];
      appState.data.settings[key] = clamp(
        (Number(appState.data.settings[key]) || min) + delta,
        min,
        max
      );
      await persist();
      renderActiveView();
      break;
    }
    case 'go-math': {
      appState.tab = 'math';
      renderActiveView();
      viewRoot.scrollTop = 0;
      break;
    }
    case 'end-period': {
      const date = el.getAttribute('data-date') || getTodayISO();
      const existing = appState.data.logs[date];
      if (existing) {
        const updated = { ...existing };
        delete updated.flow;
        const cleaned = cleanLogEntry(updated);
        if (cleaned) appState.data.logs[date] = cleaned;
        else delete appState.data.logs[date];
      }
      if (appState.analysis.currentCycle) {
        appState.data.settings.dismissedPeriodContinueFor =
          appState.analysis.currentCycle.start;
      }
      await persist();
      renderActiveView();
      showToast(`Period ended · Last day ${formatShortDate(addDays(date, -1))}`);
      break;
    }
    case 'mark-period-ended': {
      const lastDay = el.getAttribute('data-date');
      if (appState.analysis.currentCycle) {
        appState.data.settings.dismissedPeriodContinueFor =
          appState.analysis.currentCycle.start;
      }
      await persist();
      renderActiveView();
      showToast(
        lastDay
          ? `Period ended · Last day ${formatShortDate(lastDay)}`
          : 'Period marked ended'
      );
      break;
    }
    case 'quick-period-start': {
      const date = el.getAttribute('data-date') || getTodayISO();
      const existing = appState.data.logs[date] || {};
      const preset = isPeriodFlow(existing.flow) ? null : 'medium';
      openLogSheet(date, 'flow', preset);
      break;
    }
    case 'open-log': {
      const date = el.getAttribute('data-date') || getTodayISO();
      const focus = el.getAttribute('data-focus') || null;
      openLogSheet(date, focus);
      break;
    }
    case 'close-modal': {
      closeModal();
      break;
    }
    case 'log-shift-day': {
      if (!appState.modal || appState.modal.type !== 'log') return;
      // Save current day's edits before switching to adjacent day
      if (!captureForSave()) return;
      const cleaned = cleanLogEntry(appState.modal.draft);
      const offer = shouldOfferPregnancy(appState.modal.date, cleaned);
      if (cleaned) appState.data.logs[appState.modal.date] = cleaned;
      else delete appState.data.logs[appState.modal.date];
      await persist();

      if (offer) {
        renderActiveView();
        offerPregnancy();
        return;
      }
      const delta = Number(el.getAttribute('data-delta'));
      const nextDate = addDays(appState.modal.date, delta);
      appState.selectedDate = nextDate;
      renderActiveView();
      openLogSheet(nextDate);
      break;
    }
    case 'draft-toggle': {
      if (!appState.modal || appState.modal.type !== 'log') return;
      captureDraftTextFields();
      const field = el.getAttribute('data-field');
      const val = el.getAttribute('data-value');
      appState.modal.draft[field] = appState.modal.draft[field] === val ? null : val;
      renderModal();
      break;
    }
    case 'draft-multi': {
      if (!appState.modal || appState.modal.type !== 'log') return;
      captureDraftTextFields();
      const field = el.getAttribute('data-field');
      const val = el.getAttribute('data-value');
      const arr = appState.modal.draft[field] || [];
      appState.modal.draft[field] = arr.includes(val)
        ? arr.filter((x) => x !== val)
        : [...arr, val];
      renderModal();
      break;
    }
    case 'reveal-ttc-fields': {
      if (!appState.modal || appState.modal.type !== 'log') return;
      captureDraftTextFields();
      appState.modal.showTTC = true;
      renderModal();
      break;
    }
    case 'set-start-offset': {
      if (!appState.modal || appState.modal.type !== 'log') return;
      captureDraftTextFields();
      const customEl = document.getElementById('draft-period-start');
      if (customEl) appState.modal.customStartDate = customEl.value;
      const raw = el.getAttribute('data-offset');
      appState.modal.startOffsetDays = raw === 'custom' ? 'custom' : Number(raw);
      if (raw === 'custom' && !appState.modal.customStartDate) {
        appState.modal.customStartDate = addDays(appState.modal.date, -4);
      }
      renderModal();
      break;
    }
    case 'save-log': {
      if (!appState.modal || appState.modal.type !== 'log') return;
      if (!captureForSave()) return;
      const { date, draft, startOffsetDays } = appState.modal;
      const customEl = document.getElementById('draft-period-start');
      const customStart = customEl ? customEl.value : appState.modal.customStartDate;
      const cleaned = cleanLogEntry(draft);
      const offer = shouldOfferPregnancy(date, cleaned);
      if (cleaned) appState.data.logs[date] = cleaned;
      else delete appState.data.logs[date];

      let backfillStart = null;
      if (
        cleaned &&
        isPeriodFlow(cleaned.flow) &&
        !hasRecentPeriodBefore(date, 3) &&
        startOffsetDays !== 0
      ) {
        if (startOffsetDays === 'custom' && customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) && customStart < date) {
          backfillStart = customStart;
        } else if (typeof startOffsetDays === 'number' && startOffsetDays > 0) {
          backfillStart = addDays(date, -startOffsetDays);
        }
        if (backfillStart) {
          const daysBack = Math.min(14, diffDays(backfillStart, date));
          for (let i = 1; i <= daysBack; i++) {
            const d = addDays(date, -i);
            const prev = appState.data.logs[d] || {};
            if (!isPeriodFlow(prev.flow)) {
              appState.data.logs[d] = { ...prev, flow: 'medium' };
            }
          }
        }
      }

      await persist();
      if (!offer) closeModal();
      renderActiveView();
      if (offer) {
        offerPregnancy();
      } else if (backfillStart) {
        showToast(`Saved · Day 1 set to ${formatShortDate(backfillStart)}`);
      } else {
        showToast(cleaned ? `Saved · ${formatShortDate(date)}` : `Cleared · ${formatShortDate(date)}`);
      }
      break;
    }
    case 'toggle-exclude-cycle': {
      const start = el.getAttribute('data-start');
      const list = new Set(appState.data.settings.excludedCycleStarts || []);
      if (list.has(start)) list.delete(start);
      else list.add(start);
      appState.data.settings.excludedCycleStarts = [...list];
      await persist();
      renderHistoryView();
      showToast(list.has(start) ? 'Excluded from average' : 'Included in average');
      break;
    }
    case 'onboard-mode': {
      if (!appState.modal || appState.modal.type !== 'onboarding') return;
      const dateInput = document.getElementById('onboard-last-period');
      const bcInput = document.getElementById('onboard-post-bc');
      if (dateInput) appState.modal.draft.lastPeriodStart = dateInput.value;
      if (bcInput) appState.modal.draft.postBirthControl = bcInput.checked;
      appState.modal.draft.mode = el.getAttribute('data-mode');
      renderModal();
      break;
    }
    case 'finish-onboarding': {
      if (!appState.modal || appState.modal.type !== 'onboarding') return;
      const dateInput = document.getElementById('onboard-last-period');
      const bcInput = document.getElementById('onboard-post-bc');
      const lastPeriodStart = dateInput ? dateInput.value : '';
      const postBirthControl = bcInput ? bcInput.checked : false;

      appState.data.settings.mode = appState.modal.draft.mode;
      appState.data.settings.postBirthControl = postBirthControl;
      appState.data.settings.onboarded = true;

      if (lastPeriodStart && /^\d{4}-\d{2}-\d{2}$/.test(lastPeriodStart)) {
        const pLen = appState.data.settings.defaultPeriodLength || 5;
        const today = getTodayISO();
        for (let i = 0; i < pLen; i++) {
          const d = addDays(lastPeriodStart, i);
          if (d > today) break;
          if (!appState.data.logs[d]) {
            appState.data.logs[d] = { flow: i === 0 ? 'medium' : i === pLen - 1 ? 'light' : 'medium' };
          }
        }
      }

      await persist();
      closeModal();
      renderActiveView();
      showToast('All set — welcome to bb.flo');
      break;
    }
    case 'backup-json':
      await handleBackupJSON();
      break;
    case 'dismiss-backup-banner':
      appState.data.settings.backupBannerDismissedAt = new Date().toISOString();
      await persist();
      renderTodayView();
      break;
    case 'check-backup':
    case 'trigger-restore':
      restoreInput.dataset.checkOnly = String(action === 'check-backup');
      restoreInput.value = '';
      restoreInput.click();
      break;
    case 'confirm-restore': {
      if (!appState.modal || appState.modal.type !== 'restore' || appState.modal.checkOnly) return;
      const mode = el.getAttribute('data-mode');
      const { payload } = appState.modal;
      const {missing, different, settingsMatch} = compareBackup(payload, appState.data);
      const previous = { logs: appState.data.logs, settings: {...settings} };
      if (mode === 'replace') {
        if ((missing || different || (!settingsMatch && (Object.keys(logs).length || settings.pregnancy || settings.pregnancies.length || settings.birthControlStopped))) &&
            !window.confirm('Replace all logs and settings on this device? Anything missing from the backup will be lost.')) return;
        appState.data.logs = { ...payload.logs };
        appState.data.settings = {
          ...appState.data.settings,
          ...payload.settings,
          onboarded: true,
        };
      } else {
        if (different && !window.confirm(`Use the backup’s entries for ${different} conflicting ${different === 1 ? 'day' : 'days'}? This overwrites those entries here.`)) return;
        appState.data.logs = { ...appState.data.logs, ...payload.logs };
        const incoming = payload.settings.pregnancy;
        if (!settings.pregnancy) settings.pregnancy = incoming;
        else if (incoming?.started === settings.pregnancy.started && incoming.due === settings.pregnancy.due) {
          settings.pregnancy = {...settings.pregnancy, milestones:{...incoming.milestones, ...settings.pregnancy.milestones}};
        }
        settings.pregnancies = [...settings.pregnancies, ...payload.settings.pregnancies.filter(
          p => !settings.pregnancies.some(old => old.started === p.started && old.ended === p.ended)
        )];
        if (!settings.ttcStart) settings.ttcStart = payload.settings.ttcStart;
        appState.data.settings.onboarded = true;
      }
      try {
        await persist();
      } catch (error) {
        appState.data = previous;
        if (!(error instanceof StorageWriteError)) throw error;
        window.alert('Restore failed. Your original logs are still here. Check your device storage and try again.');
        return;
      }
      closeModal();
      renderActiveView();
      showToast(`Restored ${payload.logCount} days`);
      break;
    }
    case 'export-csv':
      await handleExportCSV();
      break;
    case 'clear-all-data': {
      if (!window.confirm(
        'Start over in bb.flo? This will erase your logs, notes and settings here. Your saved backup files will stay safe. Choose Cancel if you want to make a backup first.'
      )) return;
      if (!window.confirm(
        'Erase everything in this copy of bb.flo now? You can only recover entries you saved in a backup. Choose OK to erase or Cancel to keep your data.'
      )) return;
      el.disabled = true;
      try {
        await eraseAppData();
        window.location.reload();
      } catch {
        el.disabled = false;
        window.alert('bb.flo couldn’t finish erasing your data. Please reopen the app and try again. Your backup files are unchanged.');
      }
      break;
    }
    case 'copy-summary':
      await handleCopySummary();
      break;
  }
}

// ---------- Event Delegation ----------

document.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    appState.tab = tabBtn.getAttribute('data-tab');
    renderActiveView();
    viewRoot.scrollTop = 0;
    return;
  }

  const actionEl = e.target.closest('[data-action]');
  if (actionEl && actionEl.tagName !== 'INPUT') {
    handleAction(actionEl).catch(reportSaveError);
  }
});

async function handleSettingChange(e) {
  const target = e.target;
  if (target.getAttribute('data-action') === 'trend-range') {
    for (const graph of target.closest('.trends').querySelectorAll('[data-range]')) {
      graph.hidden = graph.dataset.range !== target.value;
    }
    return;
  }
  if (target.dataset.action === 'bc-date' || target.dataset.action === 'bc-method') {
    if (target.dataset.action === 'bc-date') {
      if (!target.validity.valid || (target.value && (!validDate(target.value) || target.value > getTodayISO()))) {
        showToast('Choose today or an earlier date');
        renderActiveView();
        return;
      }
      appState.data.settings.birthControlStopped = target.value || null;
    } else {
      appState.data.settings.birthControlMethod = target.value;
    }
    await persist();
    renderActiveView();
    return;
  }
  if (target.getAttribute('data-action') === 'trying-since') {
    if (!validDate(target.value) || target.value > getTodayISO()) {
      showToast('Choose today or an earlier date');
      renderActiveView();
      return;
    }
    appState.data.settings.ttcStart = target.value;
    await persist();
    return;
  }
  if (target.getAttribute('data-action') === 'toggle-setting') {
    const key = target.getAttribute('data-key');
    appState.data.settings[key] = target.checked;
    await persist();
    renderActiveView();
  }
}
document.addEventListener('change', e => handleSettingChange(e).catch(reportSaveError));

restoreInput.addEventListener('change', async () => {
  const file = restoreInput.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const res = validateBackupJSON(text);
    if (!res.ok) {
      window.alert(res.error);
      return;
    }
    appState.modal = { type: 'restore', payload: res.payload, checkOnly: restoreInput.dataset.checkOnly === 'true' };
    renderModal();
  } catch {
    showToast('Could not read backup file');
  }
});

// Touch swipe on calendar month grid
document.addEventListener(
  'touchstart',
  (e) => {
    if (e.target.closest('#cal-grid')) {
      appState.calSwipeStartX = e.touches[0].clientX;
    } else {
      appState.calSwipeStartX = null;
    }
  },
  { passive: true }
);

document.addEventListener(
  'touchend',
  (e) => {
    if (appState.calSwipeStartX === null) return;
    const endX = e.changedTouches[0].clientX;
    const dx = endX - appState.calSwipeStartX;
    appState.calSwipeStartX = null;
    if (Math.abs(dx) > 55) {
      if (dx < 0) {
        appState.calMonth += 1;
        if (appState.calMonth > 12) {
          appState.calMonth = 1;
          appState.calYear += 1;
        }
      } else {
        appState.calMonth -= 1;
        if (appState.calMonth < 1) {
          appState.calMonth = 12;
          appState.calYear -= 1;
        }
      }
      renderCalendarView();
    }
  },
  { passive: true }
);

// ---------- Service Worker & Boot ----------

async function init() {
  appState.data = await loadState();
  if (appState.data.settings.mode === 'ttc' && !appState.data.settings.ttcStart) {
    ensureTryingDate();
    await saveState(appState.data).catch(reportSaveError);
  }
  if (!appState.data.settings.backupClockStartAt) {
    appState.data.settings.backupClockStartAt = new Date().toISOString();
    saveState(appState.data).catch(reportSaveError);
  }
  recompute();
  renderActiveView();

  // Request durable storage on iOS Home Screen PWA
  appState.storagePersisted = await requestPersistentStorage().catch(() =>
    isStoragePersisted()
  );

  // First-time gentle onboarding
  if (!appState.data.settings.onboarded && Object.keys(appState.data.logs).length === 0) {
    setTimeout(() => openOnboardingModal(), 250);
  }
}

function watchForUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;
  const alreadyInstalled = Boolean(workers.controller);
  workers.addEventListener('controllerchange', () => {
    if (alreadyInstalled) showToast('Update ready. Reload when you’re done editing.');
  });
  workers.register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then((registration) => {
      const check = () => registration.update().catch(() => {});
      if (alreadyInstalled) check();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    })
    .catch(() => {}); // The app can still run without offline support.
}

// Start before asynchronous storage checks, even if the load event already fired.
watchForUpdates();
init();
