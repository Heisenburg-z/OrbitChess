/* Run after scripts/patch-movex.cjs (the local Docker build does this). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MovexResourceObservable } = require('movex/src/lib/MovexResourceObservable');
const { computeCheckedState } = require('movex-core-util');

test('Movex repeated state syncs update state without double-settling the promise', () => {
  const resource = new MovexResourceObservable('synthetic', 'room:fixture', (state = {count: 0}) => state);
  assert.doesNotThrow(() => resource.syncState(computeCheckedState({count: 1})));
  assert.doesNotThrow(() => resource.syncState(computeCheckedState({count: 2})));
  assert.equal(resource.getUnwrappedState().count, 2);
  resource.setUnsync();
  assert.doesNotThrow(() => resource.syncState(computeCheckedState({count: 3})));
  assert.doesNotThrow(() => resource.syncState(computeCheckedState({count: 4})));
  assert.equal(resource.getUnwrappedState().count, 4);
  resource.destroy();
});
