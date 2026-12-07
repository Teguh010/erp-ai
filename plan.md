# Rencana update — masukan client

Sumber: masukan client (HPP krupuk mentah, HPP produksi per item, HPP harian & aktual, input invoice khusus Super Admin, PO supplier).

Dokumen ini mengurutkan pekerjaan. PO supplier **sudah ada** dan tidak dibangun ulang. Tiga permintaan HPP adalah satu mesin biaya; invoice berdiri sendiri dan dikerjakan setelah HPP.

**Status implementasi (Dec 2025):** P0–P3 sudah diimplementasi di codebase. Setelah pull, jalankan `npx prisma db push` dan `npx prisma db seed` di `apps/api`.

## Skala prioritas

| Prioritas | Item | Status sekarang | Kenapa urutan ini |
|-----------|------|-----------------|-------------------|
| **P0** | HPP krupuk mentah | Belum ada | Bahan dasar harga pokok. Barang jadi memakai krupuk mentah, jadi biaya ini harus ada lebih dulu. |
| **P1** | HPP produksi per item | Belum ada | Butuh biaya krupuk mentah + kemasan + tenaga. Order produksi dan BOM sudah ada, belum menyimpan rupiah. |
| **P2** | HPP harian dan HPP aktual | Belum ada (nama HPP di laporan packaging bukan harga pokok) | Laporan pembanding untuk cek relevansi harga jual. Bergantung pada P0 dan P1. |
| **P3** | Input invoice, hanya Super Admin | Belum ada | Alur jual sudah ada lewat sales order. Invoice dan role Super Admin adalah tambahan terpisah. |
| **Selesai** | PO untuk supplier (Purchasing) | Sudah ada | Menu Supply Chain → Suppliers & Purchase Orders. Tidak masuk sprint pembangunan. |

Pekerjaan roadmap lama di `README.md` (error handling UI, low stock, RBAC menu) tetap berlaku, tetapi **tidak menggeser** urutan di atas. Sprint berikutnya mengikuti tabel ini.

## Kondisi kode yang dipakai rencana ini

- Master produk: kategori `Barang Jadi`, `Bahan Baku`, `Bahan Tambahan`, `Kemasan`. Harga beli/jual disimpan di `Product.purchasePrice` dan `Product.salePrice` (`apps/api/prisma/schema.prisma`).
- Seed barang jadi: Sambel Bawang, Krupuk Tempe. Tidak ada barang setengah jadi.
- BOM satu resep per produk. Saat produksi dimulai, bahan terpotong `qty BOM × qty order`. Saat selesai, barang jadi bertambah sejumlah qty order. `ProductionOrder` tidak punya field biaya.
- Laporan packaging (`PackagingReport.hpp`) menghitung `hasil packaging ÷ (tenaga perempuan + tenaga laki-laki)`. Itu rasio hasil per orang, bukan rupiah. Jangan dipakai sebagai HPP harga pokok.
- Role yang ada: `ADMIN`, `WAREHOUSE_MANAGER`, `PRODUCTION_MANAGER`, `PROCUREMENT`, `ANALYST`, `USER`. Tidak ada `SUPER_ADMIN`.
- Sales: customer + sales order. Tidak ada model invoice.
- PO: `PurchaseOrder` status `DRAFT → APPROVED → RECEIVED | CANCELLED`. Terima barang menambah stok inbound. Role tulis: `ADMIN` dan `PROCUREMENT`.

## Definisi yang dipakai di semua HPP

- **HPP** = rupiah per satuan produk, bukan rasio tenaga di laporan packaging.
- **Krupuk mentah** = barang setengah jadi. Diproduksi dari bahan baku, lalu menjadi bahan pada BOM barang jadi.
- **HPP standar** = dari resep (BOM) dan harga beli master saat ini.
- **HPP aktual** = dari order produksi yang selesai: pemakaian bahan × harga beli yang berlaku, ditambah bagian tenaga.
- **HPP harian** = HPP aktual yang dikelompokkan per tanggal selesai produksi, untuk dibandingkan dengan harga jual.
- **Relevansi harga** = `salePrice − HPP`. Margin negatif atau di bawah ambang ditandai.

Angka di laporan packaging tetap disimpan, tetapi label UI diubah dari "HPP" menjadi **"Hasil per tenaga"** supaya tidak tertukar dengan harga pokok.

---

## P0 — HPP krupuk mentah

**Tujuan:** tiap produk krupuk mentah punya harga pokok per satuan, dihitung dari bahan baku di resepnya.

