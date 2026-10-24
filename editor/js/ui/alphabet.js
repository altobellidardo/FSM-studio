/*
 * Declared alphabet (Σ) panel.
 *
 * Σ is authoritative: it defines the table columns and the completeness checks,
 * and it can be edited at any time. The panel lives in its own module so the
 * already large modals/features files do not grow further.
 *
 * Exposes: initAlphabetUI, renderAlphabetUI, renderTransitionAlphabetPalette
 */
(function () {
  'use strict';

  const core = window.MooreCore || {};
  const $ = id => document.getElementById(id);

  const modal = $('alphabet-modal');
  const chipsHost = $('alphabet-chips');
  const countEl = $('alphabet-count');
  const badgeEl = $('alphabet-badge');
  const undeclaredEl = $('alphabet-undeclared');
  const addInput = $('inp-alphabet-add');
  const previewEl = $('alphabet-preview');

  const DEFAULT_PREVIEW = 'Aceptá rangos inclusivos: 2-9 o a-c. También podés pegar 0,1,2.';

  function toast(message) {
    if (typeof showToast === 'function') showToast(message);
  }

  function showModal(el) {
    if (!el) return;
    el.classList.remove('hidden');
    el.classList.add('flex');
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function hideModal(el) {
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('flex');
  }

  function alphabet() {
    return Array.isArray(appState.alphabet) ? appState.alphabet : [];
  }

  function usageCount(symbol) {
    return appState.transitions.filter(transition => {
      return core.expandSymbols(transition.label).includes(symbol);
    }).length;
  }

  function refreshAfterAlphabetChange(actionName) {
    if (actionName) pushHistoryStep(actionName);
    renderAlphabetUI();
    renderTransitionAlphabetPalette();
    if (typeof scheduleRender === 'function') scheduleRender();
    if (typeof autoSaveToStorage === 'function') autoSaveToStorage();
    const tableModal = $('table-modal');
    if (tableModal && !tableModal.classList.contains('hidden') && typeof renderMooreTable === 'function') {
      renderMooreTable();
    }
  }

  function setAlphabet(next, actionName) {
    const normalized = core.normalizeAlphabet(next, { maxSymbols: core.MAX_ALPHABET_SIZE || 64 });
    appState.alphabet = normalized.symbols;
    if (normalized.dropped > 0) {
      toast(`${normalized.dropped} símbolo(s) descartado(s) por exceder el límite.`);
    }
    refreshAfterAlphabetChange(actionName);
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                          */
  /* ------------------------------------------------------------------ */

  function chipButton(symbol, index, total) {
    const chip = document.createElement('span');
    chip.className = 'inline-flex items-center gap-0.5 pl-1 pr-1 py-0.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200';
    chip.dataset.symbol = symbol;

    const moveLeft = document.createElement('button');
    moveLeft.type = 'button';
    moveLeft.dataset.move = symbol;
    moveLeft.dataset.direction = '-1';
    moveLeft.disabled = index === 0;
    moveLeft.className = 'px-1 rounded-md text-sky-600 dark:text-sky-400 hover:bg-sky-200 dark:hover:bg-sky-900 transition disabled:opacity-25 disabled:hover:bg-transparent';
    moveLeft.title = `Mover "${symbol}" a la izquierda`;
    moveLeft.textContent = '‹';
    chip.appendChild(moveLeft);

    const label = document.createElement('span');
    label.className = 'font-mono text-[11px] font-semibold';
    label.textContent = symbol;
    chip.appendChild(label);

    const moveRight = document.createElement('button');
    moveRight.type = 'button';
    moveRight.dataset.move = symbol;
    moveRight.dataset.direction = '1';
    moveRight.disabled = index === total - 1;
    moveRight.className = 'px-1 rounded-md text-sky-600 dark:text-sky-400 hover:bg-sky-200 dark:hover:bg-sky-900 transition disabled:opacity-25 disabled:hover:bg-transparent';
    moveRight.title = `Mover "${symbol}" a la derecha`;
    moveRight.textContent = '›';
    chip.appendChild(moveRight);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.remove = symbol;
    remove.className = 'p-0.5 rounded-md text-sky-600 dark:text-sky-400 hover:bg-rose-200 dark:hover:bg-rose-900/60 hover:text-rose-700 dark:hover:text-rose-300 transition';
    remove.title = `Quitar "${symbol}" de Σ`;
    remove.innerHTML = '<i data-lucide="x" class="w-3 h-3 pointer-events-none"></i>';
    chip.appendChild(remove);

    return chip;
  }

  function renderAlphabetUI() {
    if (badgeEl) badgeEl.textContent = String(alphabet().length);

    if (chipsHost) {
      chipsHost.innerHTML = '';
      if (!alphabet().length) {
        const empty = document.createElement('span');
        empty.className = 'text-[11px] text-slate-400';
        empty.textContent = 'Sin alfabeto declarado: se deduce de las etiquetas.';
        chipsHost.appendChild(empty);
      } else {
        alphabet().forEach((symbol, index) => chipsHost.appendChild(chipButton(symbol, index, alphabet().length)));
      }
    }

    if (countEl) countEl.textContent = `${alphabet().length} símbolos`;

    if (undeclaredEl) {
      const declared = new Set(alphabet());
      const used = core.symbolsInUse({ transitions: appState.transitions });
      const outside = used.filter(symbol => !declared.has(symbol));
      if (outside.length) {
        undeclaredEl.classList.remove('hidden');
        undeclaredEl.innerHTML = '';

        const text = document.createElement('span');
        text.textContent = `${outside.length} símbolo(s) usado(s) en flechas no están en Σ: `;
        undeclaredEl.appendChild(text);

        outside.forEach(symbol => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.declare = symbol;
          button.className = 'mx-0.5 px-1.5 py-0.5 rounded-md bg-amber-200/70 dark:bg-amber-900/60 font-mono text-[10px] font-bold hover:bg-amber-300 dark:hover:bg-amber-800 transition';
          button.textContent = `+${symbol}`;
          button.title = `Agregar "${symbol}" a Σ`;
          undeclaredEl.appendChild(button);
        });
      } else {
        undeclaredEl.classList.add('hidden');
        undeclaredEl.textContent = '';
      }
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  /**
   * Chip palette shown under the transition inspector so a label can be built
   * without typing. Toggling rewrites the label with explicit symbols.
   */
  function renderTransitionAlphabetPalette() {
    const host = $('trans-alphabet-palette');
    if (!host) return;

    const transition = appState.transitions.find(t => t.id === appState.selectedTransId);
    if (!transition || !alphabet().length) {
      host.classList.add('hidden');
      host.innerHTML = '';
      return;
    }

    host.classList.remove('hidden');
    host.innerHTML = '';

    const title = document.createElement('div');
    title.className = 'text-[10px] text-slate-400 mb-1';
    title.textContent = 'Elegir de Σ:';
    host.appendChild(title);

    const row = document.createElement('div');
    row.className = 'flex flex-wrap gap-1';

    const active = new Set(core.expandSymbols(transition.label));
    alphabet().forEach(symbol => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.dataset.toggleSymbol = symbol;
      const isActive = active.has(symbol);
      chip.className = isActive
        ? 'px-1.5 py-0.5 rounded-md bg-indigo-600 text-white font-mono text-[10px] font-semibold transition'
        : 'px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-mono text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition';
      chip.textContent = symbol;
      chip.title = isActive ? `Quitar "${symbol}" de la etiqueta` : `Agregar "${symbol}" a la etiqueta`;
      row.appendChild(chip);
    });

    host.appendChild(row);
  }

  /* ------------------------------------------------------------------ */
  /* Mutations                                                          */
  /* ------------------------------------------------------------------ */

  function addSymbols(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;

    const parsed = core.parseLabel(text, { maxSymbols: core.MAX_ALPHABET_SIZE || 64 });
    parsed.warnings.forEach(warning => toast(warning.message));
    if (!parsed.symbols.length) return;

    const current = alphabet();
    const merged = current.concat(parsed.symbols.filter(symbol => !current.includes(symbol)));
    const added = merged.length - current.length;

    if (!added) {
      toast('Todos esos símbolos ya estaban en Σ.');
      return;
    }

    setAlphabet(merged, 'Agregar símbolos a Σ');
    toast(`${added} símbolo(s) agregado(s) a Σ.`);
  }

  function removeSymbol(symbol) {
    const used = usageCount(symbol);
    if (used > 0) {
      const confirmed = window.confirm(
        `"${symbol}" lo usan ${used} flecha(s). Si lo quitás de Σ, esas flechas quedan marcadas como símbolos fuera del alfabeto.\n\n¿Quitarlo igual?`
      );
      if (!confirmed) return;
    }
    setAlphabet(alphabet().filter(entry => entry !== symbol), `Quitar "${symbol}" de Σ`);
  }

  function moveSymbol(symbol, direction) {
    const list = alphabet().slice();
    const index = list.indexOf(symbol);
    if (index < 0) return;
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    list.splice(target, 0, list.splice(index, 1)[0]);
    setAlphabet(list, 'Reordenar Σ');
  }

  function deriveFromDiagram() {
    const used = core.sortSymbols(core.symbolsInUse({ transitions: appState.transitions }));
    if (!used.length) {
      toast('El diagrama no tiene símbolos en las etiquetas.');
      return;
    }
    setAlphabet(used, 'Derivar Σ del diagrama');
    toast(`Σ derivado: ${used.length} símbolo(s).`);
  }

  function clearAlphabet() {
    if (!alphabet().length) return;
    if (!window.confirm('¿Vaciar Σ? El alfabeto se volverá a deducir de las etiquetas.')) return;
    setAlphabet([], 'Vaciar Σ');
    toast('Σ vaciado.');
  }

  function toggleLabelSymbol(symbol) {
    const transition = appState.transitions.find(t => t.id === appState.selectedTransId);
    if (!transition) return;

    const symbols = core.expandSymbols(transition.label);
    const index = symbols.indexOf(symbol);
    if (index >= 0) symbols.splice(index, 1);
    else symbols.push(symbol);

    transition.label = symbols.join(', ');
    const input = $('inp-trans-label');
    if (input) input.value = transition.label;

    if (typeof geometryCache !== 'undefined' && geometryCache.clear) geometryCache.clear();
    if (typeof scheduleRender === 'function') scheduleRender();
    pushHistoryStep('Editar condición desde Σ');
    renderTransitionAlphabetPalette();
    if (typeof autoSaveToStorage === 'function') autoSaveToStorage();
  }

  /* ------------------------------------------------------------------ */
  /* Wiring                                                             */
  /* ------------------------------------------------------------------ */

  function updatePreview() {
    if (!previewEl || !addInput) return;
    const text = addInput.value.trim();
    if (!text) {
      previewEl.textContent = DEFAULT_PREVIEW;
      return;
    }
    const parsed = core.parseLabel(text, { maxSymbols: core.MAX_ALPHABET_SIZE || 64 });
    if (!parsed.symbols.length) {
      previewEl.textContent = 'No se reconoce ningún símbolo en esa entrada.';
      return;
    }
    const shown = parsed.symbols.slice(0, 12).join(', ');
    const suffix = parsed.symbols.length > 12 ? ` … (+${parsed.symbols.length - 12})` : '';
    previewEl.textContent = `${parsed.symbols.length} símbolo(s): ${shown}${suffix}`;
  }

  function initAlphabetUI() {
    const openButton = $('btn-open-alphabet');
    if (openButton) {
      openButton.addEventListener('click', () => {
        renderAlphabetUI();
        showModal(modal);
      });
    }

    const closeButton = $('alphabet-close');
    if (closeButton) closeButton.addEventListener('click', () => hideModal(modal));

    const doneButton = $('alphabet-done');
    if (doneButton) doneButton.addEventListener('click', () => hideModal(modal));

    if (modal) {
      modal.addEventListener('click', event => {
        if (event.target === modal) hideModal(modal);
      });
    }

    const addButton = $('alphabet-add-btn');
    if (addButton) {
      addButton.addEventListener('click', () => {
        addSymbols(addInput ? addInput.value : '');
        if (addInput) addInput.value = '';
        updatePreview();
      });
    }

    if (addInput) {
      addInput.addEventListener('input', updatePreview);
      addInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addSymbols(addInput.value);
          addInput.value = '';
          updatePreview();
        }
      });
    }

    const deriveButton = $('alphabet-derive');
    if (deriveButton) deriveButton.addEventListener('click', deriveFromDiagram);

    const clearButton = $('alphabet-clear');
    if (clearButton) clearButton.addEventListener('click', clearAlphabet);

    if (chipsHost) {
      chipsHost.addEventListener('click', event => {
        const move = event.target.closest('[data-move]');
        if (move) {
          moveSymbol(move.dataset.move, Number(move.dataset.direction));
          return;
        }
        const target = event.target.closest('[data-remove]');
        if (target) removeSymbol(target.dataset.remove);
      });
    }

    if (undeclaredEl) {
      undeclaredEl.addEventListener('click', event => {
        const target = event.target.closest('[data-declare]');
        if (target) addSymbols(target.dataset.declare);
      });
    }

    const paletteHost = $('trans-alphabet-palette');
    if (paletteHost) {
      paletteHost.addEventListener('click', event => {
        const target = event.target.closest('[data-toggle-symbol]');
        if (target) toggleLabelSymbol(target.dataset.toggleSymbol);
      });
    }

    renderAlphabetUI();
  }

  window.initAlphabetUI = initAlphabetUI;
  window.renderAlphabetUI = renderAlphabetUI;
  window.renderTransitionAlphabetPalette = renderTransitionAlphabetPalette;
})();
