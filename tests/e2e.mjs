/*
 * Browser integration tests through the Edge DevTools Protocol.
 * No Playwright dependency: Edge is launched headless and driven over CDP.
 *
 * Run: bun run build && bun run test:e2e
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];
const edgePath = EDGE_CANDIDATES.find(existsSync);
if (!edgePath) {
  console.error('Edge not found. Install Microsoft Edge or adjust EDGE_CANDIDATES.');
  process.exit(1);
}

const distName = process.env.FSM_STUDIO_DIST || process.argv[2] || 'FSM-studio.min.html';
const distPath = join(import.meta.dir, '..', 'dist', distName);
if (!existsSync(distPath)) {
  console.error(`dist/${distName} is missing. Run: bun run build`);
  process.exit(1);
}

const DEBUG_PORT = 9333 + Math.floor(Math.random() * 200);
const userDataDir = await mkdtemp(join(tmpdir(), 'fsm-studio-e2e-'));
const edge = spawn(
  edgePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ],
  { stdio: 'ignore', windowsHide: true }
);

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function waitForDebugger() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      if (response.ok) return;
    } catch {
      /* still starting */
    }
    await sleep(200);
  }
  throw new Error('Edge DevTools endpoint did not start');
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.exceptions = [];
    ws.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject, timer } = this.pending.get(message.id);
        clearTimeout(timer);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(
          message.params.exceptionDetails?.exception?.description ||
            message.params.exceptionDetails?.text ||
            'Runtime exception'
        );
      }
    });
  }

  send(method, params = {}, timeout = 20000) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) {
      const detail =
        result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'evaluation failed';
      throw new Error(detail);
    }
    return result.result.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function projectJson(overrides = {}) {
  return JSON.stringify({
    app: 'FSM-studio',
    schemaVersion: 1,
    version: '4.0',
    states: [
      { id: 'q0', name: 'q0', output: '0', x: 100, y: 100, isInitial: true },
      { id: 'q1', name: 'q1', output: '1', x: 300, y: 100 },
      { id: 'q2', name: 'q2', output: '2', x: 500, y: 100 }
    ],
    transitions: [
      { id: 't0', from: 'q0', to: 'q0', label: '0' },
      { id: 't1', from: 'q0', to: 'q1', label: '1' },
      { id: 't2', from: 'q1', to: 'q0', label: '0' },
      { id: 't3', from: 'q1', to: 'q1', label: '1' },
      { id: 'bad', from: 'q0', to: 'missing', label: '9' }
    ],
    annotations: [
      { id: 'g1', type: 'group-box', x: 50, y: 40, width: 350, height: 160, title: 'Grupo', memberIds: ['q0'] },
      {
        id: 'sticky1',
        type: 'sticky',
        x: 700,
        y: 100,
        width: 180,
        height: 120,
        text: 'Nota 1',
        fill: '#FEF9C3',
        stroke: '#FACC15',
        fontSize: 13
      },
      {
        id: 'sticky2',
        type: 'sticky',
        x: 700,
        y: 300,
        width: 180,
        height: 120,
        text: 'Nota 2',
        fill: '#FEF9C3',
        stroke: '#FACC15',
        fontSize: 15
      }
    ],
    savedViews: [],
    ...overrides
  });
}

let cdp;
let passed = 0;

