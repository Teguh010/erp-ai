# AI-Powered ERP

Monorepo ERP for manufacturing (e.g. snack food plants) with **Inventory**, **Production**, **Supply Chain**, **Sales**, and **AI Assistant** modules.

| Layer | Stack | Folder |
|-------|--------|--------|
| Backend API | NestJS, Prisma, MySQL | [`apps/api`](./apps/api) |
| Frontend | Next.js | [`apps/web`](./apps/web) |
| Database & cache (local) | MySQL 8, Redis | [`docker-compose.yml`](./docker-compose.yml) |

Deeper architecture notes: [`TECHNICAL_DOCUMENTATION.md`](./TECHNICAL_DOCUMENTATION.md).

**Baru pertama menggunakan ERP?** [Unduh panduan pemula](./apps/web/public/PANDUAN_PEMULA.html), buka di browser, lalu pilih Cetak atau simpan PDF jika diperlukan.

**Employee onboarding (ID):** [Full guide](./docs/NEW_EMPLOYEE_GUIDE.md) · [1-page cheat sheet](./docs/ONBOARDING_CHEATSHEET.md) · [Export to PDF for Trello](./docs/HOW_TO_EXPORT_PDF.md)

---

## Prerequisites

- **Git**
- **Node.js 20+** (LTS recommended)
- **npm**
- **Docker Desktop** (or Docker Engine + Docker Compose) for MySQL

```bash
node -v
npm -v
docker compose version
```

---

## Run locally

### 1. Clone & start infrastructure

```bash
git clone <repository-url> erp
cd erp
docker compose up -d
```

Docker starts:

| Service | Host | Default credentials |
|---------|------|---------------------|
| MySQL | `localhost:3306` | DB: `erp_db`, user: `root`, password: `rootpassword` |
| Redis | `localhost:6379` | No password (optional, used for cache) |

Check status:

```bash
docker compose ps
```

### 2. Backend API (`apps/api`)

```bash
cd apps/api
npm install
```

Create `.env` (copy from [`.env.example`](./apps/api/.env.example)):

```bash
cp .env.example .env
```

Set at least `DATABASE_URL` and `JWT_SECRET` as needed.

Sync the database and seed sample data:

```bash
npx prisma generate
npx prisma db push
npx prisma db seed
```

### Sinkronisasi katalog latihan

Setelah deploy API dan frontend terbaru, jalankan dari terminal API Coolify di `/app` atau dari `apps/api` di lokal.

```bash
npm run seed:catalog
```

Perintah ini menambahkan data latihan ke master aktif. Gunakan jika data simulasi memang diinginkan di database tujuan. Tidak memerlukan reset, akun baru, migrasi tambahan atau seed penuh. Bila daftar lama masih tampil, muat ulang setelah cache daftar produk kedaluwarsa (sekitar satu menit).

- **Produk** memuat 12 produk jual PO 54, Keripik Pisang, Sambal Mangga, Sambel Bawang, Palm Sugar dan Coconut Sugar. Ejaan Krupuk Tempe dan Kerupuk Tempe mengacu pada produk yang sama. Kentang Matang adalah tahap internal.
- **HPP per PO → DEMO-KATALOG** memuat 17 contoh dengan 10 karton per produk. Angka ilustrasi memakai harga per pack dari PO 54 bila tersedia, ukuran dari contoh invoice dan packing list, serta asumsi untuk data yang belum tersedia. Kemplang, Singkong dan Sambal Kemangi memakai ukuran simulasi. Berat kemasan contoh 0,8 kg per karton. Periksa sebelum digunakan untuk produksi, pembelian maupun penjualan.
- **Bahan & Kemasan → Riwayat** menyediakan grafik simulasi untuk item baru. Catatan harga awal masuk ke master, titik simulasi hanya tampil pada grafik. Harga lama, BOM terisi dan stok tidak ditimpa. BOM per karton adalah simulasi dengan jumlah bulat. Bahan pecahan kecil tetap ada di contoh HPP harian. BOM standar dan biaya aktual per PO dapat berbeda.
- Draft latihan DEMO-54, DEMO-59 dan DEMO-TAHAP ditambahkan jika belum tersedia. Referensi produk yang kosong pada draft latihan tersebut dan contoh PO 60 yang dikenali akan dilengkapi. PO atau HPP final dilewati. Nilai historis dan laporan tetap dipertahankan. Nama master ambigu atau satuan tidak cocok perlu diperiksa jika transaksi seed dibatalkan.

