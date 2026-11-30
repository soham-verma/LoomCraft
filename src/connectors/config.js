/**
 * Connector type definitions: pin count, rows, shape, and default labels.
 * Pin positions are in "connector space": row index and column index.
 * shape: 'dsub' (trapezoid), 'singleRow' (rounded rect), 'circular', 'jack35mm', etc.
 * Custom user-defined types live in registry.js and merge with this catalog at runtime.
 */

export function pinLabels(n) {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, `Pin ${i + 1}`]))
}

/* ------------------------------------------------------------------------ */
/* Standard wire colour codes                                                */
/* ------------------------------------------------------------------------ */

/** Wire colours, tuned to read on the dark canvas. */
const WIRE = {
  red: '#d62828',
  black: '#1c1c1c',
  white: '#f2f2f2',
  orange: '#f28c28',
  green: '#2e9e4f',
  blue: '#2f6fd6',
  brown: '#8b5a2b',
  grey: '#9aa0a6',
}

const wire = (colorName, color, stripe) => (stripe ? { colorName, color, stripe } : { colorName, color })
const RED = wire('RED', WIRE.red)
const BLACK = wire('BLACK', WIRE.black)
const WHITE = wire('WHITE', WIRE.white)

/** DC power pair: pin 1 positive (red), pin 2 negative (black). */
const POWER_PAIR = { 1: RED, 2: BLACK }

/** Grey ribbon cable with the red edge stripe marking pin 1. */
function ribbonPins(n) {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, i === 0 ? wire('RED (stripe)', WIRE.red) : wire('GREY', WIRE.grey)]))
}

/** Pixhawk-style JST GH (DS-009): pin 1 is +5 V (red), the last pin is GND (black). */
function ghLabels(n) {
  return { ...pinLabels(n), 1: '+5V', [n]: 'GND' }
}
function ghPins(n) {
  return { 1: RED, [n]: BLACK }
}

function idcType(n) {
  const half = n / 2
  return {
    id: `IDC_${n}`,
    name: `IDC / ribbon (${n}-pin)`,
    shape: 'singleRow',
    layout: 'grid',
    stagger: false,
    numbering: 'column',
    polarized: true,
    rows: [half, half],
    totalPins: n,
    defaultLabels: pinLabels(n),
    defaultPins: ribbonPins(n),
  }
}

/** Molex Micro-Fit 3.0 dual row: row 1 = pins 1…n (latch side), row 2 = n+1…2n. */
function molexDualType(cols) {
  const pins = cols * 2
  return {
    id: `MOLEX_MICROFIT_2X${cols}`,
    name: `Molex Micro-Fit 3.0 dual row 2×${cols} (${pins}-pin)`,
    shape: 'singleRow',
    layout: 'grid',
    stagger: false,
    numbering: 'row',
    polarized: true,
    rows: [cols, cols],
    totalPins: pins,
    defaultLabels: pinLabels(pins),
  }
}

function header2Type(pins) {
  const cols = pins / 2
  return {
    id: `HEADER_2X${cols}`,
    name: `Pin header 2×${cols} (${pins}-pin)`,
    shape: 'singleRow',
    layout: 'grid',
    stagger: false,
    numbering: 'column',
    polarized: true,
    rows: [cols, cols],
    totalPins: pins,
    defaultLabels: pinLabels(pins),
    // Usually mated with grey ribbon cable: red edge stripe on pin 1.
    defaultPins: ribbonPins(pins),
  }
}

