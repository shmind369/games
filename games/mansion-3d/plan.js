// MANSION 3D - floor plan data, traced from the "豪華洋館 間取りプラン" drawing (1536 x 1024 px).
// Rooms are rectangles in drawing pixels; P1 / P2 turn them into metres for each floor
// (x: east, z: south = the entrance side). The two floors are aligned on the central hall / atrium.
export const P1 = (px, py) => [(px - 832) * 0.03, (py - 700) * 0.03];
export const P2 = (px, py) => [(px - 830) * 0.03, 0.63 + (py - 282) * 0.0257];

export const FLOORS = [
  { id: 1, base: 0, height: 3.6, P: P1 },
  { id: 2, base: 3.8, height: 3.3, P: P2 },
];

// kind: in = indoor room, out = outdoor floor (terrace / balcony); floor: material of the floor
export const ROOMS = [
  // ---------- 1F ----------
  { f: 1, id: 'hall', name: '中央ホール', size: '約36畳', kind: 'in', floor: 'marble', rects: [[648, 612, 1003, 830], [1003, 700, 1050, 830]] },
  { f: 1, id: 'study', name: '書斎', size: '約16畳', kind: 'in', floor: 'woodDark', rects: [[455, 555, 648, 705], [380, 590, 455, 690]] },
  { f: 1, id: 'wc1', name: 'トイレ', kind: 'in', floor: 'tile', rects: [[648, 550, 705, 612]] },
  { f: 1, id: 'reception', name: '応接室', size: '約24畳', kind: 'in', floor: 'parquet', rects: [[455, 705, 648, 865], [380, 745, 455, 845]] },
  { f: 1, id: 'lounge', name: 'ラウンジ', size: '約20畳', kind: 'in', floor: 'marble', rects: [[705, 505, 995, 612], [785, 480, 915, 505]] },
  { f: 1, id: 'entrance', name: 'エントランス', size: '約16畳', kind: 'in', floor: 'marble', rects: [[742, 830, 922, 905]] },
  { f: 1, id: 'dining', name: '食堂', size: '約28畳', kind: 'in', floor: 'wood', rects: [[1003, 545, 1278, 700]] },
  { f: 1, id: 'kitchen', name: '厨房', size: '約14畳', kind: 'in', floor: 'tile', rects: [[1278, 545, 1445, 700]] },
  { f: 1, id: 'corridor', name: '', kind: 'in', floor: 'wood', rects: [[1050, 700, 1365, 745]] },
  { f: 1, id: 'pantry', name: 'パントリー', size: '約6畳', kind: 'in', floor: 'tile', rects: [[1365, 700, 1480, 745]] },
  { f: 1, id: 'storage', name: '納戸', kind: 'in', floor: 'carpetRed', rects: [[1050, 745, 1135, 862]] },
  { f: 1, id: 'utility', name: '家事室', size: '約8畳', kind: 'in', floor: 'tile', rects: [[1135, 745, 1292, 862]] },
  { f: 1, id: 'maid', name: '女中室', size: '約10畳', kind: 'in', floor: 'wood', rects: [[1292, 745, 1480, 862]] },
  { f: 1, id: 'terrace', name: 'テラス', kind: 'out', floor: 'stone', rects: [[1140, 468, 1500, 545]] },
  // ---------- 2F ----------
  { f: 2, id: 'hall2', name: 'ホール', kind: 'in', floor: 'marble', rects: [[655, 182, 1005, 395], [612, 208, 655, 262]] },
  { f: 2, id: 'guestA', name: 'ゲストルームA', size: '約18畳', kind: 'in', floor: 'carpet', rects: [[458, 78, 655, 208], [408, 105, 458, 200]] },
  { f: 2, id: 'cl1', name: 'CL', kind: 'in', floor: 'wood', rects: [[458, 208, 540, 262]] },
  { f: 2, id: 'cl2', name: 'CL', kind: 'in', floor: 'wood', rects: [[540, 208, 612, 262]] },
  { f: 2, id: 'guestB', name: 'ゲストルームB', size: '約18畳', kind: 'in', floor: 'carpet', rects: [[458, 262, 655, 388], [408, 285, 458, 375]] },
  { f: 2, id: 'library', name: '書庫', size: '約12畳', kind: 'in', floor: 'woodDark', rects: [[655, 45, 808, 182]] },
  { f: 2, id: 'salon', name: 'サロン', size: '約14畳', kind: 'in', floor: 'parquet', rects: [[808, 35, 1005, 182]] },
  { f: 2, id: 'master', name: '主寝室', size: '約28畳', kind: 'in', floor: 'carpet', rects: [[1005, 40, 1300, 240]] },
  { f: 2, id: 'wic', name: 'ウォークイン\nクローゼット', size: '約10畳', kind: 'in', floor: 'wood', rects: [[1300, 90, 1395, 280]] },
  { f: 2, id: 'corridor2', name: '', kind: 'in', floor: 'wood', rects: [[1005, 240, 1300, 275]] },
  { f: 2, id: 'powder', name: '化粧室', size: '約8畳', kind: 'in', floor: 'wood', rects: [[1005, 275, 1172, 392]] },
  { f: 2, id: 'bath', name: 'バスルーム', size: '約12畳', kind: 'in', floor: 'tile', rects: [[1172, 275, 1320, 392]] },
  { f: 2, id: 'wc2', name: 'トイレ', kind: 'in', floor: 'tile', rects: [[1320, 280, 1390, 370]] },
  { f: 2, id: 'balcony', name: 'バルコニー', kind: 'out', floor: 'stone', rects: [[728, 395, 942, 450]] },
];

