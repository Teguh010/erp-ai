# Rencana implementasi HPP per PO Customer

Rencana sebelumnya tersimpan di [arsip](docs/PLAN_LEGACY.md). Lingkup ini mengganti HPP Harian. HPP standar BOM dan biaya pada order produksi tetap tersedia.

## Urutan pekerjaan

1. Hapus menu, rute, API, tes khusus dan seed HPP Harian. Biarkan transaksi produksi lama tetap tersimpan.
2. Simpan riwayat harga bahan dan kemasan saat dibuat, diubah manual, atau diterima dari supplier. Catat waktu, pengguna, sumber, catatan dan referensi. Harga penerimaan per satuan stok adalah harga karton dibagi isi karton. Tampilkan tabel dan grafik.
3. Sediakan Master Biaya HPP untuk Super Admin dengan satuan, dasar jumlah, tarif, status aktif dan riwayat.
4. Buat draft berdasarkan satu PO Customer. Ambil produk, hasil packing, penggunaan bahan dan tenaga per tanggal, serta invoice real dari jumlah kirim. Tandai data yang perlu diperiksa. Gunakan tarif terakhir yang berlaku pada hari pemakaian di Jakarta. Jika belum ada riwayat, tandai harga master sebagai perkiraan.
5. Hitung biaya per baris dari jumlah × harga. Masukkan EMKL. Izinkan koreksi dan penambahan komponen. Kentang Matang dihitung mandiri dan dimasukkan manual ke Kentang Pedas. Tidak ada biaya borongan, alokasi lintas PO, mutasi stok, atau hubungan otomatis antartahap.
6. Rekap seluruh produk penjualan. Tampilkan HPP per pack, margin nominal dan persentase, admin, devaluasi serta EMKL. Hindari penghitungan ganda atas produk internal.
7. Simpan snapshot final, lindungi dari perubahan sumber dan konflik versi. Revisi membuat draft baru dengan arsip lama tetap tersedia. Filter menurut tanggal PO, nomor, customer, produk dan status.
8. Cetak detail dan rekap PDF, ekspor satu workbook Excel per PO. Tambahkan contoh PO 54 terpisah dari transaksi nyata.
9. Uji perhitungan, konversi pembelian, riwayat, revisi, ekspor, dan build. Sinkronkan skema lokal tanpa reset. Deployment production terpisah.

## Pemeriksaan penerimaan

- Perubahan harga hari ini tidak mengubah laporan final. Draft hanya diperbarui lewat tindakan pengguna.
- Laporan dengan invoice nol tidak membagi angka dengan nol. Biaya belum lengkap tidak boleh difinalisasi.
- Data latihan bisa ditambahkan ulang tanpa menggandakan PO. Tidak membuat akun demo lewat perintah khusus HPP.
