# Audit Modul 3 - CSS dan Box Model

## Temuan sebelum perbaikan

| Elemen | Gejala | Aturan/box model yang ditemukan | Perbaikan |
| --- | --- | --- | --- |
| Stylesheet global | CSS lama berada dalam komentar, sedangkan CSS aktif memakai palet biru yang berbeda | Dua sistem token warna dan dua pola naming hidup berdampingan | Mengaktifkan satu sistem token dengan palet bawaan lama: `#ffa800`, `#835400`, `#f2f4f6`, `#222222`, dan `#555555` |
| Header dan navigasi | Selector `nav a` terlalu umum dan class `brand` kurang spesifik | Aturan elemen global mudah memengaruhi navigasi baru | Menggunakan `.site-header`, `.site-navigation`, dan `.site-brand` |
| Katalog | HTML memakai `.card*`, tetapi CSS aktif hanya menyediakan `.equipment-card` | Selector tidak cocok sehingga grid, gambar, dan kartu tidak mendapat aturan yang diharapkan | Menggunakan `.equipment-grid`, `.equipment-card`, `.equipment-image-frame`, dan `.equipment-image` |
| Form input | Input berukuran `width: 100%` dengan padding dan border | Tanpa `border-box`, ukuran total dapat melebihi lebar fieldset | `box-sizing: border-box` diterapkan pada semua elemen dan pseudo-element |

## Audit cascade dan specificity

1. Aturan yang tumpang tindih: blok CSS lama yang dikomentari mendefinisikan `.brand`, `.card`, `.btn-primary`, dan `.form-group`, sedangkan HTML dan CSS aktif menggunakan nama yang berbeda.
2. Aturan yang menang setelah perbaikan: selector komponen spesifik seperti `.loan-form fieldset`, `.form-field input`, dan `.site-navigation a`.
3. Alasan: selector baru memiliki konteks komponen yang jelas dan tidak bergantung pada selector elemen global seperti `nav a` atau `input`.
4. Penyederhanaan selector: aturan yang sama untuk input digabung melalui `.form-field input`, `.form-field select`, dan `.form-field textarea`; state keyboard memakai `:focus-visible` tanpa `!important`.

## Audit box model

- Elemen yang diperiksa: header, kartu peralatan, fieldset, dan kontrol form.
- Content: lebar elemen mengikuti container; grid kartu memakai kolom minimal `220px`.
- Padding: header `1rem 1.5rem`, kartu `1.25rem`, fieldset `1rem`, dan input `0.6rem`.
- Border: kartu dan fieldset memakai border `1px`; input memakai `1px solid var(--color-input-border)`.
- Margin: jarak antar section dan field memakai token spacing atau nilai lokal yang konsisten.
- Perbaikan yang dilakukan: global `border-box`, lebar input `100%`, textarea responsif, grid `auto-fit`, dan breakpoint header pada lebar `700px`.

## Setelah perbaikan

- [x] Stylesheet termuat pada seluruh halaman.
- [x] `box-sizing` diterapkan secara konsisten.
- [x] Warna dan spacing utama menggunakan custom property.
- [x] Kartu dan form memiliki box model yang dapat dijelaskan.
- [x] Focus state terlihat saat menggunakan keyboard melalui `:focus-visible`.
- [x] Tidak ada penggunaan `!important` untuk menutupi konflik.
- [x] Layout memiliki breakpoint mobile dan tidak menetapkan lebar tetap pada input.
- [x] Semua class presentasional HTML memakai naming semantik yang konsisten.
- [x] Badge status memiliki modifier semantik dan warna berbeda untuk stok/kondisi.
- [x] Hover dan focus link/button menggunakan pola interaksi yang konsisten.
- [x] Spacing utama menggunakan custom property bertingkat tanpa perubahan HTML tambahan.

## Refleksi singkat

1. Konflik utama berasal dari selector lama yang masih terdokumentasi sebagai komentar dan selector aktif yang tidak cocok dengan class pada HTML. Pemisahan berdasarkan komponen membuat cascade lebih mudah dilacak.
1. Masalah box model paling mudah dipahami pada input: `width: 100%` harus dihitung bersama padding dan border agar tidak melewati fieldset.
1. Untuk Modul 4, pola token warna, `border-box`, `:focus-visible`, dan naming berbasis komponen dapat dipakai kembali sebagai fondasi layout yang konsisten.

## Validasi

- `get_errors` pada seluruh HTML dan `src/styles.css`: tidak ada error diagnostik.
- Pemeriksaan pencarian selector: tidak ada lagi class lama seperti `.hero-title`, `.card-grid`, `.form-group`, `.btn-primary`, atau `.sr-only` yang dipakai.
- Implementasi challenge bertingkat: badge status, interaksi hover/focus, dan token `--space-1` sampai `--space-8` sudah diterapkan.
- Build Vite: perlu dijalankan dari direktori `frontend` setelah perubahan ini.
