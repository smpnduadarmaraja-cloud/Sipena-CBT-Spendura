# Panduan Pengguna & Administrator SIPENA CBT

## 1. Peran Pengguna
- **Administrator (`admin`)**: Mengelola identitas sekolah (termasuk mengisi Nama & NIP Kepala Sekolah resmi pada menu Pengaturan jika diperlukan pada kop laporan), data master, akun staf LAN, migrasi data lama, backup/restore, serta seluruh modul asesmen. Email bootstrap admin Cloud: `smpnduadarmaraja@gmail.com`.
- **Wakil Kepala Bidang Kurikulum (`wakakur`)**: Memantau penyusunan soal, paket asesmen, jadwal ujian, hasil penilaian, analisis butir soal, dan laporan resmi.
- **Guru (`guru`)**: Mengelola tujuan pembelajaran, menyusun soal via AI Gemini (9 langkah) atau manual, mengelola bank soal, menyusun paket asesmen, menerbitkan jadwal CBT, memeriksa soal uraian, dan mengunduh laporan.
- **Peserta Didik (`peserta`)**: Masuk melalui akun Google (Cloud) atau Nomor Peserta/NISN (LAN), memasukkan token ujian dari pengawas, mengerjakan soal CBT dengan timer server dan simpan otomatis idempoten, serta melihat konfirmasi selesai.

## 2. Alur Penggunaan Utama
1. **Master Data**: Lengkapi Tahun Ajaran, Semester, Mata Pelajaran, Kelas (`VII`, `VIII`, `IX`), Guru, dan Siswa.
2. **Penyusun Soal AI (9 Langkah)**: Unggah materi (`PDF`, `DOCX`, `PPTX`, `TXT`, `JPG`, `PNG`) -> atur kisi-kisi & tipe soal (`PG`, `PG Kompleks`, `Benar-Salah`, `Menjodohkan`, `Isian Singkat`, `Uraian`) -> hasilkan dengan Gemini -> tinjau & setujui secara eksplisit sebelum masuk ke Bank Soal.
3. **Paket Asesmen & Ujian CBT**: Susun paket soal, terbitkan versi imutabel, jadwalkan ujian CBT dengan token ruang, lalu klik **Terbitkan Ujian & Sinkronkan ke LAN** agar ujian tersedia secara luring di jaringan sekolah.
4. **Penilaian & 12 Laporan Resmi**: Nilai objektif dihitung otomatis menggunakan rumus `Nilai = (Total Skor Diperoleh / Total Skor Maksimal) × 100`. Guru mengoreksi soal uraian melalui halaman Penilaian, kemudian mengunduh 12 jenis laporan dalam format **PDF**, **DOCX**, **XLSX**, atau **Cetak Langsung**.
5. **Migrasi Aplikasi Lama**: Unggah file `CSV`, `XLSX`, `JSON`, `SQL`, atau ekspor `HTML LocalStorage` -> lakukan pemetaan kolom, uji coba (*dry-run*), deteksi duplikasi, backup pengaman otomatis, dan impor bertahap dengan kemampuan *rollback*.
