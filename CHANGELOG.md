# Changelog

## 2.2.3 - Konektivitas Wilayah Lebih Stabil

### Perbaikan

- **Jalur pelayaran tidak lagi putus karena satu sel pesisir direbut:** bila ujung jalur jatuh ke musuh, jalur otomatis pindah ke pesisir terdekat yang masih dimiliki. Pulau seberang tetap terhubung ke ibu kota.
- **Batas 12 jalur pelayaran kini lunak:** hanya jalur yang redundan yang dibuang. Jalur yang benar-benar menghubungkan pulau tidak pernah dipotong, sehingga wilayah tidak mendadak berubah menjadi terputus saat pemain melakukan banyak pendaratan.
- **Ibu kota otomatis pindah bila terkurung:** jika ibu kota masih hidup tetapi komponennya terpisah dari sebagian besar wilayah, pusat pemerintahan berpindah ke komponen terbesar. Ini mencegah kasus satu sel ibu kota bertahan sementara ratusan sel lain dianggap terputus, kehilangan pendapatan, lalu memberontak.
- **Notifikasi ibu kota berpindah** ditambahkan agar pemain tahu mengapa pusat pemerintahan berpindah.
- Pendaratan dari pesisir yang sudah direbut tetap membuat jalur pelayaran ke pantai baru, bukan diam-diam memutus hubungan.

### Pengujian

- Tes regresi baru: jalur pelayaran pindah pesisir saat ujungnya direbut, ibu kota terkurung otomatis pindah, dan 14 pendaratan pulau terpisah tetap terhubung semua.
- `npm run typecheck`, `npm test` (72 tes), dan `npm run build` lulus.

## 2.2.2 - Ibu Kota Pindah ke Wilayah Utama

### Perbaikan

- **Wilayah tidak lagi mendadak terputus setelah ibu kota direbut:** ibu kota baru sekarang selalu dipilih di komponen wilayah **terbesar** (termasuk pulau yang tersambung jalur pelayaran), bukan sel yang kebetulan paling dekat titik tengah. Sebelumnya ibu kota bisa mendarat di kantong kecil sehingga seluruh wilayah utama tiba-tiba dianggap terputus, kehilangan pendapatan, dan berisiko memberontak.
- **Ibu kota yang terkurung bangunan:** bila seluruh komponen terbesar sudah penuh bangunan, satu sel terdekat dibersihkan agar ibu kota baru tetap bisa berdiri.
- **Umur keterputusan tidak diwarisi:** sel yang baru direbut langsung mengatur ulang `cutAge`, sehingga wilayah yang berpindah tangan tidak bisa langsung memberontak atau ditinggalkan karena riwayat pemilik lama.

### Pengujian

- Tes regresi baru (`tests/connectivity.test.mjs`): ibu kota baru tidak boleh mendarat di pulau kecil di tengah cincin wilayah, dan harus berada di komponen terbesar walau ada beberapa kantong.
- Simulasi bot jangka panjang di 7 seed: 268 relokasi ibu kota, **0** relokasi ke komponen yang bukan terbesar.
- `npm run typecheck`, `npm test`, dan `npm run build` lulus.

## 2.2.1 - Panel Diplomasi Ramah HP

### Perbaikan

- **Tutup panel diplomasi jauh lebih mudah di HP:** ketuk area di luar panel (scrim gelap), geser header ke bawah, tekan **Esc**, atau tombol **✕** yang kini lebih besar (44×44 px).
- **Header panel diplomasi lengket (sticky):** tombol tutup selalu terlihat walau daftar negara di-scroll panjang.
- **Panel tidak lagi menutupi dock tanpa jalan keluar:** dock tetap di belakang scrim dan bisa diakses lagi setelah panel ditutup.
- **Panel bangun & riset** juga memakai header lengket dengan tombol tutup besar di layar sentuh.
- **Tumpang-tindih panel dirapikan:** membuka Bangun, Riset, Benteng, Kapal, atau Nuklir otomatis menutup panel diplomasi (dan sebaliknya).
- **Menu HP & kartu statistik** menutup otomatis saat mengetuk area lain, sehingga tidak ada panel yang tertinggal terbuka.
- Ketukan di peta saat panel diplomasi terbuka hanya menutup panel, tidak ikut memicu serangan.

### Pengujian

