// Both Docker builds have isolated contexts. Keep the web copy identical (checked in tests).
export type Charge = {
  name: string;
  unit: string;
  price: number;
  qty: number;
  source: string;
  date: string;
  group?: string;
  origin?: string;
};
export type Day = {
  date: string;
  activity: string;
  output: number;
  loss: number;
  used: number;
  costs: Charge[];
  note?: string;
};
export type Stage = {
  name: string;
  unit: string;
  days: Day[];
  manual?: { net: number; rate: number; used: number };
};
export type Flow = { cartonSize: number; stages: Stage[]; fees: Charge[]; manualPerPack?: number };
export const feeNames = ['Admin', 'Devaluasi', 'EMKL'];
export const feeIndex = (name: string) =>
  feeNames.findIndex((f) => f.toLowerCase() === name.trim().toLowerCase());
const value = (rows: Charge[]) => rows.reduce((a, c) => a + c.qty * c.price, 0);
const clean = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);
export function calculate(flow: Flow) {
  let rate = 0;
  const stages = flow.stages.map((stage, i) => {
    const inputPrice = rate;
    const days = stage.days.map((day) => {
      const transfer = i ? day.used * inputPrice : 0;
      const cost = transfer + value(day.costs);
      const net = clean(day.output - day.loss);
      return { ...day, transfer, cost, net, rate: net > 0 ? cost / net : 0 };
    });
    const total = (field: 'output' | 'loss' | 'cost' | 'net') =>
      days.reduce((a, d) => a + d[field], 0);
    const dailyNet = total('net');
    const dailyCost = total('cost');
    const dailyRate = dailyNet > 0 ? dailyCost / dailyNet : 0;
    const net = stage.manual?.net ?? dailyNet;
    rate = stage.manual?.rate ?? dailyRate;
    // A manual stage price includes the previous input. Do not add it again.
    const cost = stage.manual ? net * rate : dailyCost;
    const next = flow.stages[i + 1];
    const used = next?.manual?.used ?? next?.days.reduce((a, d) => a + d.used, 0) ?? 0;
    const left = clean(net - used);
    return {
      ...stage,
      days,
      inputPrice,
      dailyNet,
      dailyCost,
      dailyRate,
      cost,
      net,
      output: total('output'),
      loss: total('loss'),
      rate,
      used,
      left,
      balance: left * rate,
    };
  });
  const packing = stages.at(-1);
  const packs = packing?.net ?? 0;
  const fees = flow.fees.map((c) => ({
    ...c,
    qty: c.unit === 'karton' ? packs / flow.cartonSize : packs,
  }));
  const automaticCosts: Charge[] =
    packing && (packing.manual || packing.days.length)
      ? [
          {
            name: 'HPP Final Packing',
            date: packing.days.at(-1)?.date ?? fees[0]?.date ?? '',
            source: packing.manual ? 'Packing manual' : 'Akumulasi tahap',
            qty: packs,
            unit: 'pack',
            price: packing?.rate ?? 0,
          },
          ...fees,
        ]
      : [];
  const automaticTotal = (packing?.cost ?? 0) + value(fees);
  const automaticPerPack = packs > 0 ? automaticTotal / packs : 0;
  const manual = flow.manualPerPack;
  const perPack = manual ?? automaticPerPack;
  const total = manual == null ? automaticTotal : manual * packs;
  // A manual price already includes all final fees. Keep their breakdown in flow.fees.
  const costs: Charge[] =
    manual != null && automaticCosts.length
      ? [
          {
            name: 'HPP Final Manual',
            date: automaticCosts[0].date,
            source: 'Manual',
            unit: 'pack',
            qty: packs,
            price: manual,
          },
        ]
      : automaticCosts;
  return {
    stages,
    packs,
    fees,
    costs,
    automaticTotal,
    automaticPerPack,
    total,
    perPack,
    perCarton: perPack * flow.cartonSize,
  };
}
function incomplete(c: Charge) {
  return (
    !c.name.trim() ||
    !c.unit.trim() ||
    !c.date ||
    c.qty <= 0 ||
    c.price <= 0 ||
    c.source.startsWith('Periksa')
  );
}
export function flowIssue(flow: Flow) {
  const { stages, fees } = calculate(flow);
  if (!stages.length || !(flow.cartonSize > 0)) return 'Lengkapi tahap packing dan isi karton';
  for (const [i, s] of stages.entries()) {
    const last = i === stages.length - 1;
    if (!s.name.trim() || !s.unit.trim()) return 'Lengkapi nama dan satuan tahap';
    if (last && (s.unit !== 'pack' || s.name !== 'Packing')) return 'Tahap terakhir harus Packing';

    if (s.left < 0) return 'Pemakaian melebihi hasil bersih ' + s.name;
    if (s.manual) {
      if (!(s.net > 0 && s.rate > 0 && Number.isFinite(s.cost)))
        return 'Lengkapi hasil bersih dan HPP manual ' + s.name;
      if (last && !Number.isSafeInteger(s.net)) return 'Hasil packing harus dalam pack utuh';
      if (i ? !(s.manual.used > 0) : s.manual.used !== 0)
        return 'Periksa pemakaian tahap sebelumnya di ' + s.name;
      continue;
    }
    if (!s.days.length) return 'Tambah HPP harian atau pilih manual di ' + s.name;
    if (!Number.isFinite(s.rate) || s.cost <= 0 || s.net <= 0)
      return 'Periksa hasil dan biaya ' + s.name;
    for (const d of s.days) {
      if (!d.date || !d.activity.trim() || d.loss < 0 || d.net < 0 || d.output < 0 || d.used < 0)
        return 'Periksa tanggal, keterangan dan hasil ' + s.name;
      if (last && (!Number.isInteger(d.output) || !Number.isInteger(d.loss)))
        return 'Hasil dan susut packing harus dalam pack utuh';
      if (i ? d.used <= 0 : d.used !== 0) return 'Periksa pemakaian tahap sebelumnya di ' + s.name;
      if (d.cost <= 0 || d.costs.some((c) => incomplete(c) || c.date !== d.date))
        return 'Periksa biaya ' + s.name + ' ' + d.date;
      if (d.costs.some((c) => feeIndex(c.name) >= 0))
        return 'Pindahkan Admin, Devaluasi dan EMKL ke biaya akhir';
    }
  }
  if (
    fees.length < feeNames.length ||
    fees.some(
      (c, i) =>
        i < feeNames.length &&
        (feeIndex(c.name) !== i || !['pack', 'karton'].includes(c.unit) || incomplete(c)),
    )
  )
    return 'Periksa biaya akhir Admin, Devaluasi dan EMKL';
  const names = new Set(feeNames.map((n) => n.toLowerCase()));
  for (const c of fees.slice(feeNames.length)) {
    const key = c.name.trim().toLowerCase();
    if (incomplete(c) || !['pack', 'karton'].includes(c.unit))
      return 'Lengkapi nama, tanggal dan tarif biaya tambahan';
    if (names.has(key)) return 'Nama biaya akhir ganda · ' + c.name;
    names.add(key);
  }
  if (
    flow.manualPerPack != null &&
    (!Number.isFinite(flow.manualPerPack) || flow.manualPerPack <= 0)
  )
    return 'Isi HPP manual per pack lebih dari nol';
  return '';
}
