import { ProformaTable, ShippingHeader } from '../invoices/ProformaTable';
import type { PrintableInvoice } from '../invoices/InvoicePrint';
import invoiceStyles from '../invoices/invoice-print.module.css';
import {
  amount,
  cartonPrice,
  net,
  sum,
  totals,
  type Order,
  type Doc,
  type Line,
} from '@/lib/customer-po';
import { dimensions, formatVolume, volume } from '@/lib/cartons';
import css from './po.module.css';

const wholeKg = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 0 });
const fmt = (n: number) => n.toLocaleString('id-ID');
const date = (s?: string) => (s ? s.split('-').reverse().join('.') : '—');
const packCount = (l: Line) => l.ordered * l.carton.packs;
const kg = (l: Line) => net(l) * l.ordered;
const cbm = (l: Line) => volume(l.carton, l.shipped);
const gross = (l: Line) => l.shipped * (l.carton.grossKg ?? 0);
const productionVolume = (l: Line) => volume(l.carton, l.actual);

function Production({ order }: { order: Order }) {
  const rows = order.payload.lines;
  const t = totals(rows);
  return (
    <>
      <h2>UPDATE PO {order.number}</h2>
      <table className={css.production}>
        <thead>
          <tr>
            <th rowSpan={2}>No</th>
            <th rowSpan={2}>Description of Goods</th>
            <th rowSpan={2}>Net Weight / Pack (g)</th>
            <th rowSpan={2}>Content / Carton (Pack)</th>
            <th rowSpan={2}>Shipment Quantity (Cartons)</th>
            <th rowSpan={2}>TOTAL (KG)</th>
            <th rowSpan={2}>TOTAL (PACK)</th>
            <th rowSpan={2}>Ctn. Dim. (W×L×H) cm</th>
            <th rowSpan={2}>Total Volume (m³)</th>
            <th colSpan={3}>ACTUAL PRODUCTION</th>
          </tr>
          <tr>
            <th>Qty</th>
            <th>Selisih</th>
            <th>Volume (m³)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{l.description}</td>
              <td>{fmt(l.carton.grams)}</td>
              <td>{fmt(l.carton.packs)}</td>
              <td>{fmt(l.ordered)}</td>
              <td>{wholeKg(kg(l))}</td>
              <td>{fmt(packCount(l))}</td>
              <td>{dimensions(l.carton)}</td>
              <td>{formatVolume(volume(l.carton, l.ordered))}</td>
              <td>{fmt(l.actual)}</td>
              <td>{fmt(l.actual - l.ordered)}</td>
              <td>{formatVolume(productionVolume(l))}</td>
            </tr>
          ))}
        </tbody>
        <tbody className={css.total}>
          <tr>
            <td colSpan={4}>Sub Total</td>
            <td>{fmt(t.ordered)}</td>
            <td>{wholeKg(sum(rows, kg))}</td>
            <td>{fmt(sum(rows, packCount))}</td>
            <td />
            <td>{formatVolume(sum(rows, (l) => volume(l.carton, l.ordered)))}</td>
            <td>{fmt(t.actual)}</td>
            <td>{fmt(t.actual - t.ordered)}</td>
            <td>{formatVolume(sum(rows, productionVolume))}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}

