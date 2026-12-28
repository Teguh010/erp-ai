import type { Charge, Flow } from '../src/modules/production/stage-cost';
import { calculate } from '../src/modules/production/stage-cost';
type Sheet = {
  name: string;
  invoice: number;
  packs: number;
  rows: [string, string, number, number][];
};
const sheets: Sheet[] = require('./po54.json');
type Size = [number, number, number];
const regular: Size = [52, 39, 36],
  jar: Size = [29.5, 25, 10],
  sugar: Size = [27.5, 23.5, 19];
type Spec = [string, number, number, Size, number?, number?];
// Prefer PO 54 for prices. Sizes from PO 60, packing list and proforma where available.
// Kemplang, Singkong and Sambal Kemangi sizes are illustrative.
const specs: Spec[] = [
  ['Kerupuk Tempe', 200, 14, regular],
  ['Kerupuk Bawang Rambak', 200, 14, regular],
  ['Kerupuk Palembang Bawang', 185, 12, regular],
  ['Melinjo Cuplis', 250, 20, regular],
  ['Kerupuk Bawang Samiler', 200, 20, regular],
  ['Kerupuk Kemplang Bawang', 185, 20, regular],
  ['Kerupuk Gurih Super', 185, 12, regular],
  ['Rengginang', 180, 15, [54, 35, 23]],
  ['Kerupuk Kentang Super', 185, 12, regular],
  ['Kentang Pedas', 150, 20, [40, 24.5, 25]],
  ['Singkong Kuning', 200, 20, regular],
  ['Sambal Kemangi', 150, 20, jar],
  ['Keripik Pisang', 190, 24, regular, 6500],
  ['Sambal Mangga', 150, 20, jar, 11000],
  ['Sambel Bawang', 200, 12, [40, 30, 20], 10000],
  ['Palm Sugar', 500, 20, sugar, 20500],
  ['Coconut Sugar', 500, 20, sugar, 19800],
];
export function key(name: string) {
  const value = name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/^krupuk /, 'kerupuk ')
    .replace(/^sambel /, 'sambal ');
  return (
    (
      {
        'kerupuk rambak': 'kerupuk bawang rambak',
        'kerupuk bawang palembang': 'kerupuk palembang bawang',
        'kerupuk samiler': 'kerupuk bawang samiler',
        'kerupuk bawang kemplang': 'kerupuk kemplang bawang',
        'emping melinjo': 'melinjo cuplis',
        minyak: 'minyak goreng',
        gula: 'gula pasir',
        kardus: 'kardus box',
        plastik: 'plastik klip kemasan',
        bamer: 'bawang merah',
        baput: 'bawang putih',
        sticker: 'stiker',
      } as Record<string, string>
    )[value] ?? value
  );
}
export const catalog = specs.map(
  ([name, grams, packs, [width, length, height], price]) => {
    const source = sheets.find((s) => key(s.name) === key(name));
    const unitPrice = price ?? source!.invoice / source!.packs;
    const packagingKg = 0.8;
    const carton = {
      code: '',
      grams,
      packs,
      width,
      length,
      height,
      price: unitPrice,
      packagingKg,
      grossKg: Number(((grams * packs) / 1000 + packagingKg).toFixed(6)),
    };
    return {
      name,
      carton,
      source,
      process: name.startsWith('Samb') ? 'processing' : 'frying',
      sugar: name.endsWith('Sugar'),
    };
  },
);
export type Entry = (typeof catalog)[number];
export type Supply = {
  name: string;
  unit: string;
  category: string;
  price: number;
};
export const supplies = new Map<string, Supply>();
function supply(name: string, price: number, unit = 'Kg', packaging = false) {
  if (!supplies.has(key(name)))
    supplies.set(key(name), {
      name,
      unit,
      price,
      category: packaging ? 'Kemasan' : 'Bahan Baku',
    });
}
supply('Tepung Terigu', 12500);
supply('Tepung Tapioka', 10000);
supply('Tempe', 18000);
supply('Minyak Goreng', 21500, 'Liter');
supply('Gula Pasir', 16100);
supply('Plastik Klip Kemasan', 1100, 'Pcs', true);
supply('Kardus Box', 11500, 'Pcs', true);
supply('Botol', 3975, 'Pcs', true);
supply('Stiker', 500, 'Pcs', true);
supply('Pisang', 8000);
supply('Mangga', 12000);
supply('Udang', 45000);
supply('Cabe Merah', 35000);
supply('Gula Aren Curah', 20000);
supply('Gula Kelapa Curah', 19000);
supply('Singkong Segar', 3000);
function materialName(product: string, label: string) {
  if (label === 'Mentahan')
    return product === 'Kentang Matang'
      ? 'Kentang Mentah'
      : 'Mentahan ' + product;
  if (label === 'Singkong Kuning') return 'Singkong Segar';
  return label;
}
const overhead = /^(tenaga|admin|devaluasi|emkl|sablon)/i;
for (const s of sheets)
  for (const [label, unit, , price] of s.rows) {
    if (overhead.test(label) || unit === 'kali' || label === 'Kentang Matang')
      continue;
    supply(materialName(s.name, label), price);
  }
