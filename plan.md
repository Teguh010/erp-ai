# HPP bertahap per PO Customer

## Tujuan

Super Admin membuka PO, memilih produk, lalu melihat HPP Harian dan HPP Final pada setiap tahap. HPP harian ada di dalam produk. Menu laporan harian lama tetap dihapus. HPP standar BOM dan order produksi tetap tersedia.

## Implementasi

1. Pertahankan snapshot HPP lama, termasuk DEMO-54. Tambahkan rincian tahap opsional pada JSON produk di PoCost. Draft baru menggunakan tahapan. Revisi menyalin versi final. Perubahan sumber hanya diambil atas permintaan.
2. Sediakan metode manual dan otomatis. Pembuatan otomatis memetakan sesi laporan produksi serta packing ke tanggal aktivitas, memakai jumlah bahan, tenaga, tarif, BOM kemasan dan harga historis WIB. Beberapa sesi di hari yang sama tetap dapat ditelusuri. Pengguna memeriksa estimasi dan memasukkan jumlah yang digunakan dari tahap sebelumnya. Tahap tambahan diisi manual.
3. Izinkan tambah, ubah dan hapus tahap sebelum packing. Setiap hari berisi tanggal, keterangan, hasil bruto, susut normal, pemakaian tahap sebelumnya, bahan, tenaga, kemasan dan biaya lain. Packing selalu terakhir dengan satuan pack.
4. Hitung HPP final tahap dari jumlah biaya seluruh hari dibagi hasil bersih. Gunakan nilai penuh sebelum pembulatan untuk transfer biaya. Sisa bernilai tetap tercatat tanpa mutasi stok atau alokasi ke PO lain. Cegah susut dan pemakaian berlebih.
5. Tambahkan Admin, Devaluasi dan EMKL sekali setelah packing. Hitung HPP produk per pack dan per karton sesuai isi karton PO. Rekap memakai biaya packing beserta biaya akhir. Bandingkan dengan invoice real berdasarkan jumlah kirim. Jaga riwayat, penguncian versi final dan pemeriksaan konflik.
6. Pertahankan tab, pencarian dan semua produk. Perluas rincian web, PDF dan Excel. Tambahkan seed terpisah untuk contoh produksi bertahap tanpa mengubah PO lain. Perbarui panduan.
7. Uji rumus, validasi API, penyimpanan, versi lama, alur browser, ekspor dan build. Deployment terpisah.

## Penerimaan

- Rp6.750.000 untuk 450 kg dengan susut 10 kg menghasilkan 440 kg bersih. Pemakaian 400 kg meneruskan sekitar Rp6.136.364. Sisa 40 kg bernilai sekitar Rp613.636.
- Biaya hanya diteruskan lewat jumlah pemakaian. Jangan menjumlahkan semua total tahap ke rekap.
- Perubahan draft memperbarui biaya hilir. Harga historis versi final tidak ikut berubah.
- Seed bisa diulang. Laporan tanpa invoice tidak membagi dengan nol.
