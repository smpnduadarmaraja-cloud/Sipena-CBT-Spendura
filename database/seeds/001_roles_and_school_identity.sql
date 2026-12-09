-- Seed resmi identitas SMP Negeri 2 Darmaraja & Role dasar
-- Catatan: Tidak mengisi nama kepala sekolah atau NIP tanpa sumber resmi administrator.

INSERT INTO school_profiles (name, address, village, district, regency, province)
SELECT
  'SMP NEGERI 2 DARMARAJA',
  'Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat',
  'Neglasari',
  'Darmaraja',
  'Kabupaten Sumedang',
  'Jawa Barat'
WHERE NOT EXISTS (SELECT 1 FROM school_profiles);

INSERT INTO roles (code, name, description) VALUES
  ('admin', 'Administrator', 'Pengelola penuh sistem, server lokal, backup, migrasi, dan hak akses'),
  ('wakakur', 'Wakil Kepala Sekolah Bidang Kurikulum', 'Pengawas mutu asesmen, jadwal ujian, persetujuan soal, dan laporan sekolah'),
  ('guru', 'Guru Mata Pelajaran', 'Penyusun soal AI, pengelola bank soal, paket asesmen, dan penilai uraian'),
  ('peserta', 'Peserta Didik', 'Peserta ujian Computer Based Test (CBT)')
ON CONFLICT (code) DO NOTHING;