const extra: Record<string, Record<string, number>> = {
  'Keripik Pisang': { Pisang: 7, 'Minyak Goreng': 1 },
  'Sambal Mangga': {
    Mangga: 2,
    'Cabe Kecil': 1,
    'Cabe Besar': 1,
    'Bawang Merah': 0.3,
    'Bawang Putih': 0.1,
    Udang: 0.2,
    'Minyak Goreng': 1,
  },
  'Sambel Bawang': {
    'Cabe Merah': 2,
    'Bawang Putih': 1,
    'Minyak Goreng': 1,
    Garam: 0.1,
  },
  'Palm Sugar': { 'Gula Aren Curah': 10 },
  'Coconut Sugar': { 'Gula Kelapa Curah': 10 },
};
// Illustrative per-carton quantities. The workbook contains batch totals, not standard recipes.
export function ingredients(entry: Entry, raw = false) {
  const sheet = raw
    ? sheets.find((s) => s.name === 'Kentang Matang')
    : entry.source;
  if (!sheet) return extra[entry.name];
  const result: Record<string, number> = {};
  for (const [label, unit, qty] of sheet.rows) {
    if (overhead.test(label) || unit === 'kali' || label === 'Kentang Matang')
      continue;
    const name = materialName(sheet.name, label);
    if (supplies.get(key(name))?.category === 'Kemasan') continue;
    result[name] =
      (qty * entry.carton.packs) / (raw ? entry.source!.packs : sheet.packs);
  }
  return result;
}
export function packaging(entry: Entry) {
  return entry.process === 'processing'
    ? { Botol: entry.carton.packs, Stiker: entry.carton.packs, 'Kardus Box': 1 }
    : { 'Plastik Klip Kemasan': entry.carton.packs, 'Kardus Box': 1 };
}
export function recipe(entry: Entry) {
  const result: Record<string, number> = {};
  const inputs = [ingredients(entry)];
  if (entry.name === 'Kentang Pedas') inputs.unshift(ingredients(entry, true));
  for (const input of inputs)
    for (const [name, amount] of Object.entries(input)) {
      // BOMItem only stores integers. Keep small fractional components in daily HPP.
      if (Math.round(amount) > 0)
        result[name] = (result[name] ?? 0) + Math.round(amount);
    }
  return { ...result, ...packaging(entry) };
}
export const day = (n: number) => '2026-12-' + String(n).padStart(2, '0');
const sample = 'Simulasi katalog';
export function example(entry: Entry, cartons = 10) {
  const { packs, grams } = entry.carton;
  const output = packs * cartons;
  const bottled = entry.process === 'processing';
  const weight = Number(((output * grams) / 1000).toFixed(6));
  const stages: Flow['stages'] = [];
  function charge(
    name: string,
    unit: string,
    qty: number,
    price: number,
    date: string,
    group: string,
  ): Charge {
    return { name, unit, qty, price, date, source: sample, group };
  }
  function production(
    name: string,
    inputs: Record<string, number>,
    result: number,
    unit: string,
    n: number,
    used: number,
  ) {
    const costs = Object.entries(inputs).map(([k, q]) => {
      const m = supplies.get(key(k))!;
      return charge(
        m.name,
        m.unit,
        Number((q * cartons).toFixed(6)),
        m.price,
        day(n),
        'material',
      );
    });
    costs.push(charge('Tenaga produksi', 'orang', 1, 90000, day(n), 'labor'));
    stages.push({
      name,
      unit,
      days: [
        { date: day(n), activity: name, output: result, loss: 0, used, costs },
      ],
    });
  }
  if (entry.name === 'Kentang Pedas') {
    const cooked = Number(((313 * output) / entry.source!.packs).toFixed(6));
    production('Kentang Matang', ingredients(entry, true), cooked, 'kg', 1, 0);
    production('Pemberian Bumbu', ingredients(entry), weight, 'kg', 2, cooked);
  } else if (entry.name === 'Kerupuk Tempe') {
    production(
      'Kerupuk Mentah',
      { Tempe: 2, 'Tepung Terigu': 1, 'Tepung Tapioka': 0.5 },
      weight,
      'kg',
      1,
      0,
    );
    production('Penggorengan', { 'Minyak Goreng': 1 }, weight, 'kg', 2, weight);
  } else
    production(
      bottled ? 'Pengolahan' : entry.sugar ? 'Persiapan gula' : 'Penggorengan',
      ingredients(entry),
      bottled ? output : weight,
      bottled ? 'botol' : 'kg',
      2,
      0,
    );
  const costs = Object.entries(packaging(entry)).map(([k, qty]) =>
    charge(
      k,
      'Pcs',
      qty * cartons,
      supplies.get(key(k))!.price,
      day(3),
      'packaging',
    ),
  );
  costs.push(charge('Tenaga Packing', 'pack', output, 500, day(3), 'labor'));
  stages.push({
    name: 'Packing',
    unit: 'pack',
    days: [
      {
        date: day(3),
        activity: 'Packing',
        output,
        loss: 0,
        used: bottled ? output : weight,
        costs,
      },
    ],
  });
  const flow: Flow = {
    cartonSize: packs,
    stages,
    fees: ['Admin', 'Devaluasi', 'EMKL'].map((name, i) =>
      charge(name, 'pack', output, i ? 500 : 1000, day(3), 'other'),
    ),
  };
  const summary = calculate(flow);
  return { flow, packs: summary.packs, costs: summary.costs };
}
