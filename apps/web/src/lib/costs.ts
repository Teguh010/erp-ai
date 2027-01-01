import { calculate, flowIssue, type Flow } from './stage-cost';
export type Rate = {
  id?: string;
  revision: number;
  name: string;
  basis: string;
  unit: string;
  price: number;
  active: boolean;
  note?: string;
};
export type Master = {
  rates: Rate[];
  materials: { id: string; name: string; unit: string; price: number; category: string }[];
};
export const groups = {
  material: 'Bahan baku',
  packaging: 'Kemasan',
  labor: 'Tenaga kerja',
  other: 'Biaya lainnya',
};
export type Group = keyof typeof groups;
export type Method = 'manual' | 'auto';
export function groupOf(c: Pick<Component, 'name' | 'group'>): Group {
  if (c.group) return c.group;
  const name = c.name.trim();
  if (/tenaga|pekerja|upah/i.test(name)) return 'labor';
  if (/plastik|kardus|sticker|stiker|botol|kemasan/i.test(name)) return 'packaging';
  return /^(admin|devaluasi|emkl|sablon)$/i.test(name) ? 'other' : 'material';
}
export function pending(i: Item) {
  if (i.flow) return flowIssue(i.flow);
  if (i.packs <= 0 || !i.unit.trim() || (!i.internal && !Number.isInteger(i.packs)))
    return 'Isi hasil produksi';
  if (!i.costs.length) return 'Isi biaya';
  if (
    i.costs.some(
      (c) =>
        !c.date ||
        !c.name.trim() ||
        !c.unit.trim() ||
        c.qty <= 0 ||
        c.price <= 0 ||
        c.source.startsWith('Periksa'),
    )
  )
    return 'Periksa biaya';
  if (!i.internal && !i.costs.some((c) => c.name.trim().toUpperCase() === 'EMKL'))
    return 'Tambahkan EMKL';
  return '';
}
export type Component = {
  group?: Group;
  origin?: string;
  name: string;
  unit: string;
  date: string;
  qty: number;
  price: number;
  source: string;
};
export type Item = {
  flow?: Flow;
  lineId?: string;
  name: string;
  unit: string;
  internal: boolean;
  invoice: number;
  packs: number;
  costs: Component[];
};
export type Snapshot = {
  method?: Method;
  number: string;
  invoiceNo: string;
  customerName: string;
  date: string;
  poRevision: number;
  items: Item[];
};
export type Version = { version: number; revision: number; finalized: boolean; snapshot: Snapshot };
export type Order = Omit<Snapshot, 'items'> & {
  id: string;
  products: string[];
  latest?: Pick<Version, 'version' | 'finalized'> & {
    complete: number;
    count: number;
    method?: Method;
  };
};
export const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
export const sum = (items: Item[], label?: string) =>
  items.reduce(
    (total, item) =>
      total +
      (label && item.flow?.manualPerPack != null ? item.flow.fees : item.costs).reduce(
        (s, c) => s + (!label || c.name.trim().toLowerCase() === label ? c.qty * c.price : 0),
        0,
      ),
    0,
  );