### HPP per PO (Super Admin)

Setelah skema dan Prisma Client diperbarui, pilih salah satu perintah dari `apps/api` bila diperlukan.

- `npm run seed:costs -- --rates-only` menambahkan tarif contoh yang belum ada. Periksa harga dan satuan di **Production → Master Biaya HPP** sebelum digunakan. Tarif juga bisa diisi manual tanpa seed.
- `npm run seed:costs` menambahkan tarif contoh dan draft latihan **DEMO-54**. Nomor yang sudah ada dilewati. Data pengiriman, tanggal, berat dan dimensi PO ini hanya ilustrasi. Jangan gunakan untuk dokumen pengiriman nyata.

- `npm run seed:stages` menambahkan satu draft **DEMO-TAHAP** untuk Kerupuk Tempe. Seed ini melewati PO yang sudah ada, tidak mengubah stok, akun, maupun tarif. Tidak ada migrasi untuk tahapan karena data tersimpan pada snapshot HPP.

Buka **Production → HPP per PO → Buat HPP**. Pilih **Otomatis** untuk mengambil laporan dan harga historis atau **Manual** untuk mengisi sendiri. Kedua metode memakai produk dan invoice dari PO. Untuk latihan pilih **DEMO-TAHAP → Lanjutkan → Kerupuk Tempe**.

1. Sesuaikan tahapan produk. Klik **Sisipkan sebelumnya** untuk menambahkan Kerupuk Mentah sebelum penggorengan. Gunakan **Tambah tahap sebelum packing** untuk menambahkan proses sesudahnya. Untuk Kentang Pedas, buat tahap Kentang Matang, Pemberian Bumbu lalu Packing.
2. Buka **HPP Harian**. Isi tanggal, aktivitas, hasil bruto, susut normal dan biaya. Masukkan jumlah pemakaian dari tahap sebelumnya. Sistem mengambil harga per satuannya dari HPP Final tahap tersebut. Bila bahan yang sama sudah diimpor, pilih **Pakai hasil tahap sebelumnya** untuk memindahkan jumlahnya dan menghapus baris biaya langsung. Pastikan satuannya cocok.
3. Periksa **HPP Final**. Perhitungan memakai total biaya dibagi total hasil bersih seluruh hari. Sisa bernilai tetap ada di tahap asal. Susut normal mengurangi pembagi. Sisa tidak membuat mutasi gudang.
4. Packing memakai pack. Kuantitas dari laporan packing = karton × isi karton. Remukan dalam kg tetap berupa catatan. Susut pada pengolahan dengan hasil botol perlu diisi dalam botol. Cek apakah hasil yang dimasukkan di laporan masih bruto agar susut tidak dikurangi dua kali.
5. Di **HPP Final Produk**, periksa Admin, Devaluasi dan EMKL per pack atau karton. Sistem menggunakan biaya packing kumulatif ditambah ketiga biaya akhir satu kali. Invoice memakai jumlah kirim × isi karton × harga per pack. Margin = invoice − total biaya produk.
6. Simpan draft, periksa rekap lalu finalisasi. Unduh Excel atau cetak PDF. Revisi membuat salinan baru. Memulai ulang atau mengambil ulang laporan mengganti input di layar, termasuk tahap tambahan. Unduh Excel sebelum melanjutkan.

Mode otomatis merangkum sesi pada tanggal yang sama. Satu proses dari Laporan Produksi menjadi satu tahap awal. Tahap tambahan dan jumlah bahan yang diteruskan diisi manual. Periksa tenaga bila orang yang sama ikut beberapa sesi. Harga diambil dari catatan terakhir sampai akhir tanggal pemakaian (WIB). Biaya akhir memakai tanggal packing terakhir saat draft otomatis dibuat. Periksa perkiraan bila belum ada riwayat. Tarif master yang berubah tidak mengubah versi final.

