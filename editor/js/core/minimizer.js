/*
 * Moore machine state minimizer (Hopcroft / Moore partition refinement algorithm).
 * Pure domain logic: never mutates the original project, never touches the DOM.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MooreCore = Object.assign(root.MooreCore || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  // Required in CommonJS tests; skipped in the browser bundle.
  if (typeof require === 'function') {
    try { require('./symbols.js'); } catch (error) { /* browser or bundled */ }
  }

  const C = root.MooreCore || {};
  const { expandSymbols, normalizeAlphabet, sortSymbols } = C;

  function stringsOf(value) {
    return expandSymbols(value);
  }

  function labelOf(state, index) {
    const name = String(state && state.name !== undefined && state.name !== null ? state.name : '').trim();
    return name || `q${index}`;
  }

  /**
   * Minimizes a Moore machine by partition refinement:
   * 1. Eliminates unreachable states from initial state.
   * 2. P0: Partitions reachable states by their output λ(q).
   * 3. Pk -> Pk+1: Refines blocks by checking if transitions lead to the same blocks.
   * 4. Fixed point: Constructs the quotient machine with equivalent states merged.
   *
   * @param {Object} project - { states: Array, transitions: Array }
   * @returns {Object} Result report including partitions trace and quotient machine.
   */
  function minimizeMoore(project) {
    const states = Array.isArray(project && project.states) ? project.states : [];
    const transitions = Array.isArray(project && project.transitions) ? project.transitions : [];

    if (states.length === 0) {
      return {
        success: false,
        error: 'no-states',
        message: 'El autómata no tiene estados para minimizar.'
      };
    }

    const stateMap = new Map();
    states.forEach((s, idx) => {
      stateMap.set(s.id, { ...s, _label: labelOf(s, idx) });
    });

    const initialStates = states.filter(s => s.isInitial);
    if (initialStates.length === 0) {
      return {
        success: false,
        error: 'missing-initial',
        message: 'No hay un estado inicial definido. Marcá exactamente un estado inicial.'
      };
    }
    if (initialStates.length > 1) {
      return {
        success: false,
        error: 'multiple-initial',
        message: 'Hay múltiples estados iniciales. La máquina de Moore debe tener exactamente uno.'
      };
    }
    const initialState = initialStates[0];

    // Build transition table: Map(fromId -> Map(symbol -> toId))
    const delta = new Map();
    states.forEach(s => delta.set(s.id, new Map()));

    const alphabetSet = new Set();
    let hasNonDeterminism = false;
    let nonDetDetails = null;

    for (const tr of transitions) {
      if (!stateMap.has(tr.from) || !stateMap.has(tr.to)) continue;
      const symbols = stringsOf(tr.label);
      const fromMap = delta.get(tr.from);

      for (const sym of symbols) {
        alphabetSet.add(sym);
        if (fromMap.has(sym) && fromMap.get(sym) !== tr.to) {
          hasNonDeterminism = true;
          nonDetDetails = {
            state: stateMap.get(tr.from)._label,
            symbol: sym,
            targets: [stateMap.get(fromMap.get(sym))._label, stateMap.get(tr.to)._label]
          };
          break;
        }
        fromMap.set(sym, tr.to);
      }
      if (hasNonDeterminism) break;
    }

    if (hasNonDeterminism) {
      return {
        success: false,
        error: 'non-deterministic',
        message: `El autómata no es determinista: desde ${nonDetDetails.state} con entrada "${nonDetDetails.symbol}" va a [${nonDetDetails.targets.join(', ')}]. La minimización requiere un autómata determinista.`,
        details: nonDetDetails
      };
    }

    const declaredAlphabet = project && Array.isArray(project.alphabet)
      ? normalizeAlphabet(project.alphabet).symbols
      : [];
    const alphabet = declaredAlphabet.length ? declaredAlphabet : sortSymbols(Array.from(alphabetSet));

    // 1. Reachability analysis (BFS from initialState)
    const reachableSet = new Set();
    const queue = [initialState.id];
    reachableSet.add(initialState.id);

    while (queue.length > 0) {
      const currId = queue.shift();
      const currTrans = delta.get(currId);
      if (currTrans) {
        for (const targetId of currTrans.values()) {
          if (!reachableSet.has(targetId)) {
            reachableSet.add(targetId);
            queue.push(targetId);
          }
        }
      }
    }

    const reachableStates = states.filter(s => reachableSet.has(s.id));
    const unreachableStates = states.filter(s => !reachableSet.has(s.id));

    // 2. Initial Partition P0: Group by output λ
    // Map(output -> Array of stateId)
    const p0Groups = new Map();
    reachableStates.forEach(s => {
      const out = String(s.output !== undefined && s.output !== null ? s.output : '');
      if (!p0Groups.has(out)) p0Groups.set(out, []);
      p0Groups.get(out).push(s.id);
    });

    let currentPartition = Array.from(p0Groups.values()).map((block, idx) => ({
      id: `B${idx + 1}`,
      stateIds: block.sort((a, b) => (stateMap.get(a)?._label || a).localeCompare(stateMap.get(b)?._label || b))
    }));

    const partitionTrace = [];

    // Helper: find block index for a state in partition
    function getBlockIndex(stateId, partition) {
      for (let i = 0; i < partition.length; i++) {
        if (partition[i].stateIds.includes(stateId)) return i;
      }
      return -1;
    }

    // Helper to format block info for trace
    function recordPartition(stepNum, name, partition, note) {
      partitionTrace.push({
        step: stepNum,
        name,
        blocks: partition.map((b, idx) => ({
          id: `B${idx + 1}`,
          states: b.stateIds.map(id => stateMap.get(id)?._label || id),
          stateIds: [...b.stateIds],
          output: stateMap.get(b.stateIds[0])?.output ?? ''
        })),
        note
      });
    }

    recordPartition(0, 'P₀ (Salidas λ)', currentPartition, 'Partición inicial por salida equivalente');

    // 3. Iterative Partition Refinement
    let stepCount = 0;
    const maxSteps = reachableStates.length + 2;

    while (stepCount < maxSteps) {
      stepCount++;
      const nextBlocks = [];

      for (const block of currentPartition) {
        if (block.stateIds.length <= 1) {
          nextBlocks.push(block.stateIds);
          continue;
        }

        // Subdivide block by signature on alphabet
        const subGroups = new Map();

        for (const stId of block.stateIds) {
          const transMap = delta.get(stId);
          // Signature: target block index for each symbol in alphabet
          const sigParts = alphabet.map(sym => {
            const dest = transMap ? transMap.get(sym) : null;
            return dest ? getBlockIndex(dest, currentPartition) : 'none';
          });
          const sigKey = sigParts.join('|');

          if (!subGroups.has(sigKey)) subGroups.set(sigKey, []);
          subGroups.get(sigKey).push(stId);
        }

        for (const subList of subGroups.values()) {
          nextBlocks.push(subList);
        }
      }

      const nextPartition = nextBlocks.map((b, idx) => ({
        id: `B${idx + 1}`,
        stateIds: b.sort((a, b) => (stateMap.get(a)?._label || a).localeCompare(stateMap.get(b)?._label || b))
      }));

      // Sort partition blocks by first state label for consistency
      nextPartition.sort((a, b) => {
        const la = stateMap.get(a.stateIds[0])?._label || '';
        const lb = stateMap.get(b.stateIds[0])?._label || '';
        return la.localeCompare(lb);
      });

      const isStable = nextPartition.length === currentPartition.length &&
        nextPartition.every((nb, idx) => {
          const cb = currentPartition[idx];
          return cb && nb.stateIds.length === cb.stateIds.length &&
            nb.stateIds.every((id, i) => id === cb.stateIds[i]);
        });

      recordPartition(
        stepCount,
        `P${stepCount}`,
        nextPartition,
        isStable ? 'Punto fijo alcanzado: ningún bloque se divide más' : `Refinamiento con transiciones bajo Σ = {${alphabet.join(', ')}}`
      );

      currentPartition = nextPartition;
      if (isStable) break;
    }

    // 4. Equivalent classes
    const equivalentClasses = currentPartition.map((block, idx) => {
      const members = block.stateIds.map(id => stateMap.get(id));
      const hasInitial = block.stateIds.includes(initialState.id);
      return {
        blockId: `B${idx + 1}`,
        isInitial: hasInitial,
        stateIds: block.stateIds,
        stateLabels: members.map(m => m._label),
        output: members[0].output ?? '0',
        representativeId: hasInitial ? initialState.id : block.stateIds[0],
        mergedCount: block.stateIds.length
      };
    });

    // 5. Construct Quotient Moore Machine
    const quotientStates = equivalentClasses.map((cls, idx) => {
      const rep = stateMap.get(cls.representativeId);
      const members = cls.stateIds.map(id => stateMap.get(id));

      // Calculate centroid coordinates
      const avgX = Math.round(members.reduce((acc, m) => acc + (m.x || 200), 0) / members.length);
      const avgY = Math.round(members.reduce((acc, m) => acc + (m.y || 200), 0) / members.length);

      // Name: if single state, keep original; if merged, join with commas
      const name = members.length === 1 ? rep.name : members.map(m => m.name).join('/');
      const isFinal = members.some(m => !!m.isFinal);

      return {
        id: `min_${cls.blockId.toLowerCase()}`,
        name,
        output: cls.output,
        x: avgX,
        y: avgY,
        r: rep.r || 38,
        format: rep.format || 'split',
        isInitial: cls.isInitial,
        initialDir: rep.initialDir || 'left',
        isFinal,
        fill: rep.fill || '#FFFFFF',
        stroke: rep.stroke || '#1E293B',
        textColor: rep.textColor || '#0F172A',
        _originalIds: cls.stateIds
      };
    });

    const stateToQuotientId = new Map();
    equivalentClasses.forEach((cls, idx) => {
      const qState = quotientStates[idx];
      cls.stateIds.forEach(stId => {
        stateToQuotientId.set(stId, qState.id);
      });
    });

    // Group quotient transitions: Map(fromQId_toQId -> Set of symbols)
    const quotientTransMap = new Map();

    equivalentClasses.forEach(cls => {
      const fromQId = stateToQuotientId.get(cls.representativeId);
      const repTrans = delta.get(cls.representativeId);

      if (repTrans) {
        for (const [sym, destId] of repTrans.entries()) {
          const toQId = stateToQuotientId.get(destId);
          if (!toQId) continue;
          const key = `${fromQId}__${toQId}`;
          if (!quotientTransMap.has(key)) {
            quotientTransMap.set(key, { from: fromQId, to: toQId, symbols: new Set() });
          }
          quotientTransMap.get(key).symbols.add(sym);
        }
      }
    });

    const quotientTransitions = Array.from(quotientTransMap.values()).map((item, idx) => {
      const sortedSymbols = Array.from(item.symbols).sort();
      const isLoop = item.from === item.to;
      return {
        id: `min_tr_${idx + 1}`,
        from: item.from,
        to: item.to,
        label: sortedSymbols.join(', '),
        cxOffset: 0,
        cyOffset: isLoop ? 0 : -20,
        loopAngle: -Math.PI / 2,
        loopDist: 96,
        labelDx: 0,
        labelDy: 0,
        labelSize: 13.5,
        color: '#1E293B',
        strokeWidth: 2.5,
        dashed: false
      };
    });

    const isAlreadyMinimal = reachableStates.length === equivalentClasses.length && unreachableStates.length === 0;

    return {
      success: true,
      alphabet,
      stats: {
        originalCount: states.length,
        reachableCount: reachableStates.length,
        unreachableCount: unreachableStates.length,
        minimizedCount: quotientStates.length,
        reducedCount: states.length - quotientStates.length,
        isAlreadyMinimal
      },
      unreachableStates: unreachableStates.map(s => ({ id: s.id, name: s._label, output: s.output })),
      partitionTrace,
      equivalentClasses,
      quotientMachine: {
        states: quotientStates,
        transitions: quotientTransitions,
        annotations: [],
        savedViews: []
      }
    };
  }

  return {
    minimizeMoore
  };
});