export function recap(items: Item[]) {
  const sales = items.filter((i) => !i.internal);
  function row(name: string, lines: Item[], packs: number) {
    const cost = sum(lines),
      invoice = lines.reduce((s, i) => s + i.invoice, 0),
      margin = invoice - cost;
    return [
      name,
      packs,
      packs ? cost / packs : '—',
      cost,
      invoice,
      margin,
      invoice ? (margin / invoice) * 100 : '—',
      sum(lines, 'admin'),
      sum(lines, 'devaluasi'),
      sum(lines, 'emkl'),
    ];
  }
  return [
    [
      'Produk',
      'Pack',
      'HPP/pack',
      'HPP (Rp)',
      'Invoice (Rp)',
      'Margin (Rp)',
      'Margin (%)',
      'Admin',
      'Devaluasi',
      'EMKL',
    ],
    ...sales.map((i) => row(i.name, [i], i.packs)),
    row(
      'Total',
      sales,
      sales.reduce((s, i) => s + i.packs, 0),
    ),
  ];
}
export function stagedItem(flow: Flow) {
  const { packs, costs, fees } = calculate(flow);
  return {
    flow: { ...flow, fees },
    packs,
    costs: costs.map((c) => ({ ...c, group: 'other' as const })),
  };
}
export function detail(item: Item) {
  if (item.flow) {
    const { stages, fees, total, perPack, perCarton, packs, automaticTotal, automaticPerPack } =
      calculate(item.flow);
    const rows: (string | number)[][] = [
      ['Tahap / komponen', 'Tanggal', 'Jumlah', 'Satuan', 'Harga (Rp)', 'Biaya (Rp)', 'Keterangan'],
    ];
    for (const [i, stage] of stages.entries()) {
      rows.push([i + 1 + '. ' + stage.name, '', '', '', '', '', 'HPP Harian']);
      for (const day of stage.days) {
        rows.push([day.activity, day.date, day.output, stage.unit, '', '', day.note ?? '']);
        if (i)
          rows.push([
            stages[i - 1].name,
            day.date,
            day.used,
            stages[i - 1].unit,
            stage.inputPrice,
            day.transfer,
            'Dari tahap sebelumnya',
          ]);
        for (const c of day.costs)
          rows.push([c.name, day.date, c.qty, c.unit, c.price, c.qty * c.price, c.source]);
        rows.push([
          'Hasil bersih harian',
          day.date,
          day.net,
          stage.unit,
          day.rate,
          day.cost,
          'Susut ' + fmt(day.loss),
        ]);
      }
      if (stage.manual) {
        if (stage.days.length)
          rows.push([
            'HPP otomatis ' + stage.name,
            '',
            stage.dailyNet,
            stage.unit,
            stage.dailyRate,
            stage.dailyCost,
            'Pembanding harian',
          ]);
        if (i)
          rows.push([
            stages[i - 1].name,
            '',
            stage.manual.used,
            stages[i - 1].unit,
            stage.inputPrice,
            stage.manual.used * stage.inputPrice,
            'Sudah termasuk dalam HPP manual',
          ]);
      }
      rows.push([
        'HPP Final ' + stage.name,
        '',
        stage.net,
        stage.unit,
        stage.rate,
        stage.cost,
        stage.manual ? 'Manual' : 'Bruto ' + fmt(stage.output) + ' · Susut ' + fmt(stage.loss),
      ]);
      if (i < stages.length - 1)
        rows.push([
          'Sisa produksi',
          '',
          stage.left,
          stage.unit,
          stage.rate,
          stage.balance,
          'Dipakai ' + fmt(stage.used),
        ]);
    }
    rows.push(['Biaya akhir', '', '', '', '', '', '']);
    for (const c of fees)
      rows.push([c.name, c.date, c.qty, c.unit, c.price, c.qty * c.price, c.source]);
    const manual = item.flow.manualPerPack != null;
    if (manual)
      rows.push(
        [
          'HPP otomatis',
          '',
          packs,
          'pack',
          automaticPerPack,
          automaticTotal,
          'Pembanding termasuk biaya akhir',
        ],
        [
          'Selisih manual',
          '',
          packs,
          'pack',
          perPack - automaticPerPack,
          total - automaticTotal,
          'Manual dikurangi otomatis',
        ],
      );
    rows.push(
      ['HPP / karton', '', item.flow.cartonSize, 'pack', perPack, perCarton, ''],
      ['HPP Final Produk', '', packs, 'pack', perPack, total, manual ? 'Manual' : 'Otomatis'],
    );
    return rows;
  }

  const total = sum([item]);
  return [
    ['Komponen', 'Tanggal', 'Jumlah', 'Satuan', 'Harga (Rp)', 'Biaya (Rp)', 'Sumber'],
    ...item.costs.map((c) => [c.name, c.date, c.qty, c.unit, c.price, c.qty * c.price, c.source]),
    ['Total', '', item.packs, item.unit, '', total, ''],
    ['HPP / ' + item.unit, '', '', '', '', item.packs ? total / item.packs : '—', ''],
  ];
}
export async function excel(s: Snapshot, v: number, status: string) {
  const { Workbook } = (await import('exceljs')).default;
  const book = new Workbook();
  function sheet(name: string, rows: (string | number)[][]) {
    const ws = book.addWorksheet(
      name
        .replace(/[\\/*?:[\]']/g, ' ')
        .slice(0, 31)
        .trim(),
    );
    ws.addRow(['PO ' + s.number, s.customerName, s.date, s.invoiceNo, 'v' + v, status]);
    ws.addRows(rows);
    ws.columns.forEach((c, i) => {
      c.width = i === 0 ? 36 : i === 6 ? 30 : 21;
    });
    ws.eachRow((r, n) => {
      r.eachCell((cell) => {
        if (typeof cell.value === 'number') cell.numFmt = '#,##0.00';
      });
      if (
        n === 2 ||
        n === ws.rowCount ||
        r.getCell(7).value === 'HPP Harian' ||
        String(r.getCell(1).value).startsWith('HPP Final')
      ) {
        r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        r.eachCell((c) => {
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF155E75' } };
        });
      }
    });
    if (rows[0][0] === 'Tahap / komponen') {
      ws.getColumn(7).width = 42;
      ws.eachRow((r) =>
        r.eachCell((c) => {
          c.alignment = { wrapText: true, vertical: 'middle' };
        }),
      );
    }
    ws.views = [{ state: 'frozen', ySplit: 2 }];
  }
  sheet('Rekap', recap(s.items));
  s.items.forEach((i, n) =>
    sheet(n + 1 + ' ' + (i.internal ? 'Internal ' : '') + i.name, detail(i)),
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  link.download = 'HPP-' + s.number + '-v' + v + '.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