- Diverifikasi di Firefox headless ukuran layar HP (390×844): scrim, tombol tutup 44×44, header sticky saat scroll, gestur geser bawah, Esc, dan ketuk peta di desktop.
- `npm run typecheck`, `npm test` (63 tes), dan `npm run build` lulus.

## 2.2.0 - Riset & Teknologi

### Baru

- **Lima teknologi permanen:** Pertanian Intensif (+20% emas), Wajib Militer (+12% batas pasukan), Industrialisasi (biaya bangunan -12%), Logistik (pemulihan moral +50%, kerugian moral -25%), dan Roket (biaya nuklir -25%, pendinginan -30%).
- **Panel Riset:** tombol HUD **Riset** dan pintasan **R**, daftar biaya/efek, status "Sudah diteliti", serta indikator **Riset n/5** di kartu statistik.
- **Perintah & event baru:** `tech` untuk multiplayer beserta event riset yang masuk feed permainan.
- **Bot riset:** bot membeli teknologi sesuai watak (perang, pembangunan, diplomasi, atau seimbang) dengan jeda agar ekonomi tidak habis.
- **Simpan & lanjutkan:** teknologi ikut tersimpan, dipulihkan, dan dihitung dalam checksum deterministik. Save lama tanpa data teknologi tetap dapat dimuat.

### Pengujian

- Tes riset: pemotongan emas, penambahan teknologi, penolakan riset ganda/emas kurang, dan event.
- Tes efek: pendapatan emas, batas pasukan, biaya bangunan, biaya/pendinginan nuklir, serta pemulihan moral.
- Tes save/restore mempertahankan teknologi dan tetap deterministik, termasuk fallback untuk save lama.

## 2.1.0 - Tautan Pengaturan

### Baru

- **Bagikan pengaturan:** tombol **Salin tautan** di layar setup menyalin URL berisi seed, peta, ukuran, gaya, jumlah bot, kesulitan, bangsa, dan doktrin.
- **Setup dari tautan:** membuka tautan pengaturan langsung menampilkan layar setup dengan nilai yang sama.
- **Validasi tautan:** nilai yang tidak dikenal diabaikan, jumlah bot dibatasi 1–15, dan seed dibersihkan menjadi maksimal 9 digit.

### Pengujian

- Tes unit untuk parsing, sanitasi, dan bolak-balik query pengaturan.

## 2.0.0 - Ekonomi, Bangunan & Nuklir

### Baru

- **Ekonomi emas:** emas mengalir dari wilayah terhubung, tambang, dan bangunan. Emas dipakai untuk membangun serta meluncurkan nuklir.
- **Lima bangunan baru:** Kota, Pabrik, Pelabuhan, Silo Rudal, dan SAM.
  - Kota menambah batas pasukan dan emas.
  - Pabrik menambah pemasukan emas.
  - Pelabuhan menambah kapal, jangkauan, dan mengurangi kerugian pelayaran.
  - Silo membuka serangan nuklir.
  - SAM mencegat nuklir dalam radius tertentu.
- **Nuklir:** biaya emas, pendinginan, waktu terbang, radius ledakan, dan **radiasi** selama 90 detik yang memblokir serangan serta pendaratan.
- **Doktrin bangsa:** Seimbang, Militaris, Industrialis, Maritim, Diplomat, dan Populis.
- **AI ekonomi & nuklir:** bot membangun kota/pabrik/pelabuhan, memakai doktrin dari wataknya, dan meluncurkan nuklir secara strategis.
- **UI baru:** bar emas di HUD, panel bangun (tombol **G**), mode nuklir (tombol **N**), tooltip sel, pratinjau bangunan/ledakan, ikon bangunan di peta dan minimap.
- **Efek visual:** overlay radiasi, lintasan rudal, ledakan nuklir, dan pratinjau jangkauan.
- **Event multiplayer & feed:** bangunan selesai/direbut/dihancurkan, peluncuran nuklir, intersepsi SAM, radiasi, dan hadiah emas.

### Perubahan

- Snapshot/restore dan checksum mencakup bangunan, nuklir, radiasi, emas, serta statistik baru.
- Perintah jaringan baru divalidasi: `build`, `nuke`, dan `gift`.
- Hasil akhir menampilkan emas dan jumlah bangunan.
- Dokumentasi README dan panduan dalam game diperbarui untuk semua sistem baru.

### Catatan kompatibilitas

- Ambang dominasi tetap 60% agar perilaku voting dan pengujian lama tidak berubah.
- Mekanik benteng lama tetap tersedia di samping bangunan baru.