export const CONNECTOR_TYPES = {
  DB25: {
    id: 'DB25',
    name: 'DB-25',
    shape: 'dsub',
    rows: [13, 12],
    totalPins: 25,
    defaultLabels: {
      1: 'Frame GND',
      2: 'TX',
      3: 'RX',
      4: 'RTS',
      5: 'CTS',
      6: 'DSR',
      7: 'Signal GND',
      8: 'CD',
      9: '+Tx',
      10: '-Tx',
      11: 'Unassigned',
      12: 'Secondary CD',
      13: 'Secondary CTS',
      14: 'Secondary TX',
      15: 'Tx Clk',
      16: 'Secondary RX',
      17: 'RC Clk',
      18: 'Unassigned',
      19: 'Secondary RTS',
      20: 'DTR',
      21: 'Signal Quality',
      22: 'RI',
      23: 'Data Rate',
      24: 'Ext Clk',
      25: 'Unassigned',
    },
  },
  DB25_HYP: {
    id: 'DB25_HYP',
    name: 'DB-25 Hyp',
    shape: 'dsub',
    rows: [13, 12],
    totalPins: 25,
    defaultLabels: {
      1: 'Headphone audio (speaker output)',
      2: 'Audio output ground',
      3: 'CAN-H',
      4: 'CAN-L',
      5: 'RS-232 RX 1',
      6: 'RS-232 TX 1',
      7: 'RS-232 RX 2',
      8: 'RS-232 TX 2',
      9: 'Audio input ground',
      10: 'Pilot microphone',
      11: 'Audio input ground',
      12: 'Passenger microphone',
      13: 'Audio input ground',
      14: 'PTT Pilot',
      15: 'PTT / Intercom switch ground',
      16: 'PTT Passenger',
      17: 'Intercom switch / RX audio playback',
      18: 'TX Interlock',
      19: 'Auxiliary audio ground',
      20: 'Auxiliary audio input',
      21: 'Programming pin',
      22: 'Power supply ground',
      23: 'Power supply ground',
      24: '+12 V to +28 V DC supply',
      25: '+12 V to +28 V DC supply',
    },
  },
  DB9: {
    id: 'DB9',
    name: 'DB-9 (DE-9)',
    shape: 'dsub',
    rows: [5, 4],
    totalPins: 9,
    defaultLabels: {
      1: 'CD',
      2: 'RX',
      3: 'TX',
      4: 'DTR',
      5: 'Signal GND',
      6: 'DSR',
      7: 'RTS',
      8: 'CTS',
      9: 'RI',
    },
  },
  RS232: {
    id: 'RS232',
    name: 'RS-232 (9-pin)',
    shape: 'dsub',
    rows: [5, 4],
    totalPins: 9,
    defaultLabels: {
      1: 'CD',
      2: 'RX',
      3: 'TX',
      4: 'DTR',
      5: 'Signal GND',
      6: 'DSR',
      7: 'RTS',
      8: 'CTS',
      9: 'RI',
    },
  },
  JACK_35MM_2: {
    id: 'JACK_35MM_2',
    name: '3.5mm jack (2-pin)',
    shape: 'jack35mm',
    rows: [2],
    totalPins: 2,
    // Mono TS.
    defaultPins: { 1: WHITE, 2: BLACK },
    defaultLabels: { 1: 'Signal (Tip)', 2: 'GND (Sleeve)' },
  },
  JACK_35MM_3: {
    id: 'JACK_35MM_3',
    name: '3.5mm jack (3-pin TRS)',
    shape: 'jack35mm',
    rows: [3],
    totalPins: 3,
    // Stereo TRS: left white, right red (RCA convention), ground black.
    defaultPins: { 1: WHITE, 2: RED, 3: BLACK },
    defaultLabels: { 1: 'L (Tip)', 2: 'R (Ring)', 3: 'GND (Sleeve)' },
  },
  JACK_35MM_4: {
    id: 'JACK_35MM_4',
    name: '3.5mm jack (4-pin TRRS)',
    shape: 'jack35mm',
    rows: [4],
    totalPins: 4,
    // TRRS headset, CTIA / AHJ pinout (OMTP swaps Ring 2 and Sleeve). Mic has no standard colour.
    defaultPins: { 1: WHITE, 2: RED, 3: BLACK },
    defaultLabels: { 1: 'L (Tip)', 2: 'R (Ring 1)', 3: 'GND (Ring 2)', 4: 'Mic (Sleeve)' },
  },
  USB2: {
    id: 'USB2',
    name: 'USB 2.0 (4-pin)',
    shape: 'singleRow',
    rows: [4],
    totalPins: 4,
    // USB 2.0 cable colour code.
    defaultPins: { 1: RED, 2: WHITE, 3: wire('GREEN', WIRE.green), 4: BLACK },
    defaultLabels: { 1: 'VBUS (+5V)', 2: 'D−', 3: 'D+', 4: 'GND' },
  },
  POWER_3: {
    id: 'POWER_3',
    name: '3-pin power',
    shape: 'power3Triangle',
    layout: 'triangle',
    rows: [3],
    totalPins: 3,
    defaultPins: { 1: RED, 2: BLACK },
    defaultLabels: { 1: 'VCC', 2: 'GND', 3: 'Signal' },
  },
  JST_GH_2: {
    id: 'JST_GH_2',
    name: 'JST GH (2-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [2],
    totalPins: 2,
    // Battery / power lead: red positive, black negative.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+', 2: '−' },
  },
  JST_GH_3: {
    id: 'JST_GH_3',
    name: 'JST GH (3-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [3],
    totalPins: 3,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(3),
    defaultLabels: ghLabels(3),
  },
  JST_GH_4: {
    id: 'JST_GH_4',
    name: 'JST GH (4-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [4],
    totalPins: 4,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(4),
    defaultLabels: ghLabels(4),
  },
  JST_GH_5: {
    id: 'JST_GH_5',
    name: 'JST GH (5-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [5],
    totalPins: 5,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(5),
    defaultLabels: ghLabels(5),
  },
  JST_GH_6: {
    id: 'JST_GH_6',
    name: 'JST GH (6-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [6],
    totalPins: 6,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(6),
    defaultLabels: ghLabels(6),
  },
  JST_GH_8: {
    id: 'JST_GH_8',
    name: 'JST GH (8-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [8],
    totalPins: 8,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(8),
    defaultLabels: ghLabels(8),
  },
  JST_GH_10: {
    id: 'JST_GH_10',
    name: 'JST GH (10-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [10],
    totalPins: 10,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(10),
    defaultLabels: ghLabels(10),
  },
  JST_GH_12: {
    id: 'JST_GH_12',
    name: 'JST GH (12-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [12],
    totalPins: 12,
    // Pixhawk connector standard: pin 1 +5V, last pin GND.
    defaultPins: ghPins(12),
    defaultLabels: ghLabels(12),
  },
  JST_PH_2: {
    id: 'JST_PH_2',
    name: 'JST PH (2-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [2],
    totalPins: 2,
    // Battery / power lead: red positive, black negative.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+', 2: '−' },
  },
  JST_PH_3: {
    id: 'JST_PH_3',
    name: 'JST PH (3-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [3],
    totalPins: 3,
    defaultLabels: pinLabels(3),
  },
  JST_PH_4: {
    id: 'JST_PH_4',
    name: 'JST PH (4-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [4],
    totalPins: 4,
    defaultLabels: pinLabels(4),
  },
  JST_XH_2: {
    id: 'JST_XH_2',
    name: 'JST XH (2-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [2],
    totalPins: 2,
    // Battery / power lead: red positive, black negative.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+', 2: '−' },
  },
  JST_XH_3: {
    id: 'JST_XH_3',
    name: 'JST XH (3-pin, balance)',
    shape: 'singleRow',
    polarized: true,
    rows: [3],
    totalPins: 3,
    defaultLabels: pinLabels(3),
  },
  JST_XH_4: {
    id: 'JST_XH_4',
    name: 'JST XH (4-pin, balance)',
    shape: 'singleRow',
    polarized: true,
    rows: [4],
    totalPins: 4,
    defaultLabels: pinLabels(4),
  },
  MOLEX_MICROFIT_2: {
    id: 'MOLEX_MICROFIT_2',
    name: 'Molex Micro-Fit 3.0 (2-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [2],
    totalPins: 2,
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: 'VCC', 2: 'GND' },
  },
  MOLEX_MICROFIT_3: {
    id: 'MOLEX_MICROFIT_3',
    name: 'Molex Micro-Fit 3.0 (3-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [3],
    totalPins: 3,
    defaultLabels: pinLabels(3),
  },
  MOLEX_MICROFIT_4: {
    id: 'MOLEX_MICROFIT_4',
    name: 'Molex Micro-Fit 3.0 (4-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [4],
    totalPins: 4,
    defaultLabels: pinLabels(4),
  },
  MOLEX_MICROFIT_6: {
    id: 'MOLEX_MICROFIT_6',
    name: 'Molex Micro-Fit 3.0 (6-pin)',
    shape: 'singleRow',
    polarized: true,
    rows: [6],
    totalPins: 6,
    defaultLabels: pinLabels(6),
  },
  XT30: {
    id: 'XT30',
    name: 'XT30 bullet (2-pin)',
    shape: 'xtBullet',
    rows: [2],
    totalPins: 2,
    // Flat (square) end is positive / red, chamfered end negative / black.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+ (flat side)', 2: '− (chamfered side)' },
  },
  XT60: {
    id: 'XT60',
    name: 'XT60 bullet (2-pin)',
    shape: 'xtBullet',
    rows: [2],
    totalPins: 2,
    // Flat (square) end is positive / red, chamfered end negative / black.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+ (flat side)', 2: '− (chamfered side)' },
  },
  XT90: {
    id: 'XT90',
    name: 'XT90 bullet (2-pin)',
    shape: 'xtBullet',
    rows: [2],
    totalPins: 2,
    // Flat (square) end is positive / red, chamfered end negative / black.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+ (flat side)', 2: '− (chamfered side)' },
  },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [`MOLEX_MICROFIT_2X${n}`, molexDualType(n)])),
  DC_BARREL_21: {
    id: 'DC_BARREL_21',
    name: 'DC barrel jack (2.1mm)',
    shape: 'jack35mm',
    barrel: true,
    rows: [2],
    totalPins: 2,
    // Centre-positive, the usual convention for DC barrel plugs.
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: '+ Center', 2: '− Sleeve' },
  },
  RJ45: {
    id: 'RJ45',
    name: 'RJ45 (Ethernet, 8-pin)',
    shape: 'singleRow',
    rows: [8],
    totalPins: 8,
    // TIA-568B colour code (the common default; 568A swaps the orange and green pairs).
    defaultPins: {
      1: wire('WH/OR', WIRE.white, WIRE.orange),
      2: wire('ORANGE', WIRE.orange),
      3: wire('WH/GN', WIRE.white, WIRE.green),
      4: wire('BLUE', WIRE.blue),
      5: wire('WH/BL', WIRE.white, WIRE.blue),
      6: wire('GREEN', WIRE.green),
      7: wire('WH/BR', WIRE.white, WIRE.brown),
      8: wire('BROWN', WIRE.brown),
    },
    defaultLabels: {
      1: 'TX+ (BI_DA+)', 2: 'TX− (BI_DA−)', 3: 'RX+ (BI_DB+)', 4: 'BI_DC+ (Gigabit)',
      5: 'BI_DC− (Gigabit)', 6: 'RX− (BI_DB−)', 7: 'BI_DD+ (Gigabit)', 8: 'BI_DD− (Gigabit)',
    },
  },
  TERM_BLOCK_2: {
    id: 'TERM_BLOCK_2',
    name: 'Screw terminal block (2-pin)',
    shape: 'singleRow',
    rows: [2],
    totalPins: 2,
    defaultPins: POWER_PAIR,
    defaultLabels: { 1: 'VCC', 2: 'GND' },
  },
  TERM_BLOCK_3: {
    id: 'TERM_BLOCK_3',
    name: 'Screw terminal block (3-pin)',
    shape: 'singleRow',
    rows: [3],
    totalPins: 3,
    defaultLabels: pinLabels(3),
  },
  SERVO_3: {
    id: 'SERVO_3',
    name: 'Servo connector (3-pin, JR/Futaba)',
    shape: 'singleRow',
    polarized: true,
    rows: [3],
    totalPins: 3,
    // JR colours (Futaba uses white / red / black for the same pins).
    defaultPins: { 1: wire('ORANGE', WIRE.orange), 2: RED, 3: wire('BROWN', WIRE.brown) },
    defaultLabels: { 1: 'Signal', 2: '+5V (VCC)', 3: 'GND' },
  },
  DA15: {
    id: 'DA15',
    name: 'DA-15 (DB-15)',
    shape: 'dsub',
    stagger: true,
    rows: [8, 7],
    totalPins: 15,
    defaultLabels: pinLabels(15),
  },
  HD15: {
    id: 'HD15',
    name: 'HD-15 (VGA)',
    shape: 'dsub',
    stagger: true,
    rows: [5, 5, 5],
    totalPins: 15,
    // VGA: red, green and blue video coax.
    defaultPins: { 1: RED, 2: wire('GREEN', WIRE.green), 3: wire('BLUE', WIRE.blue) },
    defaultLabels: {
      1: 'R', 2: 'G', 3: 'B', 4: 'ID2', 5: 'GND',
      6: 'R GND', 7: 'G GND', 8: 'B GND', 9: '+5V', 10: 'GND',
      11: 'ID0', 12: 'SDA', 13: 'HSync', 14: 'VSync', 15: 'SCL',
    },
  },
  DC37: {
    id: 'DC37',
    name: 'DC-37 (DB-37)',
    shape: 'dsub',
    stagger: true,
    rows: [19, 18],
    totalPins: 37,
    defaultLabels: pinLabels(37),
  },
  DD50: {
    id: 'DD50',
    name: 'DD-50 (50-pin D-Sub)',
    shape: 'dsub',
    stagger: true,
    rows: [17, 16, 17],
    totalPins: 50,
    defaultLabels: pinLabels(50),
  },
  IDC_10: idcType(10),
  IDC_14: idcType(14),
  IDC_16: idcType(16),
  IDC_20: idcType(20),
  IDC_26: idcType(26),
  IDC_34: idcType(34),
  IDC_40: idcType(40),
  IDC_50: idcType(50),
  IDC_64: idcType(64),
  HEADER_2X5: header2Type(10),
  HEADER_2X8: header2Type(16),
  HEADER_2X10: header2Type(20),
  HEADER_2X13: header2Type(26),
  HEADER_2X20: header2Type(40),
  HEADER_2X25: header2Type(50),
  LEMO_19: {
    id: 'LEMO_19',
    name: 'Lemo / Fischer (19-pin)',
    shape: 'circular',
    layout: 'circular',
    rings: [1, 6, 12],
    keyway: true,
    rows: [19],
    totalPins: 19,
    defaultLabels: pinLabels(19),
  },
  FISCHER_19: {
    id: 'FISCHER_19',
    name: 'Fischer 19-pin (MP11ZL080019BK1Z1AS)',
    shape: 'circular',
    layout: 'circular',
    rings: [1, 6, 12],
    ringStart: 'straddle',
    // Contacts shown as open sockets (black on the CM62 datasheet, empty holes on the plug face).
    socketPins: [11, 12, 13, 17, 18, 19],
    keyway: true,
    rows: [19],
    totalPins: 19,
    // Wire colour + gauge per contact (cable A10-000-6375 colour code).
    defaultPins: {
      1: { colorName: 'CLEAR', color: '#dfe7ec', gauge: '28 AWG' },
      2: { colorName: 'ORANGE', color: '#ed7d31', gauge: '28 AWG' },
      3: { colorName: 'GREEN', color: '#00b050', gauge: '28 AWG' },
      4: { colorName: 'BLACK', color: '#000000', gauge: '24 AWG' },
      5: { colorName: 'GREEN', color: '#00b050', gauge: '24 AWG' },
      6: { colorName: 'BLACK', color: '#000000', gauge: '28 AWG' },
      7: { colorName: 'PINK', color: '#ff99cc', gauge: '28 AWG' },
      8: { colorName: 'BLUE', color: '#00b0f0', gauge: '28 AWG' },
      9: { colorName: 'WH/OR', color: '#ffffff', stripe: '#ed7d31', gauge: '28 AWG' },
      10: { colorName: 'WH/GR', color: '#ffffff', stripe: '#00b050', gauge: '28 AWG' },
      11: { colorName: 'RED', color: '#c00000', gauge: '24 AWG' },
      12: { colorName: 'WHITE', color: '#ffffff', gauge: '24 AWG' },
      13: { colorName: 'RED', color: '#c00000', gauge: '28 AWG' },
      14: { colorName: 'GRAY', color: '#a6a6a6', gauge: '28 AWG' },
      15: { colorName: 'YELLOW', color: '#ffff00', gauge: '28 AWG' },
      16: { colorName: 'GREEN', color: '#00b050', gauge: '28 AWG' },
      17: { colorName: 'BROWN', color: '#663300', gauge: '28 AWG' },
      18: { colorName: 'WH/BR', color: '#ffffff', stripe: '#663300', gauge: '28 AWG' },
      19: { colorName: 'WH/BL', color: '#ffffff', stripe: '#00b0f0', gauge: '28 AWG' },
    },
    // CM62 gimbal pinout (datasheet Table 8).
    defaultLabels: {
      1: 'GND',
      2: 'ETH_TX_N',
      3: 'ETH_RX_N',
      4: 'GND',
      5: 'GND',
      6: 'GND',
      7: 'EXT_RS232_RX',
      8: 'EXT-SENS_RS232_TX',
      9: 'ETH_TX_P',
      10: 'ETH_RX_P',
      11: 'V_IN',
      12: 'V_IN',
      13: 'V_IN',
      14: 'GND',
      15: 'GND',
      16: 'EXT_RS232_TX',
      17: 'AHRS_RS232_TX',
      18: 'AHRS_RS232_RX',
      19: 'EXT-SENS_RS232_RX',
    },
  },
}

