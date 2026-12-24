import { useState, useRef } from 'react';
import { Button, Input, Select } from '@/components/ui';
import { fmt, kg, pct, type ReportLine, type Reports, type Process } from '@/lib/work-reports';

type Props = {
  line: ReportLine;
  packing: boolean;
  edit: number;
  busy: boolean;
  message: string;
  close: () => void;
  save: (reports: Reports) => Promise<void>;
};
export default function ReportForm({ line, packing, edit, busy, message, close, save }: Props) {
  const production = line.reports?.production;
  const packingRows = line.reports?.packing ?? [];
  const productionRows = production?.rows ?? [];
  const pack = packingRows[edit],
    prod = productionRows[edit];
  const [process, setProcess] = useState<Process | ''>(production?.process ?? line.process ?? '');
  const bottles = process === 'processing';
  const [materials, setMaterials] = useState(() =>
    (prod?.materials ?? [{ name: '', received: 0, used: 0 }]).map((m, key) => ({ ...m, key })),
  );
  const nextKey = useRef(materials.length);
  const [people, setPeople] = useState(
    packing ? (pack ? pack.tp + pack.prs + pack.tc + pack.tk : 0) : prod ? prod.male + prod.female : 0,
  );
  const [weight, setWeight] = useState((pack?.cartons ?? 0) * kg(line));
  const [crumbs, setCrumbs] = useState(pack?.crumbs ?? 0);
  const [problem, setProblem] = useState('');
  const date = (packing ? pack : prod)?.date ?? new Date().toLocaleDateString('sv-SE');
  const target =
    production?.target ??
    (bottles ? line.packs * line.ordered : Number((line.ordered * kg(line)).toFixed(6)));
  function number(name: string, label: string, value?: number, step: number | string = 1) {
    return (
      <Input
        key={name}
        label={label}
        name={name}
        required
        type="number"
        min={name === 'hours' ? 0.01 : 0}
        max={name === 'hours' ? 24 : 10000000}
        step={step}
        defaultValue={value}
      />
    );
  }
  return (
    <form
      className="max-h-[70vh] overflow-y-auto px-1"
      onInput={(e) => {
        const f = new FormData(e.currentTarget);
        const n = (key: string) => Number(f.get(key));
        setPeople(packing ? n('tp') + n('prs') + n('tc') + n('tk') : n('male') + n('female'));
        setWeight(n('cartons') * kg(line));
        setCrumbs(n('crumbs'));
        setProblem('');
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (key: string) => String(f.get(key) ?? '').trim();
        const n = (key: string) => Number(str(key));
        if (!people) {
          setProblem('Masukkan minimal satu pekerja.');
          return;
        }
        if (packing) {
          const rows = [...packingRows];
          rows[edit] = {
            date: str('date'),
            tp: n('tp'),
            prs: n('prs'),
            tc: n('tc'),
            tk: n('tk'),
            hours: n('hours'),
            cartons: n('cartons'),
            crumbs: n('crumbs'),
          };
          void save({ packing: rows.sort((a, b) => a.date.localeCompare(b.date)) });
        } else if (process) {
          const rows = [...productionRows];
          rows[edit] = {
            date: str('date'),
            activity: str('activity'),
            start: str('start'),
            end: str('end'),
            male: n('male'),
            female: n('female'),
            oil: n('oil'),
            output: n('output'),
            waste: n('waste'),
            notes: str('notes'),
            issues: str('issues'),
            materials: (bottles ? materials : materials.slice(0, 1)).map((_, i) => ({
              name: bottles ? str('name' + i) : line.description,
              received: n('received' + i),
              used: n('used' + i),
            })),
          };
          void save({
            production: {
              process,
              supervisor: str('supervisor'),
              target: n('target'),
              rows: rows.sort((a, b) => a.date.localeCompare(b.date)),
            },
          });
        }
      }}
    >
      <fieldset disabled={busy} className="space-y-4">
        <Input required label="Tanggal" type="date" name="date" defaultValue={date} />
        {packing ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              {number('tp', 'TP · Tenaga Packing', pack?.tp ?? 0)}
              {number('prs', 'PRS · Pres', pack?.prs ?? 0)}
              {number('tc', 'TC · Tenaga Cek', pack?.tc ?? 0)}
              {number('tk', 'TK · Tenaga Kardus', pack?.tk ?? 0)}
            </div>
            <p className="text-sm font-medium">Total tenaga {people} orang</p>
            <div className="grid grid-cols-2 gap-3">
              {number('hours', 'Durasi kerja (jam)', pack?.hours, 'any')}
              {number('cartons', 'Hasil (karton)', pack?.cartons)}
              {number('crumbs', 'Remukan (kg)', pack?.crumbs ?? 0, 'any')}
              <p className="self-end rounded-lg bg-blue-50 p-2 text-sm">
                Hasil {fmt(weight)} kg
                <br />
                Remukan {pct(crumbs, weight)}
              </p>
            </div>
          </>
        ) : (
          <>
            <Select
              required
              label="Jenis proses produksi"
              disabled={!!productionRows.length}
              value={process}
              onChange={(e) => setProcess(e.target.value as Process)}
              options={[
                { value: '', label: 'Pilih proses…' },
                { value: 'frying', label: 'Penggorengan (kg)' },
                { value: 'processing', label: 'Pengolahan (botol)' },
              ]}
            />
            {process && (
              <>
                <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
                  <Input
                    required
                    name="supervisor"
                    maxLength={150}
                    label="Penanggung jawab"
                    defaultValue={production?.supervisor}
                  />
                  <div key={process}>
                    {number(
                      'target',
                      bottles ? 'Target (botol)' : 'Target (kg)',
                      target,
                      bottles ? 1 : 'any',
                    )}
                  </div>
                  <p className="col-span-2 text-xs text-gray-600">
                    Penanggung jawab dan target berlaku untuk seluruh laporan produksi produk ini dalam
                    baris PO yang dipilih.
                  </p>
                </div>
                <Input
                  name="activity"
                  label="Aktivitas"
                  required
                  maxLength={191}
                  defaultValue={prod?.activity}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    name="start"
                    label="Jam mulai"
                    type="time"
                    required
                    defaultValue={prod?.start}
                  />
                  <Input name="end" label="Jam selesai" type="time" required defaultValue={prod?.end} />
                  {number('male', 'Pekerja laki-laki', prod?.male ?? 0)}
                  {number('female', 'Pekerja perempuan', prod?.female ?? 0)}
                </div>
                <p className="text-sm font-medium">Total pekerja {people} orang</p>
                {number('oil', 'Minyak (liter)', prod?.oil ?? 0, 'any')}
                {(bottles ? materials : materials.slice(0, 1)).map((m, i) => (
                  <div key={m.key} className="grid grid-cols-2 gap-3 border-t pt-3">
                    {bottles && (
                      <div className="col-span-2 flex items-end gap-2">
                        <Input
                          required
                          name={'name' + i}
                          label="Nama bahan"
                          maxLength={191}
                          defaultValue={m.name}
                        />
                        {materials.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setMaterials(materials.filter((_, j) => j !== i));
                            }}
                          >
                            Hapus
                          </Button>
                        )}
                      </div>
                    )}
                    {number(
                      'received' + i,
                      bottles ? 'Bahan masuk (kg)' : 'Bahan keluar (kg)',
                      m.received,
                      'any',
                    )}
                    {number('used' + i, 'Bahan dipakai (kg)', m.used, 'any')}
                  </div>
                ))}
                {bottles && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={materials.length >= 100}
                    onClick={() =>
                      setMaterials([
                        ...materials,
                        { key: nextKey.current++, name: '', received: 0, used: 0 },
                      ])
                    }
                  >
                    + Tambah bahan
                  </Button>
                )}
                <div className="grid grid-cols-2 gap-3">
                  {number(
                    'output',
                    bottles ? 'Hasil (botol)' : 'Hasil (kg)',
                    prod?.output,
                    bottles ? 1 : 'any',
                  )}
                  {number('waste', 'Rusak / susut (kg)', prod?.waste ?? 0, 'any')}
                </div>
                <Input name="notes" label="Keterangan" maxLength={500} defaultValue={prod?.notes} />
                <Input name="issues" label="Kendala" maxLength={500} defaultValue={prod?.issues} />
              </>
            )}
          </>
        )}
        <div className="sticky bottom-0 space-y-2 border-t bg-white py-3">
          {(problem || message) && (
            <p role="alert" className="text-sm text-red-700">
              {problem || message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={close}>
              Batal
            </Button>
            <Button type="submit" isLoading={busy}>
              Simpan laporan
            </Button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
