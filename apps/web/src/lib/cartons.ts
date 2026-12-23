export type Carton = {
  code: string;
  grossKg?: number;
  grams: number;
  packs: number;
  price: number;
  width: number;
  length: number;
  height: number;
};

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