// doors: [floor, roomA, roomB, width(m)]   roomB may be '' with a side ('N','S','E','W') for a door to the outside
export const DOORS = [
  [1, 'hall', 'entrance', 2.6], [1, 'entrance', '', 1.8, 'S'], [1, 'hall', 'lounge', 3.2], [1, 'hall', 'study', 1.2], [1, 'hall', 'reception', 1.4],
  [1, 'hall', 'dining', 2.0], [1, 'lounge', 'wc1', 0.8], [1, 'hall', 'corridor', 1.3], [1, 'corridor', 'dining', 1.0], [1, 'dining', 'kitchen', 1.0],
  [1, 'kitchen', 'pantry', 0.9], [1, 'corridor', 'pantry', 0.9], [1, 'corridor', 'utility', 0.9], [1, 'corridor', 'storage', 0.9], [1, 'corridor', 'maid', 0.9],
  [1, 'dining', 'terrace', 1.8], [1, 'kitchen', 'terrace', 0.9], [1, 'study', 'reception', 0.9],
  [2, 'hall2', 'guestA', 0.9], [2, 'hall2', 'guestB', 1.0], [2, 'guestA', 'cl1', 0.7], [2, 'guestB', 'cl2', 0.7], [2, 'hall2', 'library', 1.2],
  [2, 'hall2', 'salon', 2.4], [2, 'hall2', 'corridor2', 1.2], [2, 'corridor2', 'master', 1.0], [2, 'corridor2', 'powder', 0.9], [2, 'powder', 'bath', 0.9],
  [2, 'master', 'wic', 0.9], [2, 'wic', 'wc2', 0.7], [2, 'hall2', 'balcony', 2.0],
];

// the grand staircase: two quarter-circle flights around the atrium (centre, radius of the walking line, width)
export const STAIR = { cx: 0, cz: 0.8, r: 3.7, w: 1.25, t0: 145, t1: 215, steps: 20 };
// the atrium (2F floor opening above the central hall): inside the stair circle, between the back landing and the front gallery
export const atriumAt = (x, z) => Math.hypot(x - STAIR.cx, z - STAIR.cz) < STAIR.r + STAIR.w / 2 + 0.05 && z > -1.0 && z < 2.6 && Math.abs(x) < 4.45;

