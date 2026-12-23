import { dimensions, formatVolume, volume } from '@/lib/cartons';
import type { PrintableInvoice } from './InvoicePrint';
import styles from './invoice-print.module.css';

const amount = (n: number) => n.toLocaleString('id-ID');
export function ProformaTable({ invoice }: { invoice: PrintableInvoice }) {
  const rows = invoice.items;
  const totalVolume = rows.reduce((sum, line) => sum + volume(line.carton!, line.quantity), 0);
  return (
    <div className={styles.export}>
      <ShippingHeader invoice={invoice} />
      <table>
        <colgroup>
          {[3, 10, 18, 7, 7, 8, 10, 8, 12, 10, 7].map((n, i) => (
            <col key={i} style={{ width: n + '%' }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th>No</th>
            <th>Sales Code</th>
            <th>Description of Goods</th>
            <th>Net Weight / Pack (g)</th>
            <th>Content / Carton (Pack)</th>
            <th>Price / Pack (IDR)</th>
            <th>Price / Carton (IDR)</th>
            <th>Shipment Qty (Cartons)</th>
            <th>Total Amount (IDR)</th>
            <th>Ctn. Dim. (W×L×H) cm</th>
            <th>Total Volume (m³)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((line, i) => {
            const c = line.carton!;
            return (
              <tr key={line.id}>
                <td>{i + 1}</td>
                <td>{c.code}</td>
                <td>{line.description || line.product.name}</td>
                <td>{amount(c.grams)}</td>
                <td>{amount(c.packs)}</td>
                <td>{amount(c.price)}</td>
                <td>{amount(line.unitPrice)}</td>
                <td>{amount(line.quantity)}</td>
                <td>{amount(line.subtotal)}</td>
                <td>{dimensions(c)}</td>
                <td>{formatVolume(volume(c, line.quantity))}</td>
              </tr>
            );
          })}
        </tbody>
        <tbody className={styles.totals}>
          <tr>
            <td colSpan={5} />
            <td colSpan={2}>TOTAL</td>
            <td>{amount(rows.reduce((sum, l) => sum + l.quantity, 0))}</td>
            <td>{amount(invoice.totalAmount)}</td>
            <td />
            <td>{formatVolume(totalVolume)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function ShippingHeader({ invoice }: { invoice: PrintableInvoice }) {
  const shipment = invoice.shipment ?? {};
  const details = [
    ['Number', invoice.number],
    ['Date', invoice.date.slice(0, 10)],
    ['Date of Shipment', shipment.date],
    ['Port of Loading', shipment.loading],
    ['Destination Port', shipment.port],
    ['Final Destination', shipment.destination],
    ['Container', shipment.container],
  ];
  return (
    <div className={styles.parties}>
      <div>
        <h3>CONSIGNEE</h3>
        <b>{shipment.consignee || invoice.customer.name}</b>
        <div className="whitespace-pre-line">{shipment.address}</div>
        {shipment.phone && <div>Tel · {shipment.phone}</div>}
        {shipment.attention && <i>Attn · {shipment.attention}</i>}
        <h3 className="mt-4">NOTIFY PARTY</h3>
        <div className="whitespace-pre-line">{shipment.notify || 'As Consignee'}</div>
      </div>
      <div>
        {details.map(
          ([label, value]) =>
            value && (
              <div key={label} className="grid grid-cols-2 gap-2">
                <span>{label}</span>
                <b>{value}</b>
              </div>
            ),
        )}
        <b>{invoice.status}</b>
      </div>
    </div>
  );
}