Dokumen terdahulu seperti DEMO-54 tetap memakai format lama sampai pengguna memilih memulai ulang. Perhitungan kedua aplikasi ada di `apps/api/src/modules/production/stage-cost.ts` dan `apps/web/src/lib/stage-cost.ts` karena konteks Docker terpisah. Tes kesamaan memeriksa kedua berkas dalam monorepo.

### PO Customer (Super Admin)

Dari `apps/api`, jalankan `npm run seed:po` pada database latihan setelah sinkronisasi skema untuk menambahkan contoh PO 60. Nomor PO 60 yang sudah ada akan dilewati. Buka **Sales → PO Customer → Detail**. Profil PT yang disimpan dari menu ini tersedia untuk seluruh Super Admin di database yang sama. Invoice terpisah tetap di menu Invoice.

Jumlah pesanan dan jumlah kirim dicatat terpisah. Produksi aktual mengikuti jumlah karton pada **Production → Laporan Packing**. Laporan pertama menggantikan angka aktual manual sebelumnya. Catatan penggorengan dan pengolahan di **Production → Laporan Produksi** dihitung dalam kg dan botol. Kedua laporan disimpan per baris PO dan tidak mengubah stok. PO final perlu direvisi sebelum catatan diubah.

Dari `apps/api`, jalankan `npm run seed:reports` untuk menambahkan draft **DEMO-59** beserta laporan produksi dan packing tiga produk. Seed ini melewati nomor yang sudah ada dan tidak mengubah stok.

Jenis proses di **Inventory → Produk** membutuhkan kolom opsional `Product.productionProcess`. Jalankan sinkronisasi skema sesuai metode deployment API sebelum memakai fitur ini. Laporan lama tetap tersedia melalui **Laporan lama tanpa PO**.

Harga Invoice Real dan Invoice FWD memakai harga per pack yang sama. Empat dokumen pengiriman hanya menampilkan baris dengan jumlah kirim positif. Isi berat kemasan (kg) per varian di Produk. Saat ditambahkan ke PO, berat kotor per karton dihitung dari gram per pack × isi karton ÷ 1.000 + berat kemasan. Untuk PO lama, lengkapi kemasan lewat Edit PO. Hasil timbang opsional menggantikan hitungan otomatis sampai dikosongkan. Isi best before sebelum finalisasi. Gunakan **Buat revisi** untuk mengubah dokumen final tanpa menimpa arsip sebelumnya.

Run the API in development mode (gunakan Node **20 LTS** — lihat `.nvmrc`):

```bash
npm run start:dev
```

Tidak perlu menghapus `dist/` atau `tsconfig.build.tsbuildinfo` manual sebelum dev; `npm run build` lalu `start:dev` juga aman.

If successful:

