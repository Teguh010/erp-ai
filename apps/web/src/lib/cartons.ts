export type Carton = {
  code: string;
  packagingKg?: number;
  grossKg?: number;
  grams: number;
  packs: number;
  price: number;
  width: number;
  length: number;
  height: number;
};

export function automaticGross(c: Carton) {
  if (c.packagingKg == null || !Number.isFinite(c.grams * c.packs)) return undefined;
  return Number(((c.grams * c.packs) / 1000 + c.packagingKg).toFixed(9));
}

export function withPackaging(c: Carton): Carton {
  if (c.packagingKg != null) return { ...c, grossKg: automaticGross(c) };
  if (c.grossKg == null) return c;
  const packagingKg = Number((c.grossKg - (c.grams * c.packs) / 1000).toFixed(9));
  return packagingKg >= 0 ? { ...c, packagingKg } : c;
}

export type Issuer = {
  name: string;
  logo: string;
  address?: string;
  bank?: string;
  account?: string;
  holder?: string;
  signer?: string;
};

export type Shipment = {
  address?: string;
  attention?: string;
  notify?: string;
  date?: string;
  loading?: string;
  port?: string;
  destination?: string;
  container?: string;
  consignee?: string;
  phone?: string;
};

export function volume(c: Carton, quantity: number) {
  return (c.width * c.length * c.height * quantity) / 1_000_000;
}

export const formatVolume = (n: number) =>
  n.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const dimensions = (c: Carton) =>
  [c.width, c.length, c.height].map((n) => n.toLocaleString('id-ID')).join(' × ');