### Data

- Kategori baru: `Barang Setengah Jadi`.
- Seed minimal satu produk, misalnya Krupuk Mentah, plus BOM-nya (tepung, tempe, minyak, garam — menyesuaikan resep yang sudah ada untuk Krupuk Tempe).
- BOM Krupuk Tempe (barang jadi) nanti memakai Krupuk Mentah sebagai bahan, bukan mengulang seluruh bahan baku. Penyesuaian resep barang jadi dilakukan di P1 supaya P0 tidak mengubah stok barang jadi dulu.
- Tidak menambah tabel biaya di P0. HPP standar dihitung saat dibaca:

```text
HPP standar = Σ (qty bahan × purchasePrice bahan) / 1 satuan output resep
```

Qty bahan di BOM sudah berarti pemakaian per 1 satuan produk order (`production.service.ts`, `item.quantity * order.quantity`).

### API

- Perhitungan di modul production, misalnya `GET /production/products/:id/hpp`.
- Hanya untuk produk kategori Barang Setengah Jadi (dan nanti barang jadi di P1).
- Response: rincian bahan (nama, qty, harga, subtotal) dan `unitCost`.

### UI

- Di katalog bahan / halaman produksi: kartu atau kolom **HPP krupuk mentah** beserta rincian bahan.
- Produk setengah jadi bisa dibuat dan diedit seperti produk lain, kategori terkunci ke Barang Setengah Jadi.

### Selesai jika

- Krupuk mentah punya BOM dan HPP per satuan tampil di UI.
- Mengubah `purchasePrice` bahan mengubah HPP standar pada pembacaan berikutnya.
- Resep tanpa harga bahan tidak menghasilkan angka diam-diam nol tanpa peringatan.

---

## P1 — HPP produksi per item

**Tujuan:** setiap barang jadi punya HPP per satuan, dan setiap order produksi yang selesai menyimpan HPP aktual order itu.

### Data

- Tambah pada `ProductionOrder`: `materialCost`, `laborCost`, `hppUnit`, `hppTotal` (float, default 0). Diisi saat order selesai, tidak dihitung ulang diam-diam setelah itu (supaya aktual tidak berubah saat master harga diedit).
- Tarif tenaga: angka sederhana dulu, misalnya upah per orang per hari pada laporan packaging, atau satu tarif default di konfigurasi. Kalau client belum memberi tarif, simpan tenaga sebagai 0 dan tampilkan bahwa komponen tenaga belum diisi. Jangan mengarang tarif.
- BOM barang jadi memasukkan krupuk mentah (HPP-nya dari P0) plus kemasan dan bahan tambahan.
- Komponen HPP per 1 satuan barang jadi:

```text
bahan   = Σ (qty BOM × harga)
          harga krupuk mentah = HPP standar P0
          harga lain          = purchasePrice
tenaga  = (tenaga × tarif) / hasil, jika ada laporan/tarif
HPP     = bahan + tenaga
```

### API

- `GET /production/products/:id/hpp` juga untuk barang jadi, dengan rincian bahan (termasuk krupuk mentah) dan tenaga.
- Saat `completeProduction`: hitung dan simpan biaya pada order di transaksi yang sama dengan stok barang jadi.
- Response order produksi menyertakan `hppUnit` dan `hppTotal`.

### UI

- Halaman BOM / produk jadi: HPP per item dan rinciannya.
- Halaman production orders: kolom HPP aktual setelah status selesai.

### Selesai jika

- Dua barang jadi seed (Sambel Bawang, Krupuk Tempe) menampilkan HPP per satuan.
- Order yang diselesaikan menyimpan HPP dan tidak berubah bila harga beli master diubah kemudian.
- Order yang belum selesai tidak menampilkan HPP aktual.

---

## P2 — HPP harian dan HPP aktual (relevansi harga)

**Tujuan:** membandingkan HPP aktual harian dengan harga jual, supaya harga yang tidak menutup biaya terlihat.

### Data

- Tidak wajib tabel baru jika agregasi dibaca dari `ProductionOrder` yang `COMPLETED` (`completedDate`, `hppUnit`, produk, `salePrice`).
- Simpan snapshot harian hanya jika query agregasi terasa berat. Untuk volume pabrik ini, agregasi langsung cukup.

### Arti angka di layar

