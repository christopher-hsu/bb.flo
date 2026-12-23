import test from 'node:test';
import assert from 'node:assert/strict';
import { age, validDate, ttcCard } from './js/pregnancy.js';
import { analyzeCycles, buildCSV } from './js/cycle.js';
import { createBackupPayload, validateBackupJSON } from './js/store.js';
import { addDays, getTodayISO } from './js/utils.js';

const lmp = '2026-01-29';
const pregnancy = { lmp, due: addDays(lmp, 280), started: '2026-03-01' };
const logs = { '2026-01-01': { flow: 'medium' }, [lmp]: { flow: 'light' } };

test('date validation, trimester boundaries and due date override', () => {
  assert(!validDate('2026-02-29'));
  assert(validDate('2028-02-29'));
  for (const [days, trimester] of [[97,'First'],[98,'Second'],[195,'Second'],[196,'Third']]) {
    assert.equal(age(pregnancy, addDays(lmp, days)).trimester, trimester);
  }
  assert.equal(age(pregnancy, pregnancy.due).label, '40w 0d');
  assert.equal(age({...pregnancy, due: addDays(pregnancy.due, 1)}, pregnancy.due).label, '39w 6d');
  assert.equal(age(pregnancy, addDays(pregnancy.due, 1)).left, -1);
});

test('pregnancy pauses estimates until a new period and excludes the gap', () => {
  const during = analyzeCycles(logs, { pregnancy }, pregnancy.started);
  assert.deepEqual(during.predictedPeriods, []);
  assert.deepEqual(during.fertileWindows, []);
  const settings = { pregnancies: [{ ...pregnancy, ended: '2026-11-01' }] };
  assert.equal(analyzeCycles(logs, settings, '2026-11-02').nextPeriodStart, null);
  const after = analyzeCycles({...logs, '2026-12-01': {flow:'medium'}}, settings, '2026-12-01');
  assert.equal(after.avgCycleLength, 28);
  assert.equal(after.includedCompletedCount, 1);
  assert.equal(after.nextPeriodStart, '2026-12-29');
});

test('new and old backups, pregnancy without logs, and CSV', () => {
  const entry = {doctor:'Visit note', weight:'70 kg', vitamin:true, symptoms:['aversions']};
  const restore = state => validateBackupJSON(JSON.stringify(createBackupPayload(state))).payload;
  const state = restore({logs:{[lmp]:entry}, settings:{pregnancy, ttcStart:lmp}});
  assert.deepEqual(state.logs[lmp],entry);
  assert.equal(state.settings.ttcStart,lmp);
  assert.match(buildCSV(state.logs,state.settings), /yes,70 kg,Visit note/);
  assert.deepEqual(restore({logs:{},settings:{pregnancy}}).settings.pregnancy,pregnancy);
  assert.equal(restore({logs,settings:{mode:'track'}}).settings.pregnancy,null);
});

test('test countdown follows the expected period and handles missing dates', () => {
  const today = getTodayISO();
  const a = analyzeCycles({[addDays(today,-25)]:{flow:'light'}},{mode:'ttc'},today);
  assert.match(ttcCard(a,today,{}), /Test in about 3 days/);
  assert.doesNotMatch(ttcCard(analyzeCycles({}, {}, today), today, {}), /Test in about/);
});
