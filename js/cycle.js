/**
 * Cycle detection, averaging, ovulation/fertile window estimation, and daily status.
 * Pure functions with zero DOM dependencies so logic can be unit-tested in JavaScriptCore.
 */

import { addDays, diffDays, clamp, formatShortDate } from './utils.js';

export const PERIOD_FLOWS = new Set(['light', 'medium', 'heavy']);

export const DEFAULT_SETTINGS = {
  mode: 'track', // 'track' | 'ttc'
  defaultCycleLength: 28,
  defaultPeriodLength: 5,
  lutealLength: 14,
  manualOverride: false, // true = use defaultCycleLength & defaultPeriodLength instead of rolling average
  postBirthControl: false,
  tempUnit: 'F', // 'F' | 'C'
  onboarded: false,
  lastBackupAt: null,
  backupBannerDismissedAt: null,
  backupClockStartAt: null,
  backupReminderDays: 30, // 0 = off, 14 = every 2 weeks, 30 = monthly
  dismissedPeriodContinueFor: null,
  excludedCycleStarts: [],
};

export function isPeriodFlow(flow) {
  return PERIOD_FLOWS.has(flow);
}

/**
 * Group logged period days (light, medium, heavy — NOT spotting) into period episodes.
 * A gap of up to 1 unlogged day stays inside the same period episode.
 */
export function detectPeriods(logs) {
  const periodDays = Object.keys(logs || {})
    .filter((date) => isPeriodFlow(logs[date]?.flow))
    .sort();

  if (periodDays.length === 0) return [];

  const periods = [];
  let current = {
    start: periodDays[0],
    end: periodDays[0],
    days: [periodDays[0]],
  };

  for (let i = 1; i < periodDays.length; i++) {
    const day = periodDays[i];
    const gap = diffDays(current.end, day);
    if (gap <= 2) {
      // Consecutive or 1-day gap belongs to same bleed episode
      current.end = day;
      current.days.push(day);
    } else {
      current.length = diffDays(current.start, current.end) + 1;
      periods.push(current);
      current = {
        start: day,
        end: day,
        days: [day],
      };
    }
  }
  current.length = diffDays(current.start, current.end) + 1;
  periods.push(current);

  return periods;
}

/**
 * Build cycle objects from detected period episodes.
 * Each completed cycle spans start -> nextPeriod.start - 1.
 */
export function buildCycles(periods, logs, excludedStarts = []) {
  const excludedSet = new Set(excludedStarts || []);
  const cycles = [];

  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    const next = periods[i + 1] || null;
    const cycleLength = next ? diffDays(p.start, next.start) : null;
    const cycleEnd = next ? addDays(next.start, -1) : null;

    // Look for LH peak/positive logged in this cycle
    let lhPeakDate = null;
    let positivePregnancyDate = null;
    const dates = Object.keys(logs || {}).sort();
    for (const d of dates) {
      if (d < p.start) continue;
      if (cycleEnd && d > cycleEnd) break;
      const entry = logs[d];
      if (!entry) continue;
      if (entry.lhTest === 'peak') lhPeakDate = d;
      else if (entry.lhTest === 'positive' && !lhPeakDate) lhPeakDate = d;
      if (entry.pregnancyTest === 'positive' || entry.pregnancyTest === 'faint') {
        positivePregnancyDate = d;
      }
    }

    const isPossibleOutlier =
      cycleLength !== null && (cycleLength < 21 || cycleLength > 45);

    cycles.push({
      start: p.start,
      end: cycleEnd,
      periodEnd: p.end,
      periodDays: p.days,
      periodLength: p.length,
      cycleLength,
      isCurrent: !next,
      excluded: excludedSet.has(p.start),
      isPossibleOutlier,
      lhPeakDate,
      positivePregnancyDate,
    });
  }

  return cycles;
}