// furniture: [floor, type, cx px, cy px, w px, h px, rot (quarter turns), options]
export const FURNITURE = [
  // 1F
  [1, 'shelf', 552, 562, 170, 12, 0], [1, 'desk', 560, 650, 90, 30, 0], [1, 'chair', 560, 680, 18, 18, 2], [1, 'rug', 555, 645, 150, 110, 0, { color: 0x5a2a1e }],
  [1, 'plant', 470, 690, 0, 0, 0], [1, 'plant', 395, 640, 0, 0, 0],
  [1, 'rug', 545, 800, 140, 100, 0, { color: 0x8b6b55 }], [1, 'sofa', 545, 845, 80, 22, 2], [1, 'armchair', 490, 795, 26, 26, 1], [1, 'armchair', 600, 795, 26, 26, 3],
  [1, 'table', 545, 795, 50, 28, 0, { color: 0x5b3a24, h: 0.45 }], [1, 'plant', 395, 795, 0, 0, 0], [1, 'plant', 630, 850, 0, 0, 0],
  [1, 'sofa', 850, 598, 90, 22, 2], [1, 'armchair', 795, 570, 26, 26, 1], [1, 'armchair', 905, 570, 26, 26, 3], [1, 'table', 850, 565, 45, 22, 0, { color: 0x5b3a24, h: 0.45 }],
  [1, 'plant', 720, 530, 0, 0, 0], [1, 'plant', 980, 530, 0, 0, 0],
  [1, 'rug', 838, 748, 130, 95, 0, { color: 0x7a1f22 }], [1, 'roundTable', 838, 745, 36, 36, 0], [1, 'flowers', 838, 745, 0, 0, 0],
  [1, 'pedestal', 770, 625, 0, 0, 0], [1, 'pedestal', 910, 625, 0, 0, 0], [1, 'plant', 765, 870, 0, 0, 0], [1, 'plant', 912, 870, 0, 0, 0],
  [1, 'rug', 1140, 622, 200, 110, 0, { color: 0x6b3a26 }], [1, 'dining', 1140, 622, 150, 34, 0],
  [1, 'plant', 1018, 560, 0, 0, 0], [1, 'plant', 1262, 560, 0, 0, 0],
  [1, 'counter', 1360, 557, 160, 22, 0], [1, 'counter', 1432, 625, 22, 110, 0], [1, 'counter', 1345, 640, 80, 26, 0],
  [1, 'shelf', 1420, 715, 110, 10, 0, { h: 2.0 }],
  [1, 'counter', 1210, 760, 120, 18, 0], [1, 'table', 1215, 830, 60, 26, 0, { color: 0x7a5a3a, h: 0.75 }],
  [1, 'bed', 1400, 805, 32, 70, 0], [1, 'bed', 1452, 805, 32, 70, 0],
  [1, 'rug', 1092, 805, 60, 90, 0, { color: 0x7a3a2a }], [1, 'shelf', 1092, 752, 70, 10, 0, { h: 2.0 }],
  [1, 'toilet', 677, 565, 0, 0, 0],
  [1, 'roundTable', 1390, 505, 30, 30, 0, { out: true }], [1, 'chair', 1360, 505, 15, 15, 1], [1, 'chair', 1420, 505, 15, 15, 3],
  [1, 'plant', 1150, 478, 0, 0, 0], [1, 'plant', 1215, 478, 0, 0, 0], [1, 'plant', 1490, 478, 0, 0, 0],
  // 2F
  [2, 'bed', 505, 160, 75, 62, 1], [2, 'armchair', 590, 180, 24, 24, 3], [2, 'armchair', 615, 150, 24, 24, 3], [2, 'plant', 430, 150, 0, 0, 0],
  [2, 'bed', 500, 300, 72, 34, 1], [2, 'bed', 500, 352, 72, 34, 1], [2, 'armchair', 600, 345, 24, 24, 3], [2, 'plant', 430, 330, 0, 0, 0],
  [2, 'shelf', 730, 52, 145, 12, 0], [2, 'shelf', 664, 115, 12, 120, 1], [2, 'shelf', 800, 115, 12, 120, 3], [2, 'table', 730, 130, 50, 26, 0, { color: 0x4a2a18, h: 0.75 }],
  [2, 'roundTable', 905, 95, 30, 30, 0], [2, 'armchair', 870, 80, 24, 24, 1], [2, 'armchair', 940, 80, 24, 24, 3], [2, 'plant', 985, 120, 0, 0, 0],
  [2, 'rug', 1215, 140, 150, 120, 0, { color: 0x7a6a5a }], [2, 'bed', 1235, 150, 95, 88, 3, { big: true }], [2, 'sofa', 1120, 200, 60, 20, 2],
  [2, 'armchair', 1090, 160, 22, 22, 1], [2, 'armchair', 1150, 160, 22, 22, 3], [2, 'shelf', 1022, 130, 12, 90, 1, { h: 1.2 }], [2, 'plant', 1060, 60, 0, 0, 0],
  [2, 'shelf', 1385, 185, 10, 170, 3, { h: 2.2 }], [2, 'shelf', 1310, 185, 10, 150, 1, { h: 2.2 }],
  [2, 'counter', 1088, 285, 140, 16, 0, { color: 0xf0e6d6 }], [2, 'sofa', 1088, 378, 60, 16, 2],
  [2, 'tub', 1200, 360, 32, 56, 0], [2, 'counter', 1260, 285, 90, 16, 0, { color: 0xf4f0ea }], [2, 'toilet', 1360, 352, 0, 0, 2],
  [2, 'plant', 690, 205, 0, 0, 0], [2, 'plant', 985, 205, 0, 0, 0], [2, 'plant', 750, 435, 0, 0, 0], [2, 'plant', 920, 435, 0, 0, 0],
];
