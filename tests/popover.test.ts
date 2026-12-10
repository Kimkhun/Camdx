import assert from 'node:assert/strict';
import test from 'node:test';
import { computePopoverPosition } from '../web/src/lib/popover.ts';

test('computePopoverPosition places popover below when space below is sufficient', () => {
  const pos = computePopoverPosition({
    triggerRect: { top: 180, bottom: 220, left: 240, width: 280 },
    viewportWidth: 1280,
    viewportHeight: 800,
    panelWidth: 320,
    panelHeight: 400,
  });

  assert.equal(pos.placement, 'bottom');
  assert.equal(pos.left, 240);
  assert.equal(pos.top, 226);
  assert.equal(pos.bottom, undefined);
  assert.ok(pos.maxHeight >= 400);
});

test('computePopoverPosition flips upward when trigger is near bottom edge', () => {
  const pos = computePopoverPosition({
    triggerRect: { top: 680, bottom: 720, left: 320, width: 260 },
    viewportWidth: 1280,
    viewportHeight: 800,
    panelWidth: 320,
    panelHeight: 400,
  });

  assert.equal(pos.placement, 'top');
  assert.equal(pos.left, 320);
  assert.equal(pos.bottom, 126);
  assert.equal(pos.top, undefined);
  assert.ok(pos.maxHeight >= 400);
});

test('computePopoverPosition clamps horizontal position inside right viewport edge', () => {
  const pos = computePopoverPosition({
    triggerRect: { top: 100, bottom: 140, left: 1120, width: 120 },
    viewportWidth: 1280,
    viewportHeight: 800,
    panelWidth: 320,
    panelHeight: 300,
  });

  assert.equal(pos.left, 948);
});

test('computePopoverPosition bounds maxHeight when viewport is short', () => {
  const pos = computePopoverPosition({
    triggerRect: { top: 200, bottom: 240, left: 40, width: 200 },
    viewportWidth: 390,
    viewportHeight: 500,
    panelWidth: 320,
    panelHeight: 420,
  });

  assert.equal(pos.placement, 'bottom');
  assert.equal(pos.maxHeight, 242);
});