function roundAvg(nums) {
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

/**
 * Compute full cycle analysis & predictions up to 6 cycles into the future.
 */
export function analyzeCycles(logs, settingsInput = {}, todayISO) {
  const settings = { ...DEFAULT_SETTINGS, ...settingsInput };
  const periods = detectPeriods(logs);
  const cycles = buildCycles(periods, logs, settings.excludedCycleStarts);

  const completedCycles = cycles.filter((c) => !c.isCurrent && c.cycleLength > 0);
  const includedCompleted = completedCycles.filter((c) => !c.excluded);
  // Prefer up to the last 6 included completed cycles
  const recentForCycleAvg = includedCompleted.slice(-6);

  const manualOverride = Boolean(settings.manualOverride);

  const avgCycleLength =
    !manualOverride && recentForCycleAvg.length > 0
      ? clamp(roundAvg(recentForCycleAvg.map((c) => c.cycleLength)), 18, 60)
      : clamp(Number(settings.defaultCycleLength) || 28, 18, 60);

  const cycleLengthsForRange = recentForCycleAvg.map((c) => c.cycleLength);
  const cycleMin =
    cycleLengthsForRange.length > 0 ? Math.min(...cycleLengthsForRange) : null;
  const cycleMax =
    cycleLengthsForRange.length > 0 ? Math.max(...cycleLengthsForRange) : null;
  const cycleVariability =
    cycleMin !== null && cycleMax !== null ? cycleMax - cycleMin : 0;

  // Period length average (from last 6 FINISHED, non-excluded periods).
  // An in-progress period shouldn't distort averages down to "1 day" on Day 1 —
  // include the current cycle's period only once 2+ days have passed since its last
  // bleed day OR the user tapped "Period ended" for it.
  const includedPeriods = cycles
    .filter(
      (c) =>
        !c.excluded &&
        (!c.isCurrent ||
          diffDays(c.periodEnd, todayISO) >= 2 ||
          settings.dismissedPeriodContinueFor === c.start)
    )
    .slice(-6);
  const avgPeriodLength =
    !manualOverride && includedPeriods.length > 0
      ? clamp(roundAvg(includedPeriods.map((c) => c.periodLength)), 1, 10)
      : clamp(Number(settings.defaultPeriodLength) || 5, 1, 10);

  const lutealLength = clamp(Number(settings.lutealLength) || 14, 10, 17);
  const currentCycle = cycles.length > 0 ? cycles[cycles.length - 1] : null;

  // Build map of quick lookups for past period days & predicted future cycles
  const actualPeriodDays = new Set();
  for (const p of periods) {
    for (const d of p.days) actualPeriodDays.add(d);
  }

  const predictedPeriods = [];
  const fertileWindows = [];
  const ovulationDays = [];

  if (currentCycle) {
    // Current cycle fertile window & ovulation estimate
    // Anchor to LH peak (+1 day) if logged in current cycle; otherwise nextPeriodStart - lutealLength
    const rawNextStart = addDays(currentCycle.start, avgCycleLength);
    const currentOvulation = currentCycle.lhPeakDate
      ? addDays(currentCycle.lhPeakDate, 1)
      : addDays(rawNextStart, -lutealLength);
    const currentFertileStart = addDays(currentOvulation, -5);
    const currentFertileEnd = addDays(currentOvulation, 1);

    // If LH peak was logged, adjust predicted next period start accordingly too
    const nextStart = currentCycle.lhPeakDate
      ? addDays(currentOvulation, lutealLength)
      : rawNextStart;

    fertileWindows.push({
      start: currentFertileStart,
      end: currentFertileEnd,
      ovulation: currentOvulation,
      lhConfirmed: Boolean(currentCycle.lhPeakDate),
      isCurrent: true,
    });
    ovulationDays.push(currentOvulation);

    // Project 6 upcoming cycles
    let cursorStart = nextStart;
    for (let i = 0; i < 6; i++) {
      const pEnd = addDays(cursorStart, avgPeriodLength - 1);
      predictedPeriods.push({ start: cursorStart, end: pEnd, index: i });

      const followingStart = addDays(cursorStart, avgCycleLength);
      const ov = addDays(followingStart, -lutealLength);
      fertileWindows.push({
        start: addDays(ov, -5),
        end: addDays(ov, 1),
        ovulation: ov,
        lhConfirmed: false,
        isCurrent: false,
      });
      ovulationDays.push(ov);
      cursorStart = followingStart;
    }

    // Past cycles estimated fertile/ovulation windows for calendar history
    for (let i = 0; i < completedCycles.length; i++) {
      const c = completedCycles[i];
      const ov = c.lhPeakDate
        ? addDays(c.lhPeakDate, 1)
        : addDays(addDays(c.start, c.cycleLength), -lutealLength);
      fertileWindows.push({
        start: addDays(ov, -5),
        end: addDays(ov, 1),
        ovulation: ov,
        lhConfirmed: Boolean(c.lhPeakDate),
        isPast: true,
      });
      ovulationDays.push(ov);
    }
  }

  // Convenience metrics relative to todayISO
  const currentCycleDay = currentCycle
    ? diffDays(currentCycle.start, todayISO) + 1
    : null;
  const nextPeriodStart =
    predictedPeriods.length > 0 ? predictedPeriods[0].start : null;
  const daysUntilNextPeriod =
    nextPeriodStart !== null ? diffDays(todayISO, nextPeriodStart) : null;
  const currentFertile =
    fertileWindows.find((fw) => fw.isCurrent) || null;
  const daysUntilOvulation = currentFertile
    ? diffDays(todayISO, currentFertile.ovulation)
    : null;

  const currentPhaseInfo = getDayInfo(todayISO, {
    logs,
    currentCycle,
    actualPeriodDays,
    predictedPeriods,
    fertileWindows,
    ovulationDays,
    avgCycleLength,
    avgPeriodLength,
    lutealLength,
    nextPeriodStart,
    todayISO,
  });

  return {
    logs,
    settings,
    periods,
    cycles,
    completedCycles,
    recentCyclesForAvg: recentForCycleAvg,
    includedPeriodsForAvg: includedPeriods,
    excludedCount: completedCycles.filter((c) => c.excluded).length,
    includedCompletedCount: recentForCycleAvg.length,
    manualOverride,
    usingDefaults: !manualOverride && recentForCycleAvg.length === 0,
    avgCycleLength,
    avgPeriodLength,
    lutealLength,
    cycleMin,
    cycleMax,
    cycleVariability,
    currentCycle,
    currentCycleDay,
    nextPeriodStart,
    daysUntilNextPeriod,
    currentFertile,
    daysUntilOvulation,
    actualPeriodDays,
    predictedPeriods,
    fertileWindows,
    ovulationDays,
    currentPhaseInfo,
  };
}

/**
 * Determine the status/phase of any given date for calendar rendering and the Today hero card.
 */
export function getDayInfo(dateISO, analysis) {
  const {
    logs,
    currentCycle,
    actualPeriodDays,
    predictedPeriods,
    fertileWindows,
    avgCycleLength,
    lutealLength,
    todayISO,
  } = analysis;

  const entry = logs?.[dateISO] || null;
  const isActualPeriod = actualPeriodDays.has(dateISO);
  const isSpotting = entry?.flow === 'spotting';

  const isPredictedPeriod =
    !isActualPeriod &&
    predictedPeriods.some((p) => dateISO >= p.start && dateISO <= p.end);

  const matchingFertile = fertileWindows.find(
    (fw) => dateISO >= fw.start && dateISO <= fw.end
  );
  const isOvulation = Boolean(matchingFertile && matchingFertile.ovulation === dateISO);
  const isPeakFertile = Boolean(
    matchingFertile &&
      (dateISO === matchingFertile.ovulation ||
        dateISO === addDays(matchingFertile.ovulation, -1))
  );
  const isFertile = Boolean(matchingFertile) && !isActualPeriod;

  // Determine cycle day relative to the period cycle containing dateISO
  let cycleDay = null;
  let cycleStart = null;
  if (currentCycle && dateISO >= currentCycle.start) {
    const rawDiff = diffDays(currentCycle.start, dateISO);
    if (dateISO >= (predictedPeriods[0]?.start || '9999-12-31')) {
      cycleDay = (rawDiff % avgCycleLength) + 1;
    } else {
      cycleDay = rawDiff + 1;
    }
    cycleStart = currentCycle.start;
  } else if (analysis.cycles) {
    for (let i = analysis.cycles.length - 1; i >= 0; i--) {
      const c = analysis.cycles[i];
      if (dateISO >= c.start) {
        cycleDay = diffDays(c.start, dateISO) + 1;
        cycleStart = c.start;
        break;
      }
    }
  }

  // Determine phase
  let phase = 'unknown'; // 'period' | 'follicular' | 'fertile' | 'ovulation' | 'luteal' | 'late' | 'unknown'
  let phaseLabel = 'No cycle yet';
  let fertilityLevel = 'low'; // 'low' | 'medium' | 'high' | 'peak'
  let dpo = null;

  const isLate =
    currentCycle &&
    !isActualPeriod &&
    predictedPeriods[0] &&
    dateISO >= predictedPeriods[0].start &&
    dateISO <= todayISO;

  if (isActualPeriod) {
    phase = 'period';
    phaseLabel = 'Period';
  } else if (isOvulation) {
    phase = 'ovulation';
    phaseLabel = 'Ovulation est.';
    fertilityLevel = 'peak';
  } else if (isFertile) {
    phase = 'fertile';
    phaseLabel = isPeakFertile ? 'Peak fertility' : 'Fertile window';
    fertilityLevel = isPeakFertile ? 'peak' : 'high';
  } else if (isLate) {
    phase = 'late';
    phaseLabel = 'Period expected';
  } else if (isPredictedPeriod) {
    phase = 'period';
    phaseLabel = 'Predicted period';
  } else if (cycleDay !== null) {
    const currentFW = fertileWindows.find((fw) => fw.isCurrent);
    if (currentFW && cycleStart === currentCycle?.start) {
      if (dateISO > currentFW.end) {
        phase = 'luteal';
        phaseLabel = 'Luteal phase';
        dpo = diffDays(currentFW.ovulation, dateISO);
      } else {
        phase = 'follicular';
        phaseLabel = 'Follicular phase';
      }
    } else if (cycleDay > avgCycleLength - lutealLength + 1) {
      phase = 'luteal';
      phaseLabel = 'Luteal phase';
    } else {
      phase = 'follicular';
      phaseLabel = 'Follicular phase';
    }
  }

  // Check if entry has any meaningful log
  const hasLog = Boolean(
    entry &&
      (entry.flow ||
        entry.mucus ||
        entry.intimacy ||
        entry.lhTest ||
        entry.pregnancyTest ||
        entry.bbt !== undefined && entry.bbt !== null && entry.bbt !== '' ||
        (entry.symptoms && entry.symptoms.length > 0) ||
        (entry.moods && entry.moods.length > 0) ||
        (entry.note && entry.note.trim().length > 0))
  );

  // Check if cervical mucus is fertile quality (egg_white or watery)
  const hasFertileMucus =
    entry?.mucus === 'egg_white' || entry?.mucus === 'watery';
  if (hasFertileMucus && fertilityLevel === 'low' && !isActualPeriod) {
    fertilityLevel = 'medium';
  }

  return {
    date: dateISO,
    entry,
    hasLog,
    isActualPeriod,
    isPredictedPeriod,
    isSpotting,
    isFertile,
    isPeakFertile,
    isOvulation,
    lhConfirmed: Boolean(matchingFertile?.lhConfirmed),
    phase,
    phaseLabel,
    fertilityLevel,
    cycleDay,
    dpo,
  };
}

/**
 * Generate a plain-text, OB-GYN-friendly cycle summary for the last 6 cycles.
 */
export function buildDoctorSummary(analysis) {
  const {
    cycles,
    avgCycleLength,
    avgPeriodLength,
    cycleMin,
    cycleMax,
    usingDefaults,
    settings,
  } = analysis;

  const lines = [];
  lines.push('bb.flo — Cycle Summary');
  lines.push('======================');
  if (settings.postBirthControl) {
    lines.push('Context: Recently stopped birth control');
  }
  lines.push(`Mode: ${settings.mode === 'ttc' ? 'Trying to conceive' : 'Tracking cycle'}`);
  if (usingDefaults) {
    lines.push(`Average cycle length: Not enough history yet (default ${avgCycleLength} days)`);
  } else {
    const range = cycleMin !== null && cycleMax !== null ? ` (range: ${cycleMin}–${cycleMax} days)` : '';
    lines.push(`Average cycle length: ${avgCycleLength} days${range}`);
  }
  lines.push(`Average period length: ${avgPeriodLength} days`);
  lines.push('');

  const recent = [...cycles].reverse().slice(0, 6);
  if (recent.length === 0) {
    lines.push('No period cycles logged yet.');
  } else {
    lines.push('Recent Cycles:');
    for (const c of recent) {
      const lenStr = c.cycleLength ? `${c.cycleLength}d cycle` : 'In progress';
      const excl = c.excluded ? ' [excluded]' : '';
      const lh = c.lhPeakDate ? ` • LH peak ${formatShortDate(c.lhPeakDate)}` : '';
      lines.push(
        `• ${formatShortDate(c.start)} — ${lenStr}, ${c.periodLength}d period${lh}${excl}`
      );
    }
  }

  lines.push('');
  lines.push('Note: Cycle predictions are estimates based on logged dates.');
  return lines.join('\n');
}

/**
 * Build CSV content from all daily logs.
 */
export function buildCSV(logs, settings) {
  const headers = [
    'date',
    'flow',
    'cervical_mucus',
    'intimacy',
    'symptoms',
    'moods',
    'lh_test',
    'pregnancy_test',
    `bbt_${settings?.tempUnit || 'F'}`,
    'note',
  ];

  const csvCell = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [headers.join(',')];
  const dates = Object.keys(logs || {}).sort();

  for (const date of dates) {
    const e = logs[date];
    if (!e) continue;
    rows.push(
      [
        date,
        e.flow || '',
        e.mucus || '',
        e.intimacy || '',
        (e.symptoms || []).join('; '),
        (e.moods || []).join('; '),
        e.lhTest || '',
        e.pregnancyTest || '',
        e.bbt ?? '',
        e.note || '',
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return rows.join('\n');
}

/**
 * Summarize recurring symptoms, moods, and fertile-mucus timing across logged history.
 */
export function buildSymptomPatterns(analysis) {
  const logs = analysis.logs || {};
  const cycles = analysis.cycles || [];
  const actualPeriodDays = analysis.actualPeriodDays || new Set();

  const periodSymptomCounts = new Map();
  const periodMoodCounts = new Map();
  const allSymptomCounts = new Map();
  const fertileMucusCycleDays = [];
  let totalPeriodDaysLogged = 0;
  let totalSpottingDays = 0;

  const dates = Object.keys(logs).sort();
  for (const d of dates) {
    const e = logs[d];
    if (!e) continue;
    if (e.flow === 'spotting') totalSpottingDays += 1;

    const onPeriod = actualPeriodDays.has(d);
    if (onPeriod) totalPeriodDaysLogged += 1;

    for (const s of e.symptoms || []) {
      allSymptomCounts.set(s, (allSymptomCounts.get(s) || 0) + 1);
      if (onPeriod) {
        periodSymptomCounts.set(s, (periodSymptomCounts.get(s) || 0) + 1);
      }
    }
    if (onPeriod) {
      for (const m of e.moods || []) {
        periodMoodCounts.set(m, (periodMoodCounts.get(m) || 0) + 1);
      }
    }

    if (e.mucus === 'egg_white' || e.mucus === 'watery') {
      // Find which cycle this date falls into
      for (let i = cycles.length - 1; i >= 0; i--) {
        const c = cycles[i];
        if (d >= c.start && (!c.end || d <= c.end)) {
          const cd = diffDays(c.start, d) + 1;
          if (cd >= 1 && cd <= 60) {
            fertileMucusCycleDays.push({ date: d, cycleDay: cd, type: e.mucus });
          }
          break;
        }
      }
    }
  }

  // Count how many distinct periods had each symptom
  const periodsWithSymptoms = new Map();
  for (const c of cycles) {
    const seen = new Set();
    for (const d of c.periodDays || []) {
      for (const s of logs[d]?.symptoms || []) seen.add(s);
    }
    for (const s of seen) {
      periodsWithSymptoms.set(s, (periodsWithSymptoms.get(s) || 0) + 1);
    }
  }

  const topPeriodSymptoms = [...periodSymptomCounts.entries()]
    .map(([id, dayCount]) => ({
      id,
      dayCount,
      periodCount: periodsWithSymptoms.get(id) || 0,
    }))
    .sort((a, b) => b.periodCount - a.periodCount || b.dayCount - a.dayCount)
    .slice(0, 4);

  const topOverallSymptoms = [...allSymptomCounts.entries()]
    .map(([id, dayCount]) => ({ id, dayCount }))
    .sort((a, b) => b.dayCount - a.dayCount)
    .slice(0, 4);

  const topPeriodMoods = [...periodMoodCounts.entries()]
    .map(([id, dayCount]) => ({ id, dayCount }))
    .sort((a, b) => b.dayCount - a.dayCount)
    .slice(0, 3);

  let fertileMucusSummary = null;
  if (fertileMucusCycleDays.length > 0) {
    const days = fertileMucusCycleDays.map((x) => x.cycleDay);
    fertileMucusSummary = {
      count: fertileMucusCycleDays.length,
      minDay: Math.min(...days),
      maxDay: Math.max(...days),
      avgDay: Math.round(days.reduce((a, b) => a + b, 0) / days.length),
    };
  }

  return {
    totalLoggedDays: dates.length,
    totalPeriodDaysLogged,
    totalSpottingDays,
    periodCount: cycles.length,
    topPeriodSymptoms,
    topOverallSymptoms,
    topPeriodMoods,
    fertileMucusSummary,
  };
}

/**
 * Concise, calm, informative insight copy for the Today screen.
 */
export function getPhaseInsight(dayInfo, analysis) {
  const { settings } = analysis;
  const isTTC = settings.mode === 'ttc';

  if (!analysis.currentCycle) {
    return {
      title: 'Start your baseline',
      text: 'Log the first day of your last period to see your cycle day, gentle predictions, and fertile window estimates.',
    };
  }

  if (dayInfo.phase === 'period') {
    if (dayInfo.isPredictedPeriod) {
      return {
        title: 'Period estimated soon',
        text: settings.postBirthControl
          ? 'Cycles can shift by a few days while adjusting after birth control. Tap to log whenever bleeding begins.'
          : 'Based on your average cycle, your period may start around now.',
      };
    }
    return {
      title: 'Rest & reset',
      text: 'Day 1 of real flow (not spotting) begins a new cycle. Log any cramps, fatigue, or mood shifts to spot patterns over time.',
    };
  }

  if (dayInfo.phase === 'ovulation') {
    return {
      title: isTTC ? 'Peak fertile day' : 'Estimated ovulation',
      text: dayInfo.lhConfirmed
        ? 'Anchored to your logged LH test. Ovulation typically occurs 12–36 hours after a peak surge.'
        : isTTC
          ? 'This is typically the highest-chance window. Cervical mucus often looks clear and stretchy (egg-white).'
          : 'Around mid-cycle, energy and mood often lift. Note: calendar estimates are not guaranteed contraception.',
    };
  }

  if (dayInfo.phase === 'fertile') {
    return {
      title: isTTC ? 'Fertile window open' : 'Estimated fertile window',
      text: isTTC
        ? 'Watch for watery or egg-white cervical mucus and consider logging LH tests for tighter timing.'
        : 'Pregnancy is more likely during these days. Remember that calendar predictions are estimates only.',
    };
  }

  if (dayInfo.phase === 'luteal') {
    return {
      title: isTTC && dayInfo.dpo > 0 ? `Luteal phase · ${dayInfo.dpo} DPO` : 'Luteal phase',
      text: isTTC
        ? 'Progesterone rises after ovulation. Most home pregnancy tests become reliable around 12–14 DPO or a missed period.'
        : 'Bloating, breast tenderness, cravings, or lower energy are common in the days leading up to a period.',
    };
  }

  if (dayInfo.phase === 'late') {
    return {
      title: 'Cycle running slightly longer',
      text: settings.postBirthControl
        ? 'Longer or shifting cycles are very common after coming off birth control. Stress, travel, and sleep can also shift ovulation.'
        : 'A late period can happen from a delayed ovulation due to stress, illness, or travel — or pregnancy if applicable.',
    };
  }

  return {
    title: 'Follicular phase',
    text: settings.postBirthControl
      ? 'Estrogen gradually climbs toward ovulation. Logging cervical mucus or spotting helps build a clear personal baseline.'
      : 'As your body prepares to ovulate, energy often builds back up. Tracking discharge helps spot your fertile window early.',
  };
}