/** Connector groups for dropdown optgroup. Order matches display order. */
export const CONNECTOR_GROUPS = [
  { label: 'D-Sub / Serial', ids: ['DB25', 'DB25_HYP', 'DB9', 'RS232', 'DA15', 'HD15', 'DC37', 'DD50'] },
  { label: 'IDC / ribbon', ids: ['IDC_10', 'IDC_14', 'IDC_16', 'IDC_20', 'IDC_26', 'IDC_34', 'IDC_40', 'IDC_50', 'IDC_64'] },
  { label: 'Pin headers', ids: ['HEADER_2X5', 'HEADER_2X8', 'HEADER_2X10', 'HEADER_2X13', 'HEADER_2X20', 'HEADER_2X25'] },
  { label: 'Circular', ids: ['LEMO_19', 'FISCHER_19'] },
  { label: '3.5mm jack', ids: ['JACK_35MM_2', 'JACK_35MM_3', 'JACK_35MM_4'] },
  { label: 'USB', ids: ['USB2'] },
  { label: 'JST GH', ids: ['JST_GH_2', 'JST_GH_3', 'JST_GH_4', 'JST_GH_5', 'JST_GH_6', 'JST_GH_8', 'JST_GH_10', 'JST_GH_12'] },
  { label: 'JST PH', ids: ['JST_PH_2', 'JST_PH_3', 'JST_PH_4'] },
  { label: 'JST XH', ids: ['JST_XH_2', 'JST_XH_3', 'JST_XH_4'] },
  { label: 'Molex Micro-Fit', ids: ['MOLEX_MICROFIT_2', 'MOLEX_MICROFIT_3', 'MOLEX_MICROFIT_4', 'MOLEX_MICROFIT_6', ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `MOLEX_MICROFIT_2X${n}`)] },
  { label: 'Power', ids: ['POWER_3', 'XT30', 'XT60', 'XT90', 'DC_BARREL_21'] },
  { label: 'Networking', ids: ['RJ45'] },
  { label: 'Terminal blocks', ids: ['TERM_BLOCK_2', 'TERM_BLOCK_3'] },
  { label: 'Servo', ids: ['SERVO_3'] },
]