- API: [http://localhost:3000/api](http://localhost:3000/api)
- Swagger: [http://localhost:3000/docs](http://localhost:3000/docs)

Keep this terminal running.

### 3. Frontend (`apps/web`)

Open a new terminal:

```bash
cd apps/web
npm install
```

Create `.env.local` (copy from [`.env.example`](./apps/web/.env.example)):

```bash
cp .env.example .env.local
```

**Ports:** The API defaults to **3000**. Next.js also defaults to **3000**, so run the web app on **3001**:

```bash
npm run dev -- -p 3001
```

Open [http://localhost:3001](http://localhost:3001) and sign in.

Ensure `apps/api/.env` includes:

```env
CORS_ORIGIN=http://localhost:3001
```

---

## Test accounts (after `prisma db seed`)

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@erp.com` | `password123` |
| Warehouse | `warehouse@erp.com` | `password123` |
| Production | `production@erp.com` | `password123` |
| Super Admin (invoice only) | `superadmin@erp.com` | `password123` |

`ADMIN` dan `SUPER_ADMIN` berbeda: hanya Super Admin yang boleh **Sales → Invoice**.

---

## Daily dev workflow

```bash
# Terminal 1 — from repo root
docker compose up -d

# Terminal 2 — API
cd apps/api && npm run start:dev

# Terminal 3 — Web
cd apps/web && npm run dev -- -p 3001
```

---

## Optional features

| Feature | Environment | Notes |
|---------|-------------|--------|
| Redis cache | `REDIS_HOST=localhost` in `apps/api/.env` | If Redis is missing or unreachable → in-memory cache |
| AI Assistant | `GROQ_API_KEY` in `apps/api/.env` | Without a key, chat shows a configuration message |
| Notifications (BullMQ) | Module disabled in API | Not required for local dev |

---

## Troubleshooting

**Port 3306 already in use**  
Another MySQL instance is using the port. Stop it or change the mapping in `docker-compose.yml` (e.g. `3307:3306`) and update `DATABASE_URL`.

**`DATABASE_URL is not set`**  
`.env` must live in `apps/api/`, not only at the repo root.

**CORS / frontend cannot sign in**  
- API runs on port `3000`
- `CORS_ORIGIN=http://localhost:3001` in `apps/api/.env`
- `NEXT_PUBLIC_API_URL=http://localhost:3000/api` in `apps/web/.env.local`
- Restart the API after changing `.env`

**Web and API both on port 3000**  
Run the web app with `npm run dev -- -p 3001`.

**Reset local database (wipe all data)**

```bash
docker compose down -v
docker compose up -d
cd apps/api
npx prisma db push
npx prisma db seed
```

---

## Useful commands

```bash
# API (from apps/api)
npm run test
npm run test:e2e
npm run build
npm run start:prod

# Web (from apps/web)
npm run build
npm run start
```

---

## Roadmap & TODO

High-level status for planning (e.g. Trello). Move items to **In progress** when work starts.

### Done

- Monorepo: NestJS API + Next.js dashboard
- MySQL/Prisma, Docker Compose (MySQL + Redis), seed data
- Auth (JWT) + role guards on API (`ADMIN`, `WAREHOUSE_MANAGER`, `PROCUREMENT`, etc.)
- **Inventory:** warehouses, products, stock levels, movements, dashboard stats
- **Production:** BOM, production orders (material use / finished goods), packaging reports
- **Supply chain:** suppliers, purchase orders, receiving → inbound stock
- **Sales:** customers, orders, shipping → outbound stock
- **AI:** chat & analysis (Groq); optional `GROQ_API_KEY`
- API: global exception filter, validation, Swagger, rate limiting, Redis cache fallback
- Local setup docs (this README + `.env.example`)

### In progress

_None — add the card you are actively working on._

Suggested next picks:

- Frontend error handling (boundaries, query `isError`, mutation feedback)
- Inventory RBAC & low-stock alerts

### Pending (near-term)

| Priority | Task |
|----------|------|
| P0 | Frontend resilience: `error.tsx`, normalize API error messages, toasts for failed mutations |
| P0 | Query error states on main pages (dashboard, inventory, PO, sales) — avoid silent empty UI |
| P1 | Low stock / reorder level (API + UI; `getLowStockItems` is currently a no-op) |
| P1 | Frontend RBAC: hide menus and actions by role |
| P1 | Warehouse staff role (narrower permissions than `WAREHOUSE_MANAGER`) |
| P2 | Inter-warehouse stock transfer |
| P2 | Stock opname workflow (adjustment + optional approval) |
| P2 | Use `reservedQty` for sales/production reservations |
| P3 | Enable `NotificationsModule` when Redis is available |
| P3 | Align UI fields with API/schema (e.g. warehouse `code`) |
| P3 | Prisma baseline migrations for production (not only `db push`) |

### Backlog

- Batch/lot traceability, SKU/barcode, vendor portal, logistics tracking
- Reports/exports (PDF/Excel), demand forecasting
- Optional supply-chain audit trail (e.g. hashed events) if compliance requires it
- E2E tests (Playwright/Cypress), fuller CI for `apps/web`
- i18n (UI is mixed EN/ID today)

### Viewing data

```bash
cd apps/api
npx prisma studio
```

---

## Project structure

```
erp/
├── docker-compose.yml
├── apps/
│   ├── api/          # NestJS + Prisma
│   │   └── prisma/   # schema, migrations, seed
│   └── web/          # Next.js dashboard
└── TECHNICAL_DOCUMENTATION.md
```
