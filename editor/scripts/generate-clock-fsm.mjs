import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validateMoore } = require('../js/core/validator.js');
const { simulateMoore } = require('../js/core/simulator.js');
const { APP_VERSION, SCHEMA_VERSION } = require('../js/core/schema.js');

let transitionCounter = 0;
const transitions = [];
const states = [];

function toBin(num, bits) {
  return Number(num).toString(2).padStart(bits, '0');
}

function addState({ id, name, output, x, y, isInitial = false, isFinal = false, color = '#3B82F6', note = '' }) {
  const st = {
    id,
    name,
    output: String(output),
    x: Math.round(x),
    y: Math.round(y),
    radius: 32,
    isInitial: !!isInitial,
    isFinal: !!isFinal,
    color,
    note
  };
  states.push(st);
  return st;
}

function addTransition(from, to, label, options = {}) {
  const isLoop = from === to;
  const isError = to === 's_error';
  const isPortal = options.isPortal !== undefined ? options.isPortal : isError;
  const isDashed = options.dashed !== undefined ? options.dashed : (isLoop || isError);
  const defaultColor = isError ? '#EF4444' : (isLoop ? '#94A3B8' : '#334155');
  
  transitions.push({
    id: `t_${++transitionCounter}`,
    from,
    to,
    label: Array.isArray(label) ? label.join(', ') : String(label),
    labelDx: options.labelDx !== undefined ? options.labelDx : 0,
    labelDy: options.labelDy !== undefined ? options.labelDy : (isLoop ? 0 : -10),
    labelSize: options.labelSize || (isLoop ? 11 : 12),
    color: options.color || defaultColor,
    strokeWidth: options.strokeWidth || (isError ? 1.6 : (isLoop ? 1.5 : 2.2)),
    dashed: isDashed,
    isPortal,
    portalAngle: options.portalAngle !== undefined ? options.portalAngle : (isError ? Math.PI / 2 : null),
    loopAngle: options.loopAngle !== undefined ? options.loopAngle : -Math.PI / 2,
    loopDist: options.loopDist || 95,
    cxOffset: options.cxOffset || 0,
    cyOffset: options.cyOffset || 0
  });
}

// -------------------------------------------------------------
// COLUMNS CONFIGURATION
// -------------------------------------------------------------
const X_INIT = 150;
const X_ERROR = 370;
const X_ME_DEC = 600;
const X_ME_UNI = 1060;
const X_D_DEC = 1540;
const X_D_UNI = 2000;
const X_H_DEC = 2460;
const X_H_UNI = 2920;
const X_MI_DEC = 3380;
const X_MI_UNI = 3840;

const Y_START = 220;
const Y_STEP = 180;

// Paleta semántica
const COLOR_START = '#10B981';     // Esmeralda (inicio)
const COLOR_ERROR = '#EF4444';     // Rojo (estado ERROR)
const COLOR_FEB = '#D97706';       // Ámbar fuerte (Febrero / rama 28 días)
const COLOR_30D = '#0284C7';       // Celeste (meses 30 días)
const COLOR_31D = '#4F46E5';       // Índigo (meses 31 días)
const COLOR_COMM_0X = '#059669';   // Verde esmeralda (días decenas 0x)
const COLOR_COMM_1X = '#2563EB';   // Azul (días decenas 1x)
const COLOR_COMM_2X = '#7C3AED';   // Violeta (días decenas 2x)
const COLOR_DAY_UNI = '#0D9488';   // Teal (días unidades)
const COLOR_HOUR_DEC = '#2563EB';  // Azul (horas decenas)
const COLOR_HOUR_20 = '#EA580C';   // Naranja (hora 20-23 con tope)
const COLOR_MIN_DEC = '#7C3AED';   // Violeta (minutos decenas)
const COLOR_MIN_UNI = '#DB2777';   // Magenta (minutos unidades)
const COLOR_ERR_EDGE = '#F43F5E';  // Rosa/Rojo para flechas hacia ERROR

