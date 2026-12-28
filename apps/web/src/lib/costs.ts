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
export type Component = {
  name: string;
  unit: string;
  date: string;
  qty: number;
  price: number;
  source: string;
};
export type Item = {
  name: string;
  unit: string;
  internal: boolean;
  invoice: number;
  packs: number;
  costs: Component[];
};
export type Snapshot = {
  number: string;
  invoiceNo: string;
  customerName: string;
  date: string;
  poRevision: number;
  items: Item[];
};
export type Version = { version: number; revision: number; finalized: boolean; snapshot: Snapshot };
export type Order = Omit<Snapshot, 'items'> & { id: string; products: string[]; latest?: Version };
export const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
export const sum = (items: Item[], label?: string) =>
  items.reduce(
    (total, item) =>
      total +
      item.costs.reduce(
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
export function detail(item: Item) {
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
      if (n === 2 || n === ws.rowCount) {
        r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        r.eachCell((c) => {
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF155E75' } };
        });
      }
    });
    ws.views = [{ state: 'frozen', ySplit: 2 }];
  }
  sheet('Rekap', recap(s.items));
  s.items.forEach((i, n) => sheet(n + 1 + ' ' + (i.internal ? 'Internal ' : '') + i.name, detail(i)));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  link.download = 'HPP-' + s.number + '-v' + v + '.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
