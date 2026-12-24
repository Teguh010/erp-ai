import { redirect } from 'next/navigation';

export default function StockIndexPage() {
  redirect('/dashboard/inventory/products/materials');
}