// -------------------------------------------------------------
// STAGE 0: Initial
// -------------------------------------------------------------
addState({ id: 's_init', name: 'INIT', output: toBin(0, 1), x: X_INIT, y: 1100, isInitial: true, color: COLOR_START });
addTransition('s_init', 's_eme0x', '0', { color: '#4F46E5', labelDx: -60 });
addTransition('s_init', 's_eme1x', '1', { color: '#4F46E5', labelDx: -60 });
addTransition('s_init', 's_error', ['2', '3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, labelDx: 0 });

// -------------------------------------------------------------
// ESTADO ERROR: ante cualquier entrada inválida
// Salida: '1' (código de error)
// Transiciones: '0' -> EMe0x, '1' -> EMe1x, '2..9' -> lazo en ERROR
// -------------------------------------------------------------
addState({
  id: 's_error',
  name: 'ERROR',
  output: toBin(1, 1),
  x: X_ERROR,
  y: 1100,
  color: COLOR_ERROR,
  note: 'Error de trama: espera 0 o 1 para reiniciar mes'
});
addTransition('s_error', 's_eme0x', '0', { color: '#4F46E5', labelDx: -40, cyOffset: -30 });
addTransition('s_error', 's_eme1x', '1', { color: '#4F46E5', labelDx: -40, cyOffset: 30 });
addTransition('s_error', 's_error', ['2', '3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERROR, loopAngle: -Math.PI / 2 });

// -------------------------------------------------------------
// STAGE 1: Mes decenas (1 bit: '0', '1')
// -------------------------------------------------------------
addState({ id: 's_eme0x', name: 'EMe0x', output: toBin(0, 1), x: X_ME_DEC, y: 650, color: '#4F46E5' });
addState({ id: 's_eme1x', name: 'EMe1x', output: toBin(1, 1), x: X_ME_DEC, y: 1550, color: '#4F46E5' });

// Mes 00 inválido -> ERROR
addTransition('s_eme0x', 's_error', '0', { color: COLOR_ERR_EDGE, cyOffset: 40 });
// Meses 13..19 inválidos -> ERROR
addTransition('s_eme1x', 's_error', ['3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: -40 });

// -------------------------------------------------------------
// STAGE 2: Mes unidades (4 bits: '0000'..'1001')
// Agrupación por salida (desde EMe0x / EMe1x con labelDx cercano a la salida)
// -------------------------------------------------------------
const m0xConfigs = [
  { id: 's_emex1', name: 'EMex1', num: 1, type: 31, digit: '1', color: COLOR_31D, note: 'Enero (31d)' },
  { id: 's_emex2', name: 'EMex2', num: 2, type: 28, digit: '2', color: COLOR_FEB, note: 'Febrero (28d)' },
  { id: 's_emex3', name: 'EMex3', num: 3, type: 31, digit: '3', color: COLOR_31D, note: 'Marzo (31d)' },
  { id: 's_emex4', name: 'EMex4', num: 4, type: 30, digit: '4', color: COLOR_30D, note: 'Abril (30d)' },
  { id: 's_emex5', name: 'EMex5', num: 5, type: 31, digit: '5', color: COLOR_31D, note: 'Mayo (31d)' },
  { id: 's_emex6', name: 'EMex6', num: 6, type: 30, digit: '6', color: COLOR_30D, note: 'Junio (30d)' },
  { id: 's_emex7', name: 'EMex7', num: 7, type: 31, digit: '7', color: COLOR_31D, note: 'Julio (31d)' },
  { id: 's_emex8', name: 'EMex8', num: 8, type: 31, digit: '8', color: COLOR_31D, note: 'Agosto (31d)' },
  { id: 's_emex9', name: 'EMex9', num: 9, type: 30, digit: '9', color: COLOR_30D, note: 'Septiembre (30d)' },
];

m0xConfigs.forEach((m, idx) => {
  const yPos = Y_START + idx * Y_STEP;
  addState({ id: m.id, name: m.name, output: toBin(m.num, 4), x: X_ME_UNI, y: yPos, color: m.color, note: m.note });
  addTransition('s_eme0x', m.id, m.digit, { color: m.color, labelDx: -100 });
});

const m1xConfigs = [
  { id: 's_eme10', name: 'EMe10', num: 0, type: 31, digit: '0', color: COLOR_31D, note: 'Octubre (31d)' },
  { id: 's_eme11', name: 'EMe11', num: 1, type: 30, digit: '1', color: COLOR_30D, note: 'Noviembre (30d)' },
  { id: 's_eme12', name: 'EMe12', num: 2, type: 31, digit: '2', color: COLOR_31D, note: 'Diciembre (31d)' },
];

m1xConfigs.forEach((m, idx) => {
  const yPos = Y_START + (9 + idx) * Y_STEP;
  addState({ id: m.id, name: m.name, output: toBin(m.num, 4), x: X_ME_UNI, y: yPos, color: m.color, note: m.note });
  addTransition('s_eme1x', m.id, m.digit, { color: m.color, labelDx: -100 });
});

// -------------------------------------------------------------
// STAGE 3: Día decenas (2 bits: '00', '01', '10', '11')
// -------------------------------------------------------------
const dDecConfigs = [
  { id: 's_ed0x', name: 'ED0x', num: 0, color: COLOR_COMM_0X, y: Y_START + 1 * Y_STEP, note: 'Días 01-09' },
  { id: 's_ed1x', name: 'ED1x', num: 1, color: COLOR_COMM_1X, y: Y_START + 3 * Y_STEP, note: 'Días 10-19' },
  { id: 's_ed2x', name: 'ED2x', num: 2, color: COLOR_COMM_2X, y: Y_START + 5 * Y_STEP, note: 'Días 20-29' },
  { id: 's_ed28', name: 'ED28', num: 2, color: COLOR_FEB, y: Y_START + 7 * Y_STEP, note: 'Feb (hasta 28)' },
  { id: 's_ed30', name: 'ED30', num: 3, color: COLOR_30D, y: Y_START + 9 * Y_STEP, note: 'Meses 30d (solo 30)' },
  { id: 's_ed3x', name: 'ED3x', num: 3, color: COLOR_31D, y: Y_START + 11 * Y_STEP, note: 'Meses 31d (30-31)' },
];

dDecConfigs.forEach(d => {
  addState({ id: d.id, name: d.name, output: toBin(d.num, 2), x: X_D_DEC, y: d.y, color: d.color, note: d.note });
});

// Connect Meses Unidades to Día Decenas (Agrupación por llegada: labelDx hacia el nodo de destino)
const allMonthUnits = [...m0xConfigs, ...m1xConfigs];
allMonthUnits.forEach(m => {
  if (m.type === 28) {
    addTransition(m.id, 's_ed0x', '0', { color: COLOR_COMM_0X, labelDx: 80 });
    addTransition(m.id, 's_ed1x', '1', { color: COLOR_COMM_1X, labelDx: 80 });
    addTransition(m.id, 's_ed28', '2', { color: COLOR_FEB, strokeWidth: 2.8, labelDx: 80 });
    addTransition(m.id, 's_error', ['3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 120 });
  } else if (m.type === 30) {
    addTransition(m.id, 's_ed0x', '0', { color: COLOR_COMM_0X, labelDx: 80 });
    addTransition(m.id, 's_ed1x', '1', { color: COLOR_COMM_1X, labelDx: 80 });
    addTransition(m.id, 's_ed2x', '2', { color: COLOR_COMM_2X, labelDx: 80 });
    addTransition(m.id, 's_ed30', '3', { color: COLOR_30D, strokeWidth: 2.8, labelDx: 80 });
    addTransition(m.id, 's_error', ['4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 120 });
  } else {
    // 31 days
    addTransition(m.id, 's_ed0x', '0', { color: COLOR_COMM_0X, labelDx: 80 });
    addTransition(m.id, 's_ed1x', '1', { color: COLOR_COMM_1X, labelDx: 80 });
    addTransition(m.id, 's_ed2x', '2', { color: COLOR_COMM_2X, labelDx: 80 });
    addTransition(m.id, 's_ed3x', '3', { color: COLOR_31D, strokeWidth: 2.8, labelDx: 80 });
    addTransition(m.id, 's_error', ['4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 120 });
  }
});

// -------------------------------------------------------------
// STAGE 4: Día unidades (4 bits: '0000'..'1001')
// -------------------------------------------------------------
for (let i = 0; i <= 9; i++) {
  addState({
    id: `s_edx${i}`,
    name: `EDx${i}`,
    output: toBin(i, 4),
    x: X_D_UNI,
    y: Y_START + (i + 1) * Y_STEP,
    color: COLOR_DAY_UNI
  });
}

// Connect Día Decenas -> Día Unidades (Agrupación por salida desde cada ED: labelDx cerca de la salida)
addTransition('s_ed0x', 's_error', '0', { color: COLOR_ERR_EDGE, cyOffset: 120 });
for (let i = 1; i <= 9; i++) {
  addTransition('s_ed0x', `s_edx${i}`, String(i), { color: COLOR_COMM_0X, labelDx: -100 });
}

for (let i = 0; i <= 9; i++) {
  addTransition('s_ed1x', `s_edx${i}`, String(i), { color: COLOR_COMM_1X, labelDx: -100 });
}

for (let i = 0; i <= 9; i++) {
  addTransition('s_ed2x', `s_edx${i}`, String(i), { color: COLOR_COMM_2X, labelDx: -100 });
}

for (let i = 0; i <= 8; i++) {
  addTransition('s_ed28', `s_edx${i}`, String(i), { color: COLOR_FEB, labelDx: -100 });
}
addTransition('s_ed28', 's_error', '9', { color: COLOR_ERR_EDGE, cyOffset: 120 });

addTransition('s_ed30', 's_edx0', '0', { color: COLOR_30D, labelDx: -100 });
addTransition('s_ed30', 's_error', ['1', '2', '3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 120 });

addTransition('s_ed3x', 's_edx0', '0', { color: COLOR_31D, labelDx: -100 });
addTransition('s_ed3x', 's_edx1', '1', { color: COLOR_31D, labelDx: -100 });
addTransition('s_ed3x', 's_error', ['2', '3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 120 });

// -------------------------------------------------------------
// STAGE 5: Hora decenas (2 bits: '00', '01', '10')
// Agrupación por llegada: como todos los EDx convergen en EH0x, EH1x, EH2x,
// colocamos la etiqueta cerca de la LLEGADA (labelDx: +100).
// -------------------------------------------------------------
addState({ id: 's_eh0x', name: 'EH0x', output: toBin(0, 2), x: X_H_DEC, y: Y_START + 2 * Y_STEP, color: COLOR_HOUR_DEC });
addState({ id: 's_eh1x', name: 'EH1x', output: toBin(1, 2), x: X_H_DEC, y: Y_START + 5 * Y_STEP, color: COLOR_HOUR_DEC });
addState({ id: 's_eh2x', name: 'EH2x', output: toBin(2, 2), x: X_H_DEC, y: Y_START + 8 * Y_STEP, color: COLOR_HOUR_20, note: 'Hora 20-23' });

// Connect all EDx0..EDx9 to Hora Decenas
for (let i = 0; i <= 9; i++) {
  addTransition(`s_edx${i}`, 's_eh0x', '0', { color: COLOR_HOUR_DEC, labelDx: 110 });
  addTransition(`s_edx${i}`, 's_eh1x', '1', { color: COLOR_HOUR_DEC, labelDx: 110 });
  addTransition(`s_edx${i}`, 's_eh2x', '2', { color: COLOR_HOUR_20, labelDx: 110 });
  addTransition(`s_edx${i}`, 's_error', ['3', '4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 140 });
}

// -------------------------------------------------------------
// STAGE 6: Hora unidades (4 bits: '0000'..'1001')
// Agrupación por salida: salen desde EH0x / EH1x / EH2x hacia las unidades (labelDx: -100)
// -------------------------------------------------------------
for (let i = 0; i <= 9; i++) {
  addState({
    id: `s_ehx${i}`,
    name: `EHx${i}`,
    output: toBin(i, 4),
    x: X_H_UNI,
    y: Y_START + (i + 1) * Y_STEP,
    color: '#EA580C'
  });
}

for (let i = 0; i <= 9; i++) {
  addTransition('s_eh0x', `s_ehx${i}`, String(i), { color: COLOR_HOUR_DEC, labelDx: -100 });
}
for (let i = 0; i <= 9; i++) {
  addTransition('s_eh1x', `s_ehx${i}`, String(i), { color: COLOR_HOUR_DEC, labelDx: -100 });
}
for (let i = 0; i <= 3; i++) {
  addTransition('s_eh2x', `s_ehx${i}`, String(i), { color: COLOR_HOUR_20, labelDx: -100 });
}
addTransition('s_eh2x', 's_error', ['4', '5', '6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 140 });

// -------------------------------------------------------------
// STAGE 7: Minuto decenas (3 bits: '000'..'101')
// Agrupación por llegada: los EHx convergen hacia EMi0x..5x (labelDx: +100)
// -------------------------------------------------------------
for (let i = 0; i <= 5; i++) {
  addState({
    id: `s_emi${i}x`,
    name: `EMi${i}x`,
    output: toBin(i, 3),
    x: X_MI_DEC,
    y: Y_START + (i + 3) * Y_STEP,
    color: COLOR_MIN_DEC
  });
}

for (let i = 0; i <= 9; i++) {
  for (let m = 0; m <= 5; m++) {
    addTransition(`s_ehx${i}`, `s_emi${m}x`, String(m), { color: COLOR_MIN_DEC, labelDx: 110 });
  }
  addTransition(`s_ehx${i}`, 's_error', ['6', '7', '8', '9'], { color: COLOR_ERR_EDGE, cyOffset: 160 });
}

// -------------------------------------------------------------
// STAGE 8: Minuto unidades (4 bits: '0000'..'1001') - Salida final
// Agrupación por salida: salen desde cada EMi0x..5x hacia las 10 unidades (labelDx: -100)
// -------------------------------------------------------------
for (let i = 0; i <= 9; i++) {
  addState({
    id: `s_emix${i}`,
    name: `EMix${i}`,
    output: toBin(i, 4),
    x: X_MI_UNI,
    y: Y_START + (i + 1) * Y_STEP,
    color: COLOR_MIN_UNI,
    isFinal: true
  });
}

for (let m = 0; m <= 5; m++) {
  for (let u = 0; u <= 9; u++) {
    addTransition(`s_emi${m}x`, `s_emix${u}`, String(u), { color: COLOR_MIN_UNI, labelDx: -100 });
  }
}

// Lazo de reloj completado en estados finales
for (let u = 0; u <= 9; u++) {
  addTransition(`s_emix${u}`, `s_emix${u}`, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], {
    color: COLOR_START,
    dashed: true,
    loopAngle: u >= 5 ? Math.PI / 2 : -Math.PI / 2
  });
}

// -------------------------------------------------------------
// STICKY NOTES (Y = -280 y Y = -180)
// -------------------------------------------------------------
const Y_STICKY_MAIN = -280;
const Y_STICKY_COLS = -180;

const annotations = [
  {
    id: 'ann_main',
    text: 'Configurador de Reloj y Calendario (MM DD HH mm) — MEF de Moore\nEntradas inválidas abortan hacia ERROR (reinicia en decenas de mes). Salidas binarias homogéneas por columna.',
    x: X_INIT,
    y: Y_STICKY_MAIN,
    fontSize: 20,
    stroke: '#0F172A',
    fill: '#FEF3C7'
  },
  {
    id: 'ann_c0',
    text: 'Inicio\nλ (1b): 0',
    x: X_INIT - 35,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#065F46',
    fill: '#D1FAE5'
  },
  {
    id: 'ann_c1',
    text: 'Mes Decena\nλ (1b): 0, 1',
    x: X_ME_DEC - 45,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#3730A3',
    fill: '#E0E7FF'
  },
  {
    id: 'ann_c2',
    text: 'Mes Unidad\nλ (4b): 0000..1001',
    x: X_ME_UNI - 55,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#5B21B6',
    fill: '#EDE9FE'
  },
  {
    id: 'ann_c3',
    text: 'Día Decena\nλ (2b): 00..11',
    x: X_D_DEC - 45,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#075985',
    fill: '#E0F2FE'
  },
  {
    id: 'ann_c4',
    text: 'Día Unidad\nλ (4b): 0000..1001',
    x: X_D_UNI - 55,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#115E59',
    fill: '#CCFBF1'
  },
  {
    id: 'ann_c5',
    text: 'Hora Decena\nλ (2b): 00..10',
    x: X_H_DEC - 45,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#1E40AF',
    fill: '#DBEAFE'
  },
  {
    id: 'ann_c6',
    text: 'Hora Unidad\nλ (4b): 0000..1001',
    x: X_H_UNI - 55,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#9A3412',
    fill: '#FFEDD5'
  },
  {
    id: 'ann_c7',
    text: 'Minuto Decena\nλ (3b): 000..101',
    x: X_MI_DEC - 50,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#86198F',
    fill: '#FCE7F3'
  },
  {
    id: 'ann_c8',
    text: 'Minuto Unidad (Salida)\nλ (4b): 0000..1001',
    x: X_MI_UNI - 65,
    y: Y_STICKY_COLS,
    fontSize: 13,
    stroke: '#9D174D',
    fill: '#FCE7F3'
  }
];

const project = {
  app: 'MooreStudio',
  format: 'moorestudio-project',
  schemaVersion: SCHEMA_VERSION || 1,
  version: APP_VERSION || '2.4.0',
  name: 'Configurador de Reloj (MM-DD-HH-mm)',
  states,
  transitions,
  annotations,
  savedViews: []
};

// Validate
const val = validateMoore(project);
console.log('Validation errors:', val.errors.length, 'warnings:', val.warnings.length);
if (val.errors.length) {
  console.error('Validation errors:', val.errors);
  process.exit(1);
}

// Simulate test case 1: Valid sequence "02282359"
const sim1 = simulateMoore(project, '02282359');
console.log('Sim 02282359:', sim1.ok ? 'OK' : 'FAIL', 'states:', sim1.stateNames);

// Simulate test case 2: Invalid hour "0228 27" -> 7 triggers ERROR!
const sim2 = simulateMoore(project, '022827');
console.log('Sim 022827 (invalid hour 27):', sim2.ok ? 'OK' : 'FAIL', 'last state:', sim2.stateNames[sim2.stateNames.length - 1]);

// Simulate test case 3: From ERROR, entering "02" starts new month 02
const sim3 = simulateMoore(project, '02282702');
console.log('Sim recovering from ERROR with "02":', sim3.ok ? 'OK' : 'FAIL', 'last state:', sim3.stateNames[sim3.stateNames.length - 1]);

const outputPath = 'reloj_moore.moore.json';
writeFileSync(outputPath, JSON.stringify(project, null, 2), 'utf-8');
console.log(`Successfully generated updated ${outputPath} with ERROR state (${states.length} states, ${transitions.length} transitions).`);