try {
  await waitForDebugger();
  const pageResponse = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?${encodeURIComponent('about:blank')}`, {
    method: 'PUT'
  });
  const page = await pageResponse.json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  if (distName.includes('offline')) {
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0
    });
  }

  const url = `${pathToFileURL(distPath).href}?e2e=1`;
  await cdp.send('Page.navigate', { url });

  const readyDeadline = Date.now() + 20000;
  let ready = false;
  while (Date.now() < readyDeadline) {
    try {
      ready = await cdp.evaluate('window.__fsmStudioReady === true');
      if (ready) break;
    } catch {
      /* page still loading */
    }
    await sleep(200);
  }
  assert(ready, 'FSM-studio did not finish booting');
  const hasTestHook = await cdp.evaluate('typeof window.__FsmStudioTest === "object"');
  assert(hasTestHook, 'E2E test hook was not created');
  passed++;
  console.log('✓ boot');

  const title = await cdp.evaluate('document.title');
  assert(title.includes('v4.0'), `unexpected title: ${title}`);
  const apiShape = await cdp.evaluate(`({
    features: typeof window.FsmStudioFeatures,
    core: typeof window.FsmStudioCore,
    parse: typeof window.FsmStudioCore?.parseProjectFile,
    validate: typeof window.FsmStudioCore?.validateMoore,
    simulate: typeof window.FsmStudioCore?.simulateMoore
  })`);
  assert(apiShape.features === 'object', 'FsmStudioFeatures API missing');
  assert(
    apiShape.parse === 'function' && apiShape.validate === 'function' && apiShape.simulate === 'function',
    'core API missing'
  );
  passed++;
  console.log('✓ public API');

  const migration = await cdp.evaluate(`(async () => {
    localStorage.setItem('moore_studio_theme', 'light');
    localStorage.setItem('moore_studio_fav_colors', '["#123456"]');
    localStorage.setItem('moore_studio_recent_colors', '["#abcdef"]');
    localStorage.setItem('moore_studio_drafts_v2', '{"currentId":null,"items":{}}');
    window.__FsmStudioTest.migrateLegacyLocalStorage();

    const legacyDatabase = await new Promise((resolve, reject) => {
      const request = indexedDB.open('MooreStudioDB', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const write = legacyDatabase.transaction('drafts', 'readwrite');
    write.objectStore('drafts').put({
      id: 'legacy-migration-check',
      name: 'Previous project',
      updated: 1
    });
    await new Promise((resolve, reject) => {
      write.oncomplete = resolve;
      write.onerror = () => reject(write.error);
    });
    legacyDatabase.close();

    await window.__FsmStudioTest.migrateLegacyDatabase();
    const currentDatabase = await new Promise((resolve, reject) => {
      const request = indexedDB.open('FSM-studioDB');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const read = currentDatabase.transaction('drafts', 'readwrite');
    const store = read.objectStore('drafts');
    const migratedDraft = await new Promise((resolve, reject) => {
      const request = store.get('legacy-migration-check');
      request.onsuccess = () => {
        store.delete('legacy-migration-check');
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      read.oncomplete = resolve;
      read.onerror = () => reject(read.error);
    });
    currentDatabase.close();

    return {
      theme: localStorage.getItem('fsm_studio_theme'),
      legacyTheme: localStorage.getItem('moore_studio_theme'),
      favorites: localStorage.getItem('fsm_studio_fav_colors'),
      recentColors: localStorage.getItem('fsm_studio_recent_colors'),
      fallbackDrafts: localStorage.getItem('fsm_studio_drafts_v2'),
      migratedDraft: migratedDraft?.id
    };
  })()`);
  assert(migration.theme === 'light' && migration.legacyTheme === null, 'legacy preferences were not migrated');
  assert(
    migration.favorites === '["#123456"]' &&
      migration.recentColors === '["#abcdef"]' &&
      migration.fallbackDrafts === '{"currentId":null,"items":{}}',
    'legacy local storage data was not fully migrated'
  );
  assert(migration.migratedDraft === 'legacy-migration-check', 'legacy database project was not migrated');
  passed++;
  console.log('✓ legacy data migration');

  const importResult = await cdp.evaluate(`(() => {
    const result = window.FsmStudioFeatures.importText(${JSON.stringify(projectJson())}, 'e2e.moore.json');
    return {
      ok: result.ok,
      warnings: result.warnings.length,
      messages: result.warnings,
      stats: result.stats,
      name: document.getElementById('draft-name').textContent
    };
  })()`);
  assert(importResult.ok, 'valid project import failed');
  assert(importResult.stats.states === 3, 'wrong state count after import');
  assert(importResult.stats.transitions === 4, 'dangling transition was not dropped');
  assert(importResult.warnings >= 1, 'expected at least one import warning');
  assert(
    importResult.messages.some(message => message.includes('flecha(s) descartada(s)')),
    'dangling transition warning missing'
  );
  assert(importResult.stats.migratedFrom === 1, 'schema 1 file was not migrated');
  assert(importResult.stats.alphabet === 2, 'alphabet was not derived from the labels');
  assert(importResult.name === 'e2e', 'draft name was not derived from the file name');
  assert(
    !(await cdp.evaluate(`document.getElementById('validator-modal').classList.contains('hidden')`)),
    'import report did not open'
  );
  await cdp.evaluate('window.FsmStudioFeatures.closeValidator()');
  passed++;
  console.log('✓ JSON import + sanitization');

  const validation = await cdp.evaluate(`(() => {
    const report = window.FsmStudioFeatures.openValidator();
    return {
      ok: report.ok,
      errors: report.errors.length,
      warnings: report.warnings.length,
      hasUnreachable: report.warnings.some(w => w.code === 'unreachable-state' && w.stateId === 'q2'),
      modalOpen: !document.getElementById('validator-modal').classList.contains('hidden'),
      text: document.getElementById('validator-body').textContent
    };
  })()`);
  assert(validation.ok, 'validator rejected a valid deterministic machine');
  assert(validation.errors === 0, 'validator reported unexpected errors');
  assert(validation.hasUnreachable, 'validator missed the unreachable state');
  assert(validation.modalOpen, 'validator modal did not open');
  assert(validation.text.includes('Advertencias'), 'validator did not render warnings');
  await cdp.evaluate('window.FsmStudioFeatures.closeValidator()');
  passed++;
  console.log('✓ structural validator');

  const simulation = await cdp.evaluate(`(() => {
    const input = document.getElementById('sim-word');
    input.value = '101';
    document.getElementById('sim-run').click();
    const report = window.FsmStudioFeatures.getLastSimulation();
    document.getElementById('sim-highlight').click();
    return {
      ok: report.ok,
      outputs: report.outputs,
      states: report.stateIds,
      highlighted: document.querySelectorAll('.sim-path').length,
      highlightActive: !!window.FsmStudioFeatures.getAppState().simHighlight
    };
  })()`);
  assert(simulation.ok, 'simulation failed');
  assert(
    JSON.stringify(simulation.outputs) === JSON.stringify(['0', '1', '0', '1']),
    `unexpected outputs: ${JSON.stringify(simulation.outputs)}`
  );
  assert(JSON.stringify(simulation.states) === JSON.stringify(['q0', 'q1', 'q0', 'q1']), 'unexpected state path');
  assert(simulation.highlightActive, 'simulator highlight was not registered');
  assert(simulation.highlighted > 0, 'simulator highlight did not reach the SVG');
  await cdp.evaluate('window.FsmStudioFeatures.clearSimHighlight(); window.FsmStudioFeatures.closeSimulator();');
  passed++;
  console.log('✓ simulator + path highlight');

  const missingTransition = await cdp.evaluate(`(() => {
    const app = window.FsmStudioFeatures.getAppState();
    const outside = window.FsmStudioCore.simulateMoore(app, '2');
    const before = { alphabet: app.alphabet.slice(), code: outside.code, at: outside.at, token: outside.token };

    // A symbol declared in Σ but without any arrow must still report a missing transition.
    app.alphabet = app.alphabet.concat('2');
    const inside = window.FsmStudioCore.simulateMoore(app, '2');
    app.alphabet = before.alphabet;
    return { before, ok: inside.ok, code: inside.code, at: inside.at, token: inside.token };
  })()`);
  assert(
    missingTransition.before.code === 'symbol-not-in-alphabet',
    'symbol outside Σ was not reported before the transition lookup'
  );
  assert(
    missingTransition.before.at === 0 && missingTransition.before.token === '2',
    'missing symbol position is wrong'
  );
  assert(
    missingTransition.ok === false && missingTransition.code === 'missing-transition',
    'missing transition was not reported'
  );
  assert(missingTransition.at === 0 && missingTransition.token === '2', 'missing transition position is wrong');
  passed++;
  console.log('✓ simulator error reporting');

  const mixed = await cdp.evaluate(`(() => {
    const T = window.__FsmStudioTest;
    T.toggleState('q0');
    T.toggleState('q1');
    T.syncInspectorUI();
    const input = document.getElementById('batch-output-val');
    const before = { value: input.value, placeholder: input.placeholder, mixed: input.dataset.mixed };
    input.value = 'Z';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return {
      before,
      outputs: window.FsmStudioFeatures.getAppState().states.map(state => state.output),
      marker: input.dataset.mixed
    };
  })()`);
  assert(mixed.before.value === '', 'mixed output input should be empty');
  assert(mixed.before.placeholder.includes('Valores mixtos'), 'mixed output placeholder missing');
  assert(mixed.before.mixed === 'true', 'mixed output marker missing');
  assert(
    JSON.stringify(mixed.outputs) === JSON.stringify(['Z', 'Z', '2']),
    `batch output did not apply live: ${JSON.stringify(mixed.outputs)}`
  );
  passed++;
  console.log('✓ mixed values + live batch output');

  const annotationBatch = await cdp.evaluate(`(() => {
    const T = window.__FsmStudioTest;
    T.selectAnnotation('sticky1');
    T.toggleAnnotation('sticky2');
    T.syncInspectorUI();
    const section = document.getElementById('multi-ann-batch');
    const visible = !section.classList.contains('hidden');
    T.cpHandlers['batch-ann-fill']('#FF0000');
    const number = document.getElementById('batch-ann-size-num');
    number.value = '20';
    number.dispatchEvent(new Event('input', { bubbles: true }));
    const annotations = window.FsmStudioFeatures.getAppState().annotations.filter(a => a.id === 'sticky1' || a.id === 'sticky2');
    return { visible, fills: annotations.map(a => a.fill), sizes: annotations.map(a => a.fontSize) };
  })()`);
  assert(annotationBatch.visible, 'annotation batch section is hidden');
  assert(
    annotationBatch.fills.every(fill => fill === '#FF0000'),
    'annotation fill batch failed'
  );
  assert(
    annotationBatch.sizes.every(size => size === 20),
    'annotation font-size batch failed'
  );
  passed++;
  console.log('✓ annotation batch editing');

  const groupInspector = await cdp.evaluate(`(() => {
    const T = window.__FsmStudioTest;
    T.selectAnnotation('g1');
    T.syncInspectorUI();
    const fillBox = document.getElementById('ann-field-fill-box');
    const strokeBox = document.getElementById('ann-field-stroke-box');
    const annotationTitleInput = document.getElementById('inp-ann-title');
    const annotationTextInput = document.getElementById('inp-ann-text');
    const groupFillHidden = fillBox.classList.contains('hidden');
    const groupStrokeSpan = strokeBox.style.gridColumn;
    T.selectAnnotation('sticky1');
    T.syncInspectorUI();
    return {
      groupFillHidden,
      groupStrokeSpan,
      annotationTitleLimit: annotationTitleInput.maxLength,
      annotationTextLimit: annotationTextInput.maxLength,
      expectedAnnotationTitleLimit: window.FsmStudioCore.LIMITS.title,
      expectedAnnotationTextLimit: window.FsmStudioCore.LIMITS.text,
      stickyFillHidden: fillBox.classList.contains('hidden')
    };
  })()`);
  assert(groupInspector.groupFillHidden, 'group box should not expose the fill color control');
  assert(groupInspector.groupStrokeSpan === '1 / -1', 'group box stroke control should span the row');
  assert(
    groupInspector.annotationTitleLimit === groupInspector.expectedAnnotationTitleLimit &&
      groupInspector.annotationTextLimit === groupInspector.expectedAnnotationTextLimit,
    'annotation inspector fields do not use the shared text limits'
  );
  assert(!groupInspector.stickyFillHidden, 'sticky notes should keep the fill color control');
  passed++;
  console.log('✓ group box inspector hides fill color');

  const membership = await cdp.evaluate(`(() => {
    const T = window.__FsmStudioTest;
    T.selectAnnotation('g1');
    T.syncInspectorUI();
    document.getElementById('btn-refresh-group-members').click();
    const modal = document.getElementById('confirm-modal');
    const previewOpen = !modal.classList.contains('hidden');
    const previewText = document.getElementById('confirm-msg').textContent;
    document.getElementById('confirm-ok').click();
    const group = window.FsmStudioFeatures.getAppState().annotations.find(a => a.id === 'g1');
    return { previewOpen, previewText, members: group.memberIds };
  })()`);
  assert(membership.previewOpen, 'membership preview did not open');
  assert(membership.previewText.includes('Se agregarán'), 'membership preview did not explain the diff');
  assert(membership.members.includes('q1'), 'membership update did not add q1');
  passed++;
  console.log('✓ subdiagram membership preview');

  const saved = await cdp.evaluate('window.FsmStudioFeatures.saveNow()');
  assert(saved === true, 'Ctrl+S save routine failed');
  const saveStatus = await cdp.evaluate(`document.getElementById('save-status').textContent`);
  assert(saveStatus.startsWith('Guardado'), `save status not updated: ${saveStatus}`);
  passed++;
  console.log('✓ save now + status');

  const shortcut = await cdp.evaluate(`(async () => {
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    await new Promise(resolve => setTimeout(resolve, 350));
    return {
      prevented: event.defaultPrevented,
      status: document.getElementById('save-status').textContent
    };
  })()`);
  assert(shortcut.prevented, 'Ctrl+S did not prevent the browser save dialog');
  assert(shortcut.status.startsWith('Guardado'), `Ctrl+S did not refresh the status: ${shortcut.status}`);
  passed++;
  console.log('✓ Ctrl+S shortcut');

  const dragOverlay = await cdp.evaluate(`(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['{}'], 'hover.moore.json', { type: 'application/json' }));
    const overlay = document.getElementById('drop-overlay');
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    const visible = !overlay.classList.contains('hidden');
    window.dispatchEvent(new DragEvent('dragleave', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    return { visible, hidden: overlay.classList.contains('hidden') };
  })()`);
  assert(dragOverlay.visible, 'drag overlay did not appear');
  assert(dragOverlay.hidden, 'drag overlay did not disappear');
  passed++;
  console.log('✓ drag & drop overlay');

  const invalidImport = await cdp.evaluate(`(() => {
    const result = window.FsmStudioFeatures.importText('{ broken json', 'broken.moore.json');
    const modalOpen = !document.getElementById('validator-modal').classList.contains('hidden');
    const title = document.getElementById('validator-title').textContent;
    window.FsmStudioFeatures.closeValidator();
    return { ok: result.ok, modalOpen, title };
  })()`);
  assert(invalidImport.ok === false, 'invalid JSON was accepted');
  assert(invalidImport.modalOpen && invalidImport.title.includes('rechazada'), 'invalid import report did not open');
  passed++;
  console.log('✓ invalid import report');

  const dropped = await cdp.evaluate(`(async () => {
    const file = new File([${JSON.stringify(
      JSON.stringify({
        app: 'FSM-studio',
        schemaVersion: 1,
        version: '4.0',
        states: [{ id: 's0', name: 's0', output: '0', isInitial: true }],
        transitions: [],
        annotations: [],
        savedViews: [],
        alphabet: ['0']
      })
    )}], 'drop.moore.json', { type: 'application/json' });
    const result = await window.FsmStudioFeatures.handleFiles([file]);
    window.FsmStudioFeatures.closeValidator();
    return { ok: result.ok, name: document.getElementById('draft-name').textContent };
  })()`);
  assert(dropped.ok, 'drop handler rejected a valid file');
  assert(dropped.name === 'drop', `unexpected dropped draft name: ${dropped.name}`);
  passed++;
  console.log('✓ dropped file handler');

  const xss = await cdp.evaluate(`(() => {
    const malicious = ${JSON.stringify(
      JSON.stringify({
        app: 'FSM-studio',
        schemaVersion: 1,
        version: '4.0',
        states: [
          {
            id: 'x0',
            name: '<img src=x onerror="window.__xss=1">',
            output: '0',
            isInitial: true
          }
        ],
        transitions: [],
        annotations: [],
        savedViews: []
      })
    )};
    window.FsmStudioFeatures.importText(malicious, 'xss.moore.json');
    window.FsmStudioFeatures.closeValidator();
    window.__FsmStudioTest.openSearchModal();
    window.__FsmStudioTest.renderSearchResults('');
    const nameInput = document.querySelector('#search-results-list .st-name-edit');
    const result = {
      injected: !!document.querySelector('#search-results-list img'),
      executed: window.__xss === 1,
      value: nameInput ? nameInput.value : null,
      projectName: document.getElementById('draft-name').textContent
    };
    document.getElementById('search-modal-close').click();
    return result;
  })()`);
  assert(xss.injected === false, 'user name was injected as HTML');
  assert(xss.executed === false, 'onerror payload executed');
  assert(xss.value?.includes('<img'), 'search input did not preserve the raw value safely');
  assert(xss.projectName === 'xss', 'imported project name was not sanitized');
  passed++;
  console.log('✓ HTML escaping of imported names');

  const table = await cdp.evaluate(`(() => {
    window.__FsmStudioTest.openTableModal();
    const text = document.getElementById('table-modal-content').textContent;
    const hasImg = !!document.querySelector('#table-modal-content img');
    window.__FsmStudioTest.closeTableModal();
    return { text, hasImg };
  })()`);
  assert(!table.hasImg, 'table rendered injected HTML');
  assert(table.text.includes('<img'), 'table lost the escaped raw text');
  passed++;
  console.log('✓ HTML escaping in Moore table');

  const alphabetFlow = await cdp.evaluate(`(() => {
    const base = {
      app: 'FSM-studio',
      schemaVersion: window.FsmStudioCore.SCHEMA_VERSION,
      version: window.FsmStudioCore.APP_VERSION,
      states: [
        { id: 'a0', name: 'q0', output: '0', isInitial: true },
        { id: 'a1', name: 'q1', output: '1' }
      ],
      transitions: [
        { id: 't0', from: 'a0', to: 'a1', label: '1' },
        { id: 't1', from: 'a1', to: 'a0', label: '0' }
      ],
      annotations: [],
      savedViews: []
    };

    // 1. A compact range in a label must still produce every table column.
    window.FsmStudioFeatures.importText(JSON.stringify({
      ...base,
      alphabet: [],
      transitions: [{ id: 't0', from: 'a0', to: 'a1', label: '2-9' }]
    }), 'range.moore.json');
    window.FsmStudioFeatures.closeValidator();
    window.__FsmStudioTest.openTableModal();
    const labelHeaders = Array.from(document.querySelectorAll('#table-modal-content thead th'))
      .map(th => th.textContent.trim());
    const derivedAlphabet = window.FsmStudioFeatures.getAppState().alphabet.slice();
    window.__FsmStudioTest.closeTableModal();

    // 2. The Σ panel accepts a range and the table follows the declared order.
    window.FsmStudioFeatures.importText(JSON.stringify({
      ...base,
      alphabet: ['0', '1']
    }), 'sigma.moore.json');
    window.FsmStudioFeatures.closeValidator();
    document.getElementById('btn-open-alphabet').click();
    const addInput = document.getElementById('inp-alphabet-add');
    addInput.value = '2-9';
    addInput.dispatchEvent(new Event('input', { bubbles: true }));
    const preview = document.getElementById('alphabet-preview').textContent;
    document.getElementById('alphabet-add-btn').click();
    const chips = Array.from(document.querySelectorAll('#alphabet-chips [data-remove]'))
      .map(chip => chip.dataset.remove);
    document.getElementById('alphabet-done').click();
    window.__FsmStudioTest.openTableModal();
    const declaredHeaders = Array.from(document.querySelectorAll('#table-modal-content thead th'))
      .map(th => th.textContent.trim());
    window.__FsmStudioTest.closeTableModal();

    // 3. The transition inspector offers the declared symbols as chips.
    window.__FsmStudioTest.selectTransition('t0');
    window.__FsmStudioTest.syncInspectorUI();
    const paletteChips = Array.from(document.querySelectorAll('#trans-alphabet-palette [data-toggle-symbol]'))
      .map(chip => chip.dataset.toggleSymbol);
    document.querySelector('#trans-alphabet-palette [data-toggle-symbol="3"]').click();
    const labelAfterToggle = window.FsmStudioFeatures.getAppState().transitions.find(t => t.id === 't0').label;

    // 4. Chips can be reordered and the order is persisted in Σ.
    document.getElementById('btn-open-alphabet').click();
    document.querySelector('#alphabet-chips [data-move="1"][data-direction="1"]').click();
    const reordered = window.FsmStudioFeatures.getAppState().alphabet.slice();
    document.getElementById('alphabet-done').click();

    return {
      labelHeaders,
      derivedAlphabet,
      preview,
      chips,
      declaredHeaders,
      paletteChips,
      labelAfterToggle,
      reordered,
      badge: document.getElementById('alphabet-badge').textContent
    };
  })()`);

  assert(
    alphabetFlow.labelHeaders.includes('Próx. Estado (X=9)'),
    `label range did not reach the table: ${JSON.stringify(alphabetFlow.labelHeaders)}`
  );
  assert(alphabetFlow.labelHeaders.length === 10, 'label range should expand 2-9 into 8 symbols plus the 2 headers');
  assert(
    JSON.stringify(alphabetFlow.derivedAlphabet) === JSON.stringify(['2', '3', '4', '5', '6', '7', '8', '9']),
    `derived alphabet is wrong: ${JSON.stringify(alphabetFlow.derivedAlphabet)}`
  );
  assert(alphabetFlow.preview.includes('8 símbolo(s)'), `range preview is wrong: ${alphabetFlow.preview}`);
  assert(
    JSON.stringify(alphabetFlow.chips) === JSON.stringify(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']),
    `Σ chips are wrong: ${JSON.stringify(alphabetFlow.chips)}`
  );
  assert(alphabetFlow.badge === '10', `Σ badge is wrong: ${alphabetFlow.badge}`);
  assert(
    alphabetFlow.declaredHeaders.length === 12 && alphabetFlow.declaredHeaders.includes('Próx. Estado (X=9)'),
    `declared Σ did not drive the table columns: ${JSON.stringify(alphabetFlow.declaredHeaders)}`
  );
  assert(
    alphabetFlow.paletteChips.length === 10,
    `inspector palette is missing Σ chips: ${JSON.stringify(alphabetFlow.paletteChips)}`
  );
  assert(
    alphabetFlow.labelAfterToggle === '1, 3',
    `palette toggle did not rewrite the label: ${alphabetFlow.labelAfterToggle}`
  );
  assert(
    JSON.stringify(alphabetFlow.reordered) === JSON.stringify(['0', '2', '1', '3', '4', '5', '6', '7', '8', '9']),
    `Σ reorder did not persist: ${JSON.stringify(alphabetFlow.reordered)}`
  );
  passed++;
  console.log('✓ alphabet Σ panel expands ranges and drives the table');

  const unifiedTable = await cdp.evaluate(`(() => {
    const project = {
      app: 'FSM-studio',
      schemaVersion: window.FsmStudioCore.SCHEMA_VERSION,
      version: window.FsmStudioCore.APP_VERSION,
      states: [
        { id: 'u0', name: 'q0', output: '0', isInitial: true },
        { id: 'u1', name: 'q1', output: '1' },
        { id: 'u2', name: 'q2', output: '1' }
      ],
      transitions: [
        { id: 'ut0', from: 'u0', to: 'u1', label: '0' },
        { id: 'ut1', from: 'u0', to: 'u2', label: '0' }
      ],
      annotations: [],
      savedViews: [],
      alphabet: ['0']
    };
    window.FsmStudioFeatures.importText(JSON.stringify(project), 'branching.moore.json');
    window.FsmStudioFeatures.closeValidator();
    window.__FsmStudioTest.openTableModal();
    const headers = Array.from(document.querySelectorAll('#table-modal-content thead th')).map(th => th.textContent.trim());
    const cells = Array.from(document.querySelectorAll('#table-modal-content tbody tr:first-child td')).map(td => td.textContent.trim());
    window.__FsmStudioTest.closeTableModal();

    const state = window.FsmStudioFeatures.getAppState();
    const table = window.FsmStudioCore.buildMooreTable(state.states, state.transitions, state.alphabet, t => window.FsmStudioCore.expandSymbols(t.label));
    return { headers, cells, csv: window.FsmStudioCore.tableToCsv(table) };
  })()`);

  assert(
    unifiedTable.headers[1] === 'Salida Moore (λ)',
    `output column is not right after the state: ${JSON.stringify(unifiedTable.headers)}`
  );
  assert(
    unifiedTable.cells.includes('q1, q2'),
    `table dropped a branching transition: ${JSON.stringify(unifiedTable.cells)}`
  );
  assert(
    unifiedTable.csv.includes('"q1, q2"'),
    `export dropped a branching transition: ${JSON.stringify(unifiedTable.csv)}`
  );
  passed++;
  console.log('✓ table view and export agree on branching transitions');

  const textInspector = await cdp.evaluate(`(() => {
    const project = {
      app: 'FSM-studio',
      schemaVersion: window.FsmStudioCore.SCHEMA_VERSION,
      version: window.FsmStudioCore.APP_VERSION,
      states: [],
      transitions: [],
      annotations: [{
        id: 'txt1', type: 'text', x: 40, y: 40, text: 'Hola', fill: '#FF0000',
        stroke: '#0F172A', fontSize: 18
      }],
      savedViews: [],
      alphabet: ['0']
    };
    window.FsmStudioFeatures.importText(JSON.stringify(project), 'text.moore.json');
    const T = window.__FsmStudioTest;
    T.selectAnnotation('txt1');
    T.syncInspectorUI();
    return {
      fillHidden: document.getElementById('ann-field-fill-box').classList.contains('hidden'),
      strokeLabel: document.getElementById('ann-stroke-label').textContent,
      strokeSpan: document.getElementById('ann-field-stroke-box').style.gridColumn
    };
  })()`);
  assert(textInspector.fillHidden, 'free text should not expose the unused fill control');
  assert(textInspector.strokeLabel === 'Color del texto', `unexpected text color label: ${textInspector.strokeLabel}`);
  assert(textInspector.strokeSpan === '1 / -1', 'text color control should span the row');
  passed++;
  console.log('✓ text inspector hides fill and relabels stroke');

  const dragState = await cdp.evaluate(`(async () => {
    const project = {
      app: 'FSM-studio',
      schemaVersion: window.FsmStudioCore.SCHEMA_VERSION,
      version: window.FsmStudioCore.APP_VERSION,
      states: [{
        id: 'qdrag', name: 'qdrag', output: '0', x: 512, y: 112, isInitial: true
      }],
      transitions: [],
      annotations: [],
      savedViews: [],
      alphabet: ['0']
    };
    window.FsmStudioFeatures.importText(JSON.stringify(project), 'drag.moore.json');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const state = window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag');
    const circle = document.querySelector('[data-state-id="qdrag"] circle');
    const rect = circle.getBoundingClientRect();
    return { x: state.x, y: state.y, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 };
  })()`);

  async function mouseDrag(fromX, fromY, toX, toY) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: fromX,
      y: fromY,
      button: 'left',
      buttons: 1,
      clickCount: 1
    });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: toX,
      y: toY,
      button: 'left',
      buttons: 1
    });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: toX,
      y: toY,
      button: 'left',
      buttons: 0,
      clickCount: 1
    });
    await sleep(60);
  }

  await mouseDrag(dragState.cx, dragState.cy, dragState.cx + 2, dragState.cy + 2);
  const afterJitter = await cdp.evaluate(`(() => {
    const state = window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag');
    const top = document.elementFromPoint(${dragState.cx}, ${dragState.cy});
    return {
      x: state.x, y: state.y,
      selected: window.FsmStudioFeatures.getAppState().selIds.has('qdrag'),
      top: top ? (top.tagName + '.' + (top.getAttribute('class') || '').slice(0, 80)) : 'none',
      modals: Array.from(document.querySelectorAll('[id$="-modal"]')).filter(m => !m.classList.contains('hidden')).map(m => m.id)
    };
  })()`);
  assert(afterJitter.x === dragState.x && afterJitter.y === dragState.y, 'a click with tiny jitter moved the state');
  assert(afterJitter.selected, `the click did not select the state: ${JSON.stringify(afterJitter)}`);
  passed++;
  console.log('✓ click selects without moving');

  const dragBefore = await cdp.evaluate(`(() => {
    const state = window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag');
    const rect = document.querySelector('[data-state-id="qdrag"] circle').getBoundingClientRect();
    return { x: state.x, y: state.y, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 };
  })()`);
  await mouseDrag(dragBefore.cx, dragBefore.cy, dragBefore.cx + 10, dragBefore.cy + 10);
  const afterDrag = await cdp.evaluate(`(() => {
    const state = window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag');
    return { x: state.x, y: state.y };
  })()`);
  assert(afterDrag.x !== dragBefore.x || afterDrag.y !== dragBefore.y, 'a real drag was blocked by the threshold');
  passed++;
  console.log('✓ drag still moves after the threshold');

  const colorPicker = await cdp.evaluate(`(() => {
    document.getElementById('col-state-fill').click();
    const cp = document.getElementById('cp');
    const sv = document.getElementById('cp-sv').getBoundingClientRect();
    const hue = document.getElementById('cp-h').getBoundingClientRect();
    const state = window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag');
    return {
      open: !cp.classList.contains('hidden'),
      fill: state.fill,
      sv: { left: sv.left, top: sv.top, width: sv.width, height: sv.height },
      hue: { left: hue.left, top: hue.top, width: hue.width, height: hue.height }
    };
  })()`);
  assert(colorPicker.open, 'color picker did not open');

  await mouseDrag(
    colorPicker.sv.left + colorPicker.sv.width * 0.15,
    colorPicker.sv.top + colorPicker.sv.height * 0.15,
    colorPicker.sv.left + colorPicker.sv.width * 0.75,
    colorPicker.sv.top + colorPicker.sv.height * 0.75
  );
  const afterSvDrag = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag').fill`
  );
  assert(afterSvDrag !== colorPicker.fill, 'dragging the saturation/value pad did not change the color');

  await mouseDrag(
    colorPicker.hue.left + colorPicker.hue.width * 0.1,
    colorPicker.hue.top + colorPicker.hue.height / 2,
    colorPicker.hue.left + colorPicker.hue.width * 0.8,
    colorPicker.hue.top + colorPicker.hue.height / 2
  );
  const afterHueDrag = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag').fill`
  );
  assert(afterHueDrag !== afterSvDrag, 'dragging the hue bar did not change the color');
  passed++;
  console.log('✓ color picker supports dragging on pad and hue bar');

  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touchStart = {
    x: colorPicker.hue.left + colorPicker.hue.width * 0.3,
    y: colorPicker.hue.top + colorPicker.hue.height / 2,
    id: 1
  };
  const touchEnd = {
    x: colorPicker.hue.left + colorPicker.hue.width * 0.6,
    y: colorPicker.hue.top + colorPicker.hue.height / 2,
    id: 1
  };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchStart] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchEnd] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(80);
  const afterTouchDrag = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'qdrag').fill`
  );
  assert(afterTouchDrag !== afterHueDrag, 'touch dragging the hue bar did not change the color');
  passed++;
  console.log('✓ color picker supports touch dragging');

  // Re-import a standard project with states and transitions for the next tests
  await cdp.evaluate(`(async () => {
    const project = ${projectJson()};
    window.FsmStudioFeatures.importText(JSON.stringify(project), 'test.moore.json');
    window.FsmStudioFeatures.closeValidator();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  })()`);

  // Test State Decimal to Binary Converter
  await cdp.evaluate(`window.__FsmStudioTest.selectState('q0')`);
  await cdp.evaluate(`(() => {
    const decInput = document.getElementById('inp-state-output-dec');
    const bitsInput = document.getElementById('inp-state-output-bits');
    decInput.value = '5';
    bitsInput.value = '4';
    decInput.dispatchEvent(new Event('input'));
    decInput.dispatchEvent(new Event('change'));
  })()`);
  const outputBinary = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'q0').output`
  );
  assert(outputBinary === '0101', `expected binary 0101, got ${outputBinary}`);

  // Test expanding bit width
  await cdp.evaluate(`(() => {
    const bitsInput = document.getElementById('inp-state-output-bits');
    bitsInput.value = '8';
    bitsInput.dispatchEvent(new Event('input'));
  })()`);
  const outputBinary8 = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().states.find(s => s.id === 'q0').output`
  );
  assert(outputBinary8 === '00000101', `expected binary 00000101, got ${outputBinary8}`);

  // Test typing binary syncs to decimal
  await cdp.evaluate(`(() => {
    const outInput = document.getElementById('inp-state-output');
    outInput.value = '111';
    outInput.dispatchEvent(new Event('input'));
  })()`);
  const syncedDec = await cdp.evaluate(`document.getElementById('inp-state-output-dec').value`);
  const syncedBits = await cdp.evaluate(`document.getElementById('inp-state-output-bits').value`);
  assert(syncedDec === '7', `expected decimal 7, got ${syncedDec}`);
  assert(syncedBits === '3', `expected bits 3, got ${syncedBits}`);
  passed++;
  console.log('✓ state inspector converts decimal to binary and syncs bit width');

  // Test arrow stroke width slider and "Igualar a todas"
  await cdp.evaluate(`window.__FsmStudioTest.selectTransition('t0')`);
  await cdp.evaluate(`(() => {
    const rng = document.getElementById('rng-trans-width');
    rng.value = '5.5';
    rng.dispatchEvent(new Event('input'));
    rng.dispatchEvent(new Event('change'));
  })()`);
  const t0Width = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().transitions.find(t => t.id === 't0').strokeWidth`
  );
  assert(t0Width === 5.5, `expected strokeWidth 5.5, got ${t0Width}`);

  await cdp.evaluate(`document.getElementById('btn-trans-width-all').click()`);
  const allWidthsMatch = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().transitions.every(t => t.strokeWidth === 5.5)`
  );
  assert(allWidthsMatch, 'not all transitions matched strokeWidth 5.5 after clicking Igualar a todas');
  passed++;
  console.log('✓ transition stroke width slider and "Igualar a todas" button');

  // Test arrow label size "Igualar a todas"
  await cdp.evaluate(`(() => {
    const rng = document.getElementById('rng-trans-labelsize');
    rng.value = '22';
    rng.dispatchEvent(new Event('input'));
    rng.dispatchEvent(new Event('change'));
  })()`);
  await cdp.evaluate(`document.getElementById('btn-trans-labelsize-all').click()`);
  const allLabelsMatch = await cdp.evaluate(
    `window.FsmStudioFeatures.getAppState().transitions.every(t => t.labelSize === 22)`
  );
  assert(allLabelsMatch, 'not all transitions matched labelSize 22 after clicking Igualar a todas');
  passed++;
  console.log('✓ transition label size "Igualar a todas" button');

  // Test tablet mode: touch only pans canvas, stylus/pen uses tools
  await cdp.evaluate(`window.FsmStudioFeatures.setTabletMode(true)`);
  const isTablet = await cdp.evaluate(`window.FsmStudioFeatures.isTabletMode()`);
  assert(isTablet, 'tablet mode was not set');

  const initialViewX = await cdp.evaluate(`window.FsmStudioFeatures.getAppState().view.x`);
  const canvasBox = await cdp.evaluate(`(() => {
    const r = document.getElementById('main-svg').getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);

  // Close any open popovers (like color picker)
  await cdp.evaluate(`(() => {
    const cp = document.getElementById('cp');
    if (cp) cp.classList.add('hidden');
  })()`);
  await sleep(50);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: canvasBox.left + 200, y: canvasBox.top + 200, id: 1 }]
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: canvasBox.left + 260, y: canvasBox.top + 200, id: 1 }]
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(60);

  const newViewX = await cdp.evaluate(`window.FsmStudioFeatures.getAppState().view.x`);
  assert(
    Math.abs(newViewX - (initialViewX + 60)) <= 2,
    `touch did not pan canvas properly: ${newViewX} vs ${initialViewX + 60}`
  );

  // In tablet mode, touch tapping state element must NOT select it (only pan)
  await cdp.evaluate(`(() => {
    const app = window.FsmStudioFeatures.getAppState();
    app.selectedStateId = null;
    app.selIds.clear();
  })()`);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: canvasBox.left + 100, y: canvasBox.top + 100, id: 2 }]
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(60);
  const selectedAfterTouch = await cdp.evaluate(`window.FsmStudioFeatures.getAppState().selectedStateId`);
  assert(selectedAfterTouch === null, 'touch tap should not select elements when in tablet mode');

  passed++;
  console.log('✓ tablet mode allows fingers only to pan canvas and reserves tools for pen');

  // Test Export Preview Modal & Offset Fix
  const svgExport = await cdp.evaluate(`(() => {
    const res = window.__FsmStudioTest.buildExportSvgClone({ transparent: true });
    return {
      width: res.width,
      height: res.height,
      hasTranslation: res.svgString.includes('<g transform="translate('),
      hasSvgDefs: res.svgString.includes('<defs')
    };
  })()`);
  assert(
    svgExport.width > 100 && svgExport.height > 100,
    `unexpected export dimensions: ${svgExport.width}x${svgExport.height}`
  );
  assert(svgExport.hasTranslation, 'export SVG is missing translate wrapper, which causes offset elements');
  assert(svgExport.hasSvgDefs, 'export SVG is missing marker defs');

  const svgOpaque = await cdp.evaluate(`window.__FsmStudioTest.buildExportSvgClone({ transparent: false }).svgString`);
  assert(
    svgOpaque.includes('<rect width="100%" height="100%" fill="#FFFFFF" />'),
    'opaque export is missing white background rect'
  );

  // Test opening export preview modal
  await cdp.evaluate(`window.__FsmStudioTest.openExportPreview('png-white')`);
  const modalState = await cdp.evaluate(`(() => {
    const modal = document.getElementById('export-preview-modal');
    const img = document.getElementById('export-preview-img');
    const dims = document.getElementById('export-preview-dims').textContent;
    const btnLabel = document.getElementById('export-download-label').textContent;
    return {
      open: !modal.classList.contains('hidden'),
      hasImgSrc: !!img.src && img.src.startsWith('blob:'),
      dims,
      btnLabel
    };
  })()`);
  assert(modalState.open, 'export preview modal did not open');
  assert(modalState.hasImgSrc, 'export preview image src was not set');
  assert(modalState.btnLabel === 'Descargar PNG', `unexpected button label: ${modalState.btnLabel}`);

  // Test switching format inside modal to transparent PNG
  await cdp.evaluate(`document.querySelector('[data-exp-fmt="png-trans"]').click()`);
  const transState = await cdp.evaluate(`(() => {
    const badge = document.getElementById('export-preview-fmt-badge').textContent;
    const btnLabel = document.getElementById('export-download-label').textContent;
    const bgShown = !document.getElementById('export-preview-bg').classList.contains('hidden');
    return { badge, btnLabel, bgShown };
  })()`);
  assert(transState.badge.includes('PNG Transparente'), `unexpected badge: ${transState.badge}`);
  assert(transState.btnLabel === 'Descargar PNG Transparente', `unexpected button label: ${transState.btnLabel}`);
  assert(transState.bgShown, 'checkerboard background was not shown for transparent PNG preview');

  // Test switching format to PDF
  await cdp.evaluate(`document.querySelector('[data-exp-fmt="pdf"]').click()`);
  const pdfState = await cdp.evaluate(`(() => {
    const badge = document.getElementById('export-preview-fmt-badge').textContent;
    const btnLabel = document.getElementById('export-download-label').textContent;
    return { badge, btnLabel };
  })()`);
  assert(pdfState.badge.includes('PDF'), `unexpected PDF badge: ${pdfState.badge}`);
  assert(pdfState.btnLabel === 'Descargar PDF', `unexpected PDF button label: ${pdfState.btnLabel}`);

  // Close modal
  await cdp.evaluate(`window.__FsmStudioTest.closeExportPreview()`);
  const modalClosed = await cdp.evaluate(
    `document.getElementById('export-preview-modal').classList.contains('hidden')`
  );
  assert(modalClosed, 'export preview modal did not close');

  passed++;
  console.log('✓ export preview modal, centering offset fix, and format options');

  // Test Moore state machine minimization modal & trace rendering
  await cdp.evaluate(`document.getElementById('btn-open-minimizer').click()`);
  const minModalState = await cdp.evaluate(`(() => {
    const modal = document.getElementById('minimizer-modal');
    const body = document.getElementById('minimizer-body');
    const report = window.FsmStudioFeatures.getLastMinimization();
    return {
      open: !modal.classList.contains('hidden'),
      hasContent: body && body.children.length > 0,
      reportSuccess: report ? report.success : false,
      hasStats: body ? body.textContent.includes('Estados iniciales') : false,
      hasPartitionTrace: body ? body.textContent.includes('Proceso de Partición de Moore') : false
    };
  })()`);
  assert(minModalState.open, 'minimizer modal did not open on toolbar button click');
  assert(minModalState.hasContent, 'minimizer modal body is empty');
  assert(minModalState.reportSuccess, 'minimizer did not report success for default template');
  assert(minModalState.hasStats, 'minimizer modal does not show stats grid');
  assert(minModalState.hasPartitionTrace, 'minimizer modal does not show partition trace');

  // Test closing minimizer modal
  await cdp.evaluate(`document.getElementById('minimizer-close').click()`);
  const minModalClosed = await cdp.evaluate(`document.getElementById('minimizer-modal').classList.contains('hidden')`);
  assert(minModalClosed, 'minimizer modal did not close when clicking close button');

  // Test Tools Menu Dropdown (Buscar hasta Minimizar)
  await cdp.evaluate(`document.getElementById('btn-tools-menu').click()`);
  const toolsMenuOpen = await cdp.evaluate(`!document.getElementById('tools-dropdown').classList.contains('hidden')`);
  assert(toolsMenuOpen, 'tools dropdown did not open on btn-tools-menu click');

  // Document click outside closes it
  await cdp.evaluate(`document.body.click()`);
  const toolsMenuClosed = await cdp.evaluate(`document.getElementById('tools-dropdown').classList.contains('hidden')`);
  assert(toolsMenuClosed, 'tools dropdown did not close on outside click');

  passed++;
  console.log('✓ tools dropdown menu aggregates tools (buscar a minimizar) and toggles cleanly');

  // Test Portal Connector (Stub) Toggle on Transition
  const portalTest = await cdp.evaluate(`(() => {
    const tr = window.FsmStudioFeatures.getAppState().transitions.find(t => t.from !== t.to);
    if (!tr) return null;
    window.__FsmStudioTest.selectTransition(tr.id);
    const chk = document.getElementById('chk-trans-portal');
    const wasChecked = chk.checked;
    chk.click();
    const nowChecked = chk.checked;
    const isPortalInState = !!tr.isPortal;
    // Toggle back
    chk.click();
    return {
      hasCheckbox: !!chk,
      wasChecked,
      nowChecked,
      isPortalInState
    };
  })()`);
  assert(portalTest?.hasCheckbox, 'chk-trans-portal checkbox missing');
  assert(portalTest.nowChecked && portalTest.isPortalInState, 'portal mode was not set on transition');

  passed++;
  console.log('✓ portal connector toggle updates transition to off-page stub tag');

  // Test dragging portal handle knob to displace/rotate around state
  const portalKnobPos = await cdp.evaluate(`(() => {
    const app = window.FsmStudioFeatures.getAppState();
    const tr = app.transitions.find(t => t.from !== t.to);
    tr.isPortal = true;
    if (window.geometryCache && window.geometryCache.clear) window.geometryCache.clear();
    window.__FsmStudioTest.selectTransition(tr.id);
    window.__FsmStudioTest.renderAll();
    const knob = document.querySelector('[data-handle-type="curve"]');
    if (!knob) return null;
    const rect = knob.getBoundingClientRect();
    return {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      trId: tr.id,
      view: app.view,
      targetEl: document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.tagName
    };
  })()`);
  assert(portalKnobPos, 'portal handle knob was not rendered');

  await mouseDrag(portalKnobPos.cx, portalKnobPos.cy, portalKnobPos.cx + 40, portalKnobPos.cy + 40);

  const hasPortalAngle = await cdp.evaluate(`(() => {
    const tr = window.FsmStudioFeatures.getAppState().transitions.find(t => t.id === '${portalKnobPos.trId}');
    const ok = typeof tr.portalAngle === 'number';
    tr.isPortal = false;
    if (window.geometryCache && window.geometryCache.clear) window.geometryCache.clear();
    window.__FsmStudioTest.renderAll();
    return ok;
  })()`);
  assert(hasPortalAngle, 'portalAngle was not updated on dragging portal handle');

  passed++;
  console.log('✓ portal connector handle knob can be dragged to displace and rotate stub around state');

  passed++;
  console.log('✓ moore minimizer modal opens, computes partition trace, and closes cleanly');

  const presentation = await cdp.evaluate(`(async () => {
    const project = {
      app: 'FSM-studio',
      schemaVersion: window.FsmStudioCore.SCHEMA_VERSION,
      version: window.FsmStudioCore.APP_VERSION,
      states: [
        { id: 's0', name: 'q0', output: '0', isInitial: true, x: 200, y: 200 },
        { id: 's1', name: 'q1', output: '1', x: 520, y: 200 }
      ],
      transitions: [{ id: 't0', from: 's0', to: 's1', label: '0' }],
      annotations: [],
      savedViews: [
        { id: 'v0', name: 'Intro', x: 0, y: 0, scale: 1 },
        { id: 'v1', name: 'Detalle', x: -120, y: -40, scale: 1.6 },
        { id: 'v2', name: 'Cierre', x: 90, y: 30, scale: 1.2 }
      ],
      alphabet: ['0']
    };
    window.FsmStudioFeatures.importText(JSON.stringify(project), 'presentation.moore.json');
    window.FsmStudioFeatures.closeValidator();

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const counter = () => document.getElementById('pres-counter').textContent.trim();
    const title = () => document.getElementById('pres-view-title').textContent.trim();
    const views = () => window.FsmStudioFeatures.getAppState().savedViews;

    window.__FsmStudioTest.openPresentationMode();
    const opened = {
      mode: document.body.classList.contains('presentation-mode'),
      counter: counter(),
      title: title(),
      total: views().length
    };

    window.__FsmStudioTest.goToPresentationIndex(1);
    const afterNext = { counter: counter(), title: title() };

    // Idle auto-hide must not trigger immediately, and must kick in after the delay.
    const idleImmediately = document.body.classList.contains('pres-idle');
    await sleep(2800);
    const idleAfter = document.body.classList.contains('pres-idle');
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    const idleReset = document.body.classList.contains('pres-idle');

    // Deleting the current view (index 1 of 3) must clamp the index and keep the counter sane.
    window.__FsmStudioTest.deleteSavedView(views()[1].id);
    const confirmVisible = !document.getElementById('confirm-modal').classList.contains('hidden');
    document.getElementById('confirm-ok').click();
    await sleep(80);
    const afterDelete = {
      total: views().length,
      counter: counter(),
      title: title(),
      names: views().map(v => v.name)
    };

    // Rename and reorder the view being presented.
    const currentView = views()[window.FsmStudioFeatures.getAppState().presentationIndex];
    window.__FsmStudioTest.renameSavedView(currentView.id, 'Portada');
    const renamedTitle = title();
    window.__FsmStudioTest.moveSavedView(currentView.id, -1);
    const order = views().map(v => v.name);

    window.__FsmStudioTest.exitPresentationMode();
    const exited = {
      mode: document.body.classList.contains('presentation-mode'),
      idle: document.body.classList.contains('pres-idle'),
      titleHidden: document.getElementById('pres-view-title').classList.contains('hidden')
    };

    return { opened, afterNext, idleImmediately, idleAfter, idleReset, confirmVisible, afterDelete, renamedTitle, order, exited };
  })()`);

  assert(presentation.opened.mode === true, 'presentation mode did not activate');
  assert(presentation.opened.total === 3, `expected 3 saved views, got ${presentation.opened.total}`);
  assert(presentation.opened.counter === '1 / 3', `unexpected initial counter: ${presentation.opened.counter}`);
  assert(presentation.opened.title === 'Intro', `unexpected initial view title: ${presentation.opened.title}`);
  assert(
    presentation.afterNext.counter === '2 / 3',
    `next view did not advance the counter: ${presentation.afterNext.counter}`
  );
  assert(
    presentation.afterNext.title === 'Detalle',
    `next view did not update the title: ${presentation.afterNext.title}`
  );
  assert(presentation.idleImmediately === false, 'presentation controller hid immediately');
  assert(presentation.idleAfter === true, 'presentation controller did not auto-hide after idle');
  assert(presentation.idleReset === false, 'pointer move did not restore the presentation controller');
  assert(presentation.confirmVisible === true, 'deleting a view did not ask for confirmation');
  assert(presentation.afterDelete.total === 2, `view was not deleted: ${presentation.afterDelete.total} left`);
  assert(
    presentation.afterDelete.counter === '2 / 2',
    `counter was not clamped after delete: ${presentation.afterDelete.counter}`
  );
  assert(
    presentation.afterDelete.title === 'Cierre',
    `presentation jumped to an unexpected view: ${presentation.afterDelete.title}`
  );
  assert(presentation.renamedTitle === 'Portada', `rename did not refresh the overlay: ${presentation.renamedTitle}`);
  assert(presentation.order.join('|') === 'Portada|Intro', `reorder produced ${presentation.order.join('|')}`);
  assert(
    presentation.exited.mode === false &&
      presentation.exited.idle === false &&
      presentation.exited.titleHidden === true,
    'leaving presentation mode did not restore the editor chrome'
  );
  passed++;
  console.log('✓ presentation mode: counter, overlay, delete, rename, reorder and idle auto-hide');

  console.log(`\nE2E passed: ${passed} checks`);
  if (cdp.exceptions.length) {
    console.warn(`Runtime exceptions observed (non-fatal): ${cdp.exceptions.length}`);
  }
} catch (error) {
  console.error('\nE2E failed:', error.message);
  if (cdp?.exceptions.length) {
    console.error('Page exceptions:');
    for (const exception of cdp.exceptions) console.error(' -', exception);
  }
  process.exitCode = 1;
} finally {
  if (cdp) cdp.close();
  try {
    edge.kill();
  } catch {
    /* ignore */
  }
  await sleep(300);
  try {
    await rm(userDataDir, { recursive: true, force: true });
  } catch {
    /* Windows may keep locks */
  }
}
