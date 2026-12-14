import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { AxiosError } from 'axios';

const API_URL_HINT =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api';

/** Pesan error untuk axios — termasuk saat Response tab kosong (CORS / API mati) */
export function getApiErrorMessage(err: unknown, fallback = 'Terjadi kesalahan.'): string {
  const axiosErr = err as AxiosError<{ message?: string; errorCode?: string }>;
  if (axiosErr.response?.data?.message) {
    const m = axiosErr.response.data.message;
    return Array.isArray(m) ? m.join(', ') : m;
  }
  if (axiosErr.response?.status) {
    return `HTTP ${axiosErr.response.status}`;
  }
  if (axiosErr.code === 'ERR_NETWORK' || !axiosErr.response) {
    return `Tidak bisa menghubungi API (${API_URL_HINT}). Pastikan API jalan (npm run start:dev di apps/api). Kalau pakai port lain untuk Next (mis. 3002), restart API setelah ubah CORS — atau buka http://localhost:3001/login.`;
  }
  if (axiosErr.message) return axiosErr.message;
  return fallback;
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(date));
}

export function formatDateTime(date: string | Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    // Production Order
    PLANNED: 'bg-blue-100 text-blue-800',
    IN_PROGRESS: 'bg-yellow-100 text-yellow-800',
    COMPLETED: 'bg-green-100 text-green-800',
    CANCELLED: 'bg-red-100 text-red-800',
    // Purchase Order
    DRAFT: 'bg-gray-100 text-gray-800',
    SENT: 'bg-blue-100 text-blue-800',
    CONFIRMED: 'bg-purple-100 text-purple-800',
    RECEIVED: 'bg-green-100 text-green-800',
    // Stock Movement
    IN: 'bg-green-100 text-green-800',
    OUT: 'bg-red-100 text-red-800',
    ADJUSTMENT: 'bg-yellow-100 text-yellow-800',
    TRANSFER: 'bg-blue-100 text-blue-800',
  };
  return colors[status] || 'bg-gray-100 text-gray-800';
}