function ShipmentTable({ rows, doc }: { rows: Line[]; doc: Doc }) {
  const total = totals(rows);
  if (doc === 'Product Expired')
    return (
      <table>
        <thead>
          <tr>
            <th>No</th>
            <th>Description of Goods</th>
            <th>Packing Per Carton</th>
            <th>Best Before Date</th>
            <th>Qty Of Ctn</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{l.description}</td>
              <td>
                {fmt(l.carton.grams)} × {l.carton.packs}
              </td>
              <td>{date(l.expiry)}</td>
              <td>{fmt(l.shipped)}</td>
            </tr>
          ))}
        </tbody>
        <tbody className={css.total}>
          <tr>
            <td colSpan={4}>TOTAL</td>
            <td>{fmt(total.shipped)}</td>
          </tr>
        </tbody>
      </table>
    );
  const fwd = doc === 'Invoice FWD';
  return (
    <table>
      <thead>
        <tr>
          <th>No</th>
          <th>Description of Goods</th>
          <th>Net Weight / Pack (g)</th>
          <th>Content / Carton (Pack)</th>
          {fwd && <th>Price / Carton (IDR)</th>}
          <th>Shipment Quantity (Cartons)</th>
          {fwd ? (
            <th>Total Amount (IDR)</th>
          ) : (
            <>
              <th>Nett Weight (Kg)</th>
              <th>Gross Weight (Kg)</th>
              <th>Ctn. Dim. (W×L×H) cm</th>
              <th>Total Volume (m³)</th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((l, i) => (
          <tr key={i}>
            <td>{i + 1}</td>
            <td>{l.description}</td>
            <td>{fmt(l.carton.grams)}</td>
            <td>{fmt(l.carton.packs)}</td>
            {fwd && <td>{fmt(cartonPrice(l))}</td>}
            <td>{fmt(l.shipped)}</td>
            {fwd ? (
              <td>{fmt(amount(l))}</td>
            ) : (
              <>
                <td>{fmt(l.shipped * net(l))}</td>
                <td>{l.carton.grossKg ? fmt(gross(l)) : '—'}</td>
                <td>{dimensions(l.carton)}</td>
                <td>{formatVolume(cbm(l))}</td>
              </>
            )}
          </tr>
        ))}
      </tbody>
      <tbody className={css.total}>
        <tr>
          <td colSpan={fwd ? 5 : 4}>TOTAL</td>
          <td>{fmt(total.shipped)}</td>
          {fwd ? (
            <td>{fmt(total.amount)}</td>
          ) : (
            <>
              <td>{formatVolume(sum(rows, (l) => net(l) * l.shipped))}</td>
              <td>{rows.every((l) => l.carton.grossKg) ? formatVolume(sum(rows, gross)) : '—'}</td>
              <td />
              <td>{formatVolume(sum(rows, cbm))}</td>
            </>
          )}
        </tr>
      </tbody>
    </table>
  );
}

export function Documents({ order, doc, showSalesCode }: {
  order: Order;
  doc: Doc;
  showSalesCode: boolean;
}) {
  const { issuer, lines, shipment, customerName, notes } = order.payload;
  const rows = lines.filter((l) => l.shipped > 0);
  const real = doc === 'Invoice Real';
  const expired = doc === 'Product Expired';
  const invoice: PrintableInvoice = {
    number: order.invoiceNo,
    date: order.payload.date,
    status: '',
    customer: { name: customerName || '' },
    shipment,
    totalAmount: totals(rows).amount,
    items: rows.map((l, i) => ({
      id: String(i),
      description: l.description,
      product: { name: l.description },
      carton: l.carton,
      quantity: l.shipped,
      unitPrice: cartonPrice(l),
      subtotal: amount(l),
    })),
  };
  return (
    <article className={css.paper}>
      <div className={css.ref}>
        PO {order.number} · {order.finalized ? 'FINAL' : 'DRAFT'} · v{order.revision}
      </div>
      {doc === 'Produksi' ? (
        <Production order={order} />
      ) : (
        <>
          <header>
            {issuer.logo && <img src={issuer.logo} alt="Logo" />}
            <div>
              <strong>{issuer.name}</strong>
              <div>{issuer.address}</div>
            </div>
          </header>
          <h2>
            {expired
              ? 'PRODUCTS EXPIRED DATE'
              : doc === 'Packing List'
                ? 'PACKING LIST'
                : real
                  ? 'PROFORMA INVOICE'
                  : 'INVOICE'}
          </h2>
          {real ? (
            <ProformaTable invoice={invoice} showSalesCode={showSalesCode} />
          ) : (
            <>
              {expired ? (
                <p className="mb-4">Date · {date(invoice.date)}</p>
              ) : (
                <div className={invoiceStyles.export}>
                  <ShippingHeader invoice={invoice} />
                </div>
              )}
              <ShipmentTable doc={doc} rows={rows} />
            </>
          )}
          {real && (
            <div className={invoiceStyles.terms}>
              <div>
                {notes && (
                  <>
                    <b>Remark</b>
                    <br />
                    {notes}
                  </>
                )}
              </div>
              {(issuer.bank || issuer.account || issuer.holder) && (
                <div className={invoiceStyles.bank}>
                  <b>Bank Account (IDR)</b>
                  <br />
                  Account Name · {issuer.holder}
                  <br />
                  Account No. · {issuer.account}
                  <br />
                  Bank Name · {issuer.bank}
                </div>
              )}
            </div>
          )}
          <footer>
            <b>{issuer.name}</b>
            <div>
              {issuer.signature && <img src={issuer.signature} alt="Tanda tangan" />}
              {issuer.stamp && <img src={issuer.stamp} alt="Stempel" />}
            </div>
            <b>{issuer.signer}</b>
          </footer>
        </>
      )}
    </article>
  );
}