| Angka | Arti |
|-------|------|
| HPP aktual | `hppUnit` pada order selesai |
| HPP harian | Rata-rata tertimbang `hppTotal / total qty` untuk produk yang sama pada tanggal yang sama |
| Harga jual | `Product.salePrice` |
| Selisih | `harga jual − HPP harian` |
| Relevan | Selisih ≥ 0. Di bawah 0 ditandai. |

Filter tanggal memakai `completedDate`, bukan tanggal laporan packaging.

### API

- `GET /production/hpp/daily?from=&to=&productId=`
- Tiap baris: tanggal, produk, qty, HPP harian, HPP aktual per order (atau rata-rata jika digabung), harga jual, selisih.

### UI

- Halaman baru di Production: **HPP harian**.
- Tabel per tanggal dan produk, plus penanda harga di bawah HPP.
- Filter dari–sampai dan produk.

### Selesai jika

- Hari tanpa produksi tampil kosong, bukan HPP nol.
- Harga jual kosong ditandai "harga jual belum diisi", bukan dianggap relevan.
- Angka HPP di laporan packaging tetap ada dengan label Hasil per tenaga, dan tidak muncul di halaman ini.

---

## P3 — Input invoice (hanya Super Admin)

**Tujuan:** Super Admin bisa mencatat invoice. Role lain tidak bisa membuat, mengubah, atau menghapus invoice.

### Data

- Role baru `SUPER_ADMIN`, permissions `{ all: true, invoices: true }`.
- Akun seed terpisah, misalnya `superadmin@erp.com`. Akun `ADMIN` yang sudah ada **tidak** otomatis menjadi Super Admin.
- Model `Invoice`: nomor, tanggal, customer, sales order opsional, status (`DRAFT`, `ISSUED`, `PAID`, `CANCELLED`), total, catatan.
- Model `InvoiceItem`: produk, qty, harga, subtotal.
- Nomor invoice unik.

### API

- `POST/GET/PATCH/DELETE /sales/invoices` dengan `@Roles('SUPER_ADMIN')` pada tulis dan hapus.
- Baca boleh `SUPER_ADMIN` saja pada versi pertama, supaya invoice tidak bocor ke role lain. Kalau nanti admin boleh melihat, itu perubahan terpisah.
- Guard yang sama di UI: menu Invoice hanya untuk `SUPER_ADMIN`.

### UI

- Sales → Invoice.
- Form: customer, tanggal, item, harga, simpan. Tanpa role yang benar, menu tidak dirender dan API menolak.

### Selesai jika

- Login Super Admin bisa membuat invoice dan melihatnya di daftar.
- Login `ADMIN`, produksi, gudang, dan procurement mendapat 403 pada endpoint tulis, dan tidak melihat menu.
- Invoice tidak mengubah stok. Stok tetap lewat status sales order yang sudah ada.

---

## PO supplier — sudah selesai, tidak dibangun ulang

Yang sudah jalan:

- Master supplier.
- Buat PO: item, qty, harga satuan, volume m³, judul, tanggal kirim, catatan.
- Status Draft, Approved, Received, Cancelled.
- Received menambah stok inbound di gudang yang dipilih.
- API: `apps/api/src/modules/production/production.controller.ts` (bagian purchase order). UI: `apps/web/src/app/dashboard/supply-chain/purchase-orders/page.tsx`.

Cek sekali saat QA, bukan tugas pengembangan:

- Role `PROCUREMENT` bisa buat PO.
- Terima barang menaikkan stok bahan.
- Tidak ada pekerjaan baru kecuali client menambah aturan (approval berjenjang, lampiran, atau harga PO yang mengunci `purchasePrice`). Itu di luar masukan ini.

---

## Urutan pengerjaan

1. **P0** — kategori setengah jadi, produk krupuk mentah, BOM, endpoint dan tampilan HPP standar. Ganti label HPP di laporan packaging.
2. **P1** — HPP barang jadi dari resep (memakai HPP krupuk mentah), simpan HPP saat order produksi selesai.
3. **P2** — laporan HPP harian vs harga jual.
4. **P3** — role Super Admin dan input invoice.

P3 boleh dikerjakan paralel oleh orang lain setelah P0 dimulai, karena tidak memakai tabel HPP. Satu orang sebaiknya menyelesaikan P0 → P2 berurutan.

## Di luar rencana ini

- Mengganti harga beli master secara otomatis dari harga PO.
- Multi-level approval invoice atau PO.
- Jurnal akuntansi, pajak, dan PDF invoice.
- Tarif tenaga yang rumit (lembur, shift, borongan per aktivitas) sebelum client memberi angkanya.
- Mengubah stok lewat invoice.
