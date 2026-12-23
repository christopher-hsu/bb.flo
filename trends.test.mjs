import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzeCycles, buildCSV} from './js/cycle.js';
import {cleanLogEntry, validateBackupJSON, createBackupPayload} from './js/store.js';
import {temperature, validPressure} from './js/utils.js';
import {parseWeight, cycleStats, groupWeeks, pregnancyTrends} from './js/trends.js';
import {ttcHistory} from './js/pregnancy.js';

test('TTC counts only elapsed days since trying began, using Calendar estimates', () => {
  const logs = {
    '2026-01-01': {flow:'light'},
    '2026-01-10': {intimacy:'unprotected'},
    '2026-01-11': {intimacy:'protected'},
    '2026-01-12': {intimacy:'unprotected',vitamin:true},
    '2026-01-14': {intimacy:'unprotected'},
  };
  const a = analyzeCycles(logs,{ttcStart:'2026-01-11'},'2026-01-13');
  assert.deepEqual(cycleStats(a.currentCycle,a,Object.keys(logs)),{
    ovulation:'2026-01-15',coverage:1,elapsed:3,total:3,vitamins:1,tests:[]
  });
});

test('weekly grouping uses pregnancy dates and deduplicates symptoms per day', () => {
  const logs = {
    '2026-01-07': {vitamin:true,symptoms:['nausea','nausea'],weight:'62.3 kg'},
    '2026-01-08': {doctor:'<sample>',weight:'120 lbs'},
    '2026-01-09': {weight:'62 kg'},
  };
  const dates = Object.keys(logs);
  const [later,earlier] = groupWeeks('2026-01-01',dates,logs);
  assert.equal(later.week,1);
  assert.equal(later.visits,1);
  assert.equal(earlier.vitamins,1);
  assert.equal(earlier.symptoms.get('nausea'),1);
  assert.deepEqual(parseWeight('62,3 KG'),{unit:'kg',value:62.3});
  assert.equal(parseWeight('125'),null);
  const html = pregnancyTrends('2026-01-01',logs,dates,[],'2026-01-09');
  assert.match(html,/&lt;sample&gt;/);
  assert.doesNotMatch(html,/-58 kg/);
});

test('pressure and temperature survive backup, CSV and unit changes', () => {
  const entry = {bp:'118/72',bbt:98.6,bbtUnit:'F'};
  assert(!validPressure('118/'));
  assert.equal(cleanLogEntry({bp:'118/'}),null);
  const backup = createBackupPayload({logs:{'2026-01-01':entry},settings:{tempUnit:'C'}});
  const {logs,settings} = validateBackupJSON(JSON.stringify(backup)).payload;
  assert.deepEqual(logs['2026-01-01'],entry);
  assert.equal(temperature(entry,'C'),37);
  assert.match(buildCSV(logs,settings),/,37,.*118\/72/);
});

test('fictional backups exercise both History views', () => {
  for(const mode of ['TTC','pregnancy']) {
    const json = readFileSync('test-data/bbflo-demo-'+mode+'.json','utf8');
    const {logs,settings} = validateBackupJSON(json).payload;
    assert.deepEqual(logs,JSON.parse(json).logs);
    const today='2026-12-23';
    if(mode==='TTC'){
      const html=ttcHistory(analyzeCycles(logs,settings,today));
      assert.match(html,/trend-range/);
      assert.match(html,/~12 DPO/);
    } else {
      const html=pregnancyTrends(settings.pregnancy.lmp,logs,Object.keys(logs),[],today);
      assert.match(html,/112\/70 mmHg/);
      assert.match(html,/\+0.3 lb/);
    }
  }
});