/**
 * Color presets for wire/pin types.
 */
export const COLOR_PRESETS = [
  { id: 'live', label: 'Live', color: '#dc3545', description: 'Power / Live' },
  { id: 'ground', label: 'Ground', color: '#212529', description: 'Ground' },
  { id: 'can-high', label: 'CAN High', color: '#FFC107', description: 'CAN bus high' },
  { id: 'can-low', label: 'CAN Low', color: '#198754', description: 'CAN bus low' },
  { id: 'tx', label: 'TX', color: '#fd7e14', description: 'Transmit' },
  { id: 'rx', label: 'RX', color: '#28a745', description: 'Receive' },
  { id: 'signal', label: 'Signal', color: '#6f42c1', description: 'Generic signal' },
  { id: 'unassigned', label: 'Unassigned', color: '#6c757d', description: 'Not assigned' },
]

export const DEFAULT_PRESET_ID = 'unassigned'

/** Seed config for DB-25 Hyp with preset colors by pin function */
export const DB25_HYP_SEED_CONFIG = {
  id: 'db25-hyp-default',
  name: 'DB-25 Hyp',
  connectorTypeId: 'DB25_HYP',
  pinOverrides: {
    1: { label: 'Headphone audio (speaker output)', color: '#6f42c1', presetId: 'signal' },
    2: { label: 'Audio output ground', color: '#212529', presetId: 'ground' },
    3: { label: 'CAN-H', color: '#FFC107', presetId: 'can-high' },
    4: { label: 'CAN-L', color: '#198754', presetId: 'can-low' },
    5: { label: 'RS-232 RX 1', color: '#28a745', presetId: 'rx' },
    6: { label: 'RS-232 TX 1', color: '#fd7e14', presetId: 'tx' },
    7: { label: 'RS-232 RX 2', color: '#28a745', presetId: 'rx' },
    8: { label: 'RS-232 TX 2', color: '#fd7e14', presetId: 'tx' },
    9: { label: 'Audio input ground', color: '#212529', presetId: 'ground' },
    10: { label: 'Pilot microphone', color: '#6f42c1', presetId: 'signal' },
    11: { label: 'Audio input ground', color: '#212529', presetId: 'ground' },
    12: { label: 'Passenger microphone', color: '#6f42c1', presetId: 'signal' },
    13: { label: 'Audio input ground', color: '#212529', presetId: 'ground' },
    14: { label: 'PTT Pilot', color: '#6f42c1', presetId: 'signal' },
    15: { label: 'PTT / Intercom switch ground', color: '#212529', presetId: 'ground' },
    16: { label: 'PTT Passenger', color: '#6f42c1', presetId: 'signal' },
    17: { label: 'Intercom switch / RX audio playback', color: '#6f42c1', presetId: 'signal' },
    18: { label: 'TX Interlock', color: '#6f42c1', presetId: 'signal' },
    19: { label: 'Auxiliary audio ground', color: '#212529', presetId: 'ground' },
    20: { label: 'Auxiliary audio input', color: '#6f42c1', presetId: 'signal' },
    21: { label: 'Programming pin', color: '#6c757d', presetId: 'unassigned' },
    22: { label: 'Power supply ground', color: '#212529', presetId: 'ground' },
    23: { label: 'Power supply ground', color: '#212529', presetId: 'ground' },
    24: { label: '+12 V to +28 V DC supply', color: '#dc3545', presetId: 'live' },
    25: { label: '+12 V to +28 V DC supply', color: '#dc3545', presetId: 'live' },
  },
}
