import test from 'node:test';
import assert from 'node:assert/strict';
import {addDays} from './js/utils.js';
import {analyzeCycles, buildDoctorSummary, getDayInfo} from './js/cycle.js';
import {createBackupPayload, validateBackupJSON, compareBackup, newestState, saveState, StorageWriteError} from './js/store.js';

const dates = ['2026-01-01','2026-01-26','2026-02-23','2026-03-27'];
const logs = Object.fromEntries(dates.map(d => [d,{flow:'medium'}]));
const settings = {birthControlStopped:dates[1], birthControlMethod:'Ring'};
const today = '2026-04-03';

test('stop date is inclusive, reversible, and never deletes earlier logs', () => {
  const a = analyzeCycles(logs,settings,today);
  assert.equal(a.includedCompletedCount,2);
  assert.equal(a.avgCycleLength,30);
  assert.deepEqual(a.periodStartRange,{earliest:'2026-04-24',latest:'2026-04-28'});
  assert.equal(a.cycleVariability,4);
  const later = analyzeCycles(logs,settings,'2026-04-27');
  assert.equal(getDayInfo('2026-04-27',later).cycleDay,32);
  assert.equal(a.includedPeriodsForAvg.length,3);
  assert.match(buildDoctorSummary(a),/Ring · 2026-01-26/);
  assert.equal(analyzeCycles(logs,{...settings,birthControlStopped:null},today).includedCompletedCount,3);
  assert.equal(analyzeCycles(logs,{postBirthControl:true},today).includedCompletedCount,3);
  assert.equal(analyzeCycles(logs,{...settings,birthControlStopped:today},today).nextPeriodStart,null);
  assert.deepEqual(Object.keys(logs),dates);
});

test('range is suppressed for a manual estimate, LH estimate or limited history', () => {
  for (const options of [{manualOverride:true},{excludedCycleStarts:[dates[1]]},{birthControlStopped:dates[3]}]) {
    assert.equal(analyzeCycles(logs,{...settings,...options},today).periodStartRange,null);
  }
  const lh = analyzeCycles({...logs,[today]:{lhTest:'peak'}},settings,today);
  assert.equal(lh.periodStartRange,null);
  assert.equal(lh.nextPeriodStart,'2026-04-18');
});

test('verification preserves settings and detects entry conflicts without applying changes', () => {
  const a = analyzeCycles(logs,settings,today);
  const raw = createBackupPayload(a);
  const result = validateBackupJSON(JSON.stringify(raw));
  assert.equal(result.payload.settings.birthControlMethod,'Ring');
  assert.equal(result.payload.settings.birthControlStopped,dates[1]);
  const comparison = compareBackup(result.payload,{logs:{[dates[0]]:{note:'Different'},[today]:{vitamin:true}},settings:a.settings});
  assert.equal(comparison.different,1);
  assert.equal(comparison.extra,3);
  assert.equal(comparison.missing,1);
  assert.equal(comparison.settingsMatch,true);
  assert.deepEqual(Object.keys(logs),dates);
});

test('invalid dates, broken entries and unsupported backups cannot silently replace logs', () => {
  const data = createBackupPayload({logs,settings});
  for (const patch of [{logs:{'2026-02-30':{flow:'light'}}},{logs:{[today]:{bp:'120/'}}},
    {settings:{birthControlStopped:'invalid'}},{schemaVersion:99},{app:'other'}]) {
    assert.equal(validateBackupJSON(JSON.stringify({...data,...patch})).ok,false);
  }
});

test('reload prefers the newest local revision and preserves legacy preference on ties', () => {
  const old = {logs:{},settings:{}};
  const fresh = {logs,settings,revision:7};
  assert.equal(newestState(old,fresh),fresh);
  assert.equal(newestState(fresh,{...old,revision:6}),fresh);
  assert.equal(newestState(old,{logs,settings}),old);
  assert.equal(newestState(old,{revision:9}),old);
});

test('a blocked database and mirror raise a save failure', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem(){throw new Error('quota');}}});
  try { await assert.rejects(saveState({logs,settings}),StorageWriteError); }
  finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  }
});

test('v1.5 backups retain all logs and birth control fields with either legacy switch position', () => {
  for (const postBirthControl of [true,false]) {
    const backup = createBackupPayload({logs,settings:{...settings,postBirthControl}});
    backup.appVersion = '1.5.0';
    const {payload} = validateBackupJSON(JSON.stringify(backup));
    assert.deepEqual(payload.logs,logs);
    assert.equal(payload.settings.birthControlMethod,'Ring');
    assert.equal(payload.settings.birthControlStopped,dates[1]);
    assert.equal(analyzeCycles(payload.logs,payload.settings,today).includedCompletedCount,2);
  }
});

test('an irregular cycle ages out after six newer included cycles, independent of calendar months', () => {
  const start = '2026-01-01';
  let date = start;
  const history = {[date]:{flow:'medium'}};
  const prefs = {birthControlStopped:start};
  for (const days of [50,28,28,28,28,28]) {
    date = addDays(date,days);
    history[date] = {flow:'medium'};
  }
  const early = analyzeCycles(history,prefs,date);
  assert.equal(early.showAdjustmentNote,false);
  assert.equal(early.cycleMax,50);
  assert.equal(early.avgCycleLength,32);
  assert.equal(early.recentCyclesForAvg[0].start,start);
  const excluded = analyzeCycles(history,{...prefs,excludedCycleStarts:[start]},date);
  assert.equal(excluded.showAdjustmentNote,true);
  assert.equal(excluded.avgCycleLength,28);
  date = addDays(date,28);
  history[date] = {flow:'medium'};
  const later = analyzeCycles(history,prefs,date);
  assert.equal(later.cycleMax,28);
  assert.equal(later.avgCycleLength,28);
  assert.equal(later.recentCyclesForAvg[0].start,addDays(start,50));
  assert.equal(later.cycles[0].cycleLength,50);
  assert.equal(later.settings.birthControlStopped,start);
});
