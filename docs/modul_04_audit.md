# Audit Modul 4 - Flexbox, Grid, dan Responsive Design

## Hasil uji viewport
| Viewport | Gejala awal | Penyebab | Perbaikan | Hasil uji ulang |
|---|---|---|---|---|
| 360 px | Navigasi/form berpotensi bertumpuk atau sempit | Elemen belum fleksibel / butuh flex-wrap | Diterapkan Flexbox wrap & Grid auto-fit | Layout rapi 1 kolom, tidak ada overflow |
| 768 px | Hero dan form masih 1 kolom | Masih menggunakan layout mobile default | Ditambahkan media query min-width: 48rem untuk 2 kolom | Hero & form terbagi 2 kolom dengan proporsional |
| 1280 px | Komponen terlalu melebar pada monitor luas | Belum ada batasan container/padding yang cukup | Pemanfaatan max-width container & Grid auto-fit | whitespace seimbang dan kartu katalog tertata rapi |

### Analisis breakpoint lanjutan
Breakpoint `min-width: 64rem` digunakan untuk layar sangat lebar agar jarak antar kartu katalog meningkat dan padding hero bertambah secara proporsional. Penyesuaian ini menjaga whitespace tetap seimbang pada desktop lebar tanpa menggunakan fixed height atau mengganggu layout mobile-first.

## Audit overflow
- Elemen yang menyebabkan overflow: Gambar/media & teks panjang pada kartu katalog (misal: Router).
- Bukti dari DevTools: Scrollbar horizontal muncul pada viewport 360px sebelum CSS dipasang.
- Aturan penyebab: Elemen media/teks memiliki ukuran tetap atau tidak mengizinkan wrapping.
- Perbaikan: Menambahkan `max-width: 100%`, `height: auto` pada media, serta `min-width: 0` dan `overflow-wrap: anywhere` pada flex/grid item.
- Hasil uji ulang: Layar 360px bersih dari horizontal scrollbar.