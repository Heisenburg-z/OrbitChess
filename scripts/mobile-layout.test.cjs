/* Camera-first layout regression test. Uses real TSX and React server rendering;
   browser permissions, chess moves and WebRTC are covered separately. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const app = path.join(__dirname, '../apps/chessroulette-web');
const jsx = React.createElement;

function loadTSX(file, mocks = {}) {
  const source = readFileSync(path.join(app, file), 'utf8');
  const compiled = ts.transpileModule(source, {
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  assert.equal(compiled.diagnostics?.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', compiled.outputText)(
    key => Object.hasOwn(mocks, key) ? mocks[key] : require(key),
    mod.exports,
    mod
  );
  return mod.exports;
}

let width = 320;
let quickMatch = true;

const { ResizableDesktopLayout, fitCompactBoard } = loadTSX('templates/ResizableDesktopLayout.tsx', {
  '@xmatter/util-kit': { max: Math.max },
  '@app/components/ContainerWithDimensions': {
    useContainerDimensions: () => ({ width, height: 700, updated: true }),
  },
  'react-resizable-panels': {
    PanelGroup: ({ children }) => jsx('div', { 'data-desktop-layout': 'true' }, children),
    Panel: ({ children, tagName = 'div' }) => jsx(tagName, null, children),
  },
});

const { LocalVideoPanel } = loadTSX('modules/LocalVideo/LocalVideoPanel.tsx', {
  '@app/modules/LocalAccess/hostedClient': { orbitApiUrl: path => path },
});
const mockBoard = ({ sizePx, rightSideSizePx }) => jsx('div', {
  'data-test-board': 'true',
  'data-board-size': sizePx,
  'data-resize-gutter': rightSideSizePx,
});

const { MeetupContainer } = loadTSX('modules/Meetup/MeetupContainer.tsx', {
  '@app/modules/Game/widgets': {
    GameNotationWidget: () => jsx('div', { 'data-test-notation': 'true' }, 'Moves'),
  },
  '@app/templates/ResizableDesktopLayout': { ResizableDesktopLayout },
  '@app/modules/LocalVideo/LocalVideoPanel': { LocalVideoPanel },
  '../Room/hooks/useRoomDetails': { useRoomDetails: () => ({ roomId: 'room-test' }) },
  '@app/modules/Match/Play/PlayContainer': { PlayContainer: mockBoard },
  '@app/modules/Match/providers': { MatchProvider: ({ children }) => children },
  '@app/modules/Match/containers': {
    MatchStateDialogContainer: () => null,
    MatchStateDisplayContainer: () => jsx('div', null, 'Players'),
  },
  '@app/modules/Match/Play/containers': { PlayControlsContainer: () => null },
  '@app/components/Boards': { FreeboardContainer: mockBoard },
  'next/navigation': {
    useRouter: () => ({ push: () => {} }),
    useSearchParams: () => new URLSearchParams(quickMatch ? 'quick=1' : ''),
  },
  '@app/util': { generateGuestUserId: () => 'next-guest' },
  '../Room/activities/Meetup/useMeetupActivitySettings': { useMeetupActivitySettings: () => ({ isStar: true }) },
});

process.env.NEXT_PUBLIC_ENV = 'local-dev';
process.env.NEXT_PUBLIC_LOCAL_VIDEO = 'true';
process.env.NEXT_PUBLIC_CAMERA_ON = 'false';
const match = { challenger: { id: 'a' }, challengee: { id: 'b' }, endedGames: [] };
const docFor = currentMatch => new JSDOM(renderToStaticMarkup(
  jsx(MeetupContainer, {
    match: currentMatch, userId: 'a', dispatch: () => {},
    rightSideSizePx: 32, rightSideComponent: jsx('div', null, 'Resize'),
  })
)).window.document;

for (const viewport of [320, 390, 700]) {
  test(`compact match at ${viewport}px: video → full-size board → notation`, () => {
    width = viewport;
    quickMatch = true;
    const document = docFor(match);
    const stage = document.querySelector('.orbit-compact-room__top');
    const board = document.querySelector('[data-test-board]');
    const notation = document.querySelector('[data-test-notation]');
    assert.ok(stage);
    assert.ok(stage.compareDocumentPosition(board) & 4);
    assert.ok(board.compareDocumentPosition(notation) & 4);
    assert.deepEqual([...stage.querySelectorAll('[data-orbit-video-tile]')].map(el => el.dataset.orbitVideoTile), ['opponent', 'self']);
    assert.equal(document.querySelectorAll('.orbit-video').length, 1);
    assert.equal(Number(board.dataset.boardSize), Math.min(viewport, 560));
    assert.equal(board.dataset.resizeGutter, '0');
    const buttons = [...stage.querySelectorAll('button')].map(el => el.textContent.trim());
    for (const label of ['Preview camera', 'Enable microphone', 'Join without camera or mic']) {
      assert.ok(buttons.includes(label), label);
    }
    assert.equal(stage.querySelector('[aria-pressed=true]'), null);
    const actions = document.querySelector('.orbit-match-actions');
    assert.ok(board.compareDocumentPosition(actions) & 4);
    assert.match(actions.textContent, /Leave & find next opponent/);
    assert.match(actions.textContent, /Leave match/);
  });
}

test('private waiting room shows two placeholders, a leave action and no device request', () => {
  width = 320;
  quickMatch = false;
  const document = docFor(null);
  assert.equal(document.querySelectorAll('[data-orbit-video-tile]').length, 2);
  const stage = document.querySelector('.orbit-compact-room__top');
  assert.match(document.querySelector('.orbit-match-actions').textContent, /Leave room/);
  assert.doesNotMatch(stage.textContent, /Preview camera/);
});

test('large screen retains desktop panels and resize gutter, without duplicate video', () => {
  width = 1200;
  quickMatch = true;
  const document = docFor(match);
  assert.ok(document.querySelector('[data-desktop-layout]'));
  assert.equal(document.querySelectorAll('.orbit-video').length, 1);
  assert.ok(document.querySelector('aside').contains(document.querySelector('.orbit-video')));
  assert.equal(document.querySelector('[data-test-board]').dataset.resizeGutter, '32');
});

test('fit board within actual remaining portrait height, preserving playable minimum', () => {
  assert.equal(fitCompactBoard(366, 590, 224, 8), 358);
  assert.equal(fitCompactBoard(296, 426, 164, 8), 254);
  assert.equal(fitCompactBoard(366, 700, 160, 8), 366);
  assert.equal(fitCompactBoard(320, 220, 180, 8), 192);
  assert.equal(fitCompactBoard(700, 1000, 100, 8), 560);
  assert.equal(fitCompactBoard(175, 200, 180, 8), 175);
});
