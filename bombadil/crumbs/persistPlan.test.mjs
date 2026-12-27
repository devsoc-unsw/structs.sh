// persistPlan.ts (3c.2): pure scenario plan covering mid-game reload, mid-run
// reload (held try), streak progression, StorageEvent sync, BroadcastChannel
// live run sync, corrupt & full localStorage, and 404/503 API recovery.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { PERSIST_SCENARIOS, scenarioAt, scenarioSteps } = await import('./persistPlan.ts');

describe('persistPlan', () => {
  it('cycles all five persistence & failure recovery scenarios in order', () => {
    assert.deepEqual(PERSIST_SCENARIOS, [
      'mid-reload',
      'storage-sync',
      'channel-sync',
      'storage-failures',
      'api-recovery',
    ]);
    assert.equal(scenarioAt(0), 'mid-reload');
    assert.equal(scenarioAt(4), 'api-recovery');
    assert.equal(scenarioAt(5), 'mid-reload');
  });

  it('mid-reload exercises yesterday seed, mid-game reload, swap, mid-run reload, and 3rd try completion', () => {
    const steps = scenarioSteps('mid-reload', 0);
    assert.equal(steps[0]?.type, 'seedYesterday');
    assert.ok(steps.some((s) => s.type === 'reloadMidGame'), 'must reload mid-game after try 1');
    assert.ok(steps.some((s) => s.type === 'swap' && s.from === 2 && s.to === 7), 'must swap to goal arrangement');
    assert.ok(steps.some((s) => s.type === 'reloadMidRun'), 'must reload mid-run on try 2 once held try is saved');
    assert.equal(steps.filter((s) => s.type === 'run').length, 3, 'runs all 3 tries');
  });

  it('storage-sync and channel-sync cover both cross-tab mechanisms and local edit preservation', () => {
    const st = scenarioSteps('storage-sync', 1);
    const swapAt = st.findIndex((s) => s.type === 'swap');
    const sync1At = st.findIndex((s) => s.type === 'syncStorage' && s.tries.length === 1);
    assert.ok(swapAt >= 0 && sync1At > swapAt, 'must swap locally before mid-game StorageEvent sync');
    assert.ok(st.some((s) => s.type === 'syncStorage' && s.tries.length === 3));

    const ch = scenarioSteps('channel-sync', 2);
    assert.ok(ch.some((s) => s.type === 'broadcastRun'));
    assert.ok(ch.some((s) => s.type === 'holdRunning'));
    assert.ok(ch.some((s) => s.type === 'broadcastResult'));
  });

  it('storage-failures covers corrupt localStorage + QuotaExceededError alert + clean reload', () => {
    const sf = scenarioSteps('storage-failures', 3);
    assert.equal(sf[0]?.type, 'seedCorrupt');
    assert.ok(sf.some((s) => s.type === 'failWrites'));
    assert.ok(sf.some((s) => s.type === 'run'));
    assert.ok(sf.some((s) => s.type === 'reloadClean'));
  });

  it('api-recovery covers 404 -> Try again and 503 -> Try again', () => {
    const api = scenarioSteps('api-recovery', 4);
    assert.ok(api.some((s) => s.type === 'loadReply' && s.reply === 'status-404'));
    assert.ok(api.some((s) => s.type === 'loadReply' && s.reply === 'status-503'));
    assert.equal(api.filter((s) => s.type === 'retryCrumb').length, 2);
  });
});
