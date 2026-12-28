'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/utils';
import { fmt, type Master, type Rate } from '@/lib/costs';
import History from '../costs/History';
import css from '../costs/style.module.css';
const basis: Record<string, string> = {
  pack: 'Pack hasil packing',
  carton: 'Karton hasil packing',
  male: 'Pekerja laki-laki per sesi',
  female: 'Pekerja perempuan per sesi',
  manual: 'Input manual',
};
const empty: Rate = { revision: 0, name: '', unit: 'pack', price: 0, basis: 'pack', active: true };
export default function Page() {
  const { data, isError, refetch } = useQuery({
    queryKey: ['costMaster'],
    queryFn: () => api.costs<Master>('/master'),
  });
  const [rate, set] = useState<Rate | null>(null),
    [busy, wait] = useState(false);
  return (
    <main className={css.page}>
      <div>
        <h1>Master Biaya HPP</h1>
        <p>
          Tarif aktif berlaku saat membuat atau mengambil ulang data HPP. Periksa jumlah pekerja jika
          satu orang ikut beberapa sesi pada hari yang sama.
        </p>
      </div>
      <div className={css.bar}>
        <button className={css.primary} onClick={() => set(empty)}>
          + Tambah tarif
        </button>
      </div>
      {rate && (
        <form
          className={css.card}
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            try {
              await api.costs('/rates', rate);
              set(null);
              await refetch();
            } catch (err) {
              alert(getApiErrorMessage(err));
            } finally {
              wait(false);
            }
          }}
        >
          <h2>{rate.id ? 'Ubah' : 'Tambah'} tarif</h2>
          <div className={css.bar}>
            <label>
              Nama
              <input
                required
                value={rate.name}
                onChange={(e) => set({ ...rate, name: e.target.value })}
              />
            </label>
            <label>
              Dasar jumlah
              <select value={rate.basis} onChange={(e) => set({ ...rate, basis: e.target.value })}>
                {Object.entries(basis).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Satuan
              <input
                required
                value={rate.unit}
                onChange={(e) => set({ ...rate, unit: e.target.value })}
              />
            </label>
            <label>
              Harga (Rp)
              <input
                type="number"
                min="0"
                step="any"
                required
                value={rate.price}
                onChange={(e) => set({ ...rate, price: Number(e.target.value) })}
              />
            </label>
            <label>
              Catatan
              <input value={rate.note || ''} onChange={(e) => set({ ...rate, note: e.target.value })} />
            </label>
            <label>
              Aktif
              <input
                type="checkbox"
                checked={rate.active}
                onChange={(e) => set({ ...rate, active: e.target.checked })}
              />
            </label>
          </div>
          <div className={css.bar}>
            <button disabled={busy} className={css.primary}>
              Simpan
            </button>
            <button type="button" onClick={() => set(null)}>
              Batal
            </button>
          </div>
        </form>
      )}
      <div className={css.card}>
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                {['Nama', 'Dasar jumlah', 'Satuan', 'Harga (Rp)', 'Status', 'Aksi'].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.rates.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{basis[r.basis]}</td>
                  <td>{r.unit}</td>
                  <td>{fmt(r.price)}</td>
                  <td>{r.active ? 'Aktif' : 'Nonaktif'}</td>
                  <td>
                    <button onClick={() => set(r)}>Ubah</button>{' '}
                    <History id={r.id!} kind="rate" unit={r.unit} name={r.name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data?.rates.length &&
          (isError
            ? 'Gagal memuat tarif'
            : data
              ? 'Belum ada tarif. Tambahkan EMKL per pack sebelum finalisasi.'
              : 'Memuat…')}
      </div>
    </main>
  );
}
