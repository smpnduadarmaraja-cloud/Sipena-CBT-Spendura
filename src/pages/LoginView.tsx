import React, { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { apiFetch } from '../services/apiClient';
import { auth, googleProvider } from '../services/firebase';
import { Exam, UserRole } from '../types/sipena';

export interface LanSessionActor {
  uid: string;
  displayName: string;
  role: UserRole;
  participantNumber?: string;
  className?: string;
  studentId?: string;
}

interface LoginViewProps {
  onLanAuthenticated: (token: string, actor: LanSessionActor, selectedExamId?: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLanAuthenticated }) => {
  const urlParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialModeParam = urlParams?.get('mode');
  const initialExamParam = urlParams?.get('exam') || '';

  const [loginMode, setLoginMode] = useState<'cloud' | 'peserta' | 'lan_staff'>(
    initialModeParam === 'peserta' ? 'peserta' : initialModeParam === 'lan_staff' ? 'lan_staff' : 'cloud'
  );
  const [bootstrapStatus, setBootstrapStatus] = useState<{
    envAdminConfigured: boolean;
    localAdminClaimed: boolean;
  }>({ envAdminConfigured: false, localAdminClaimed: false });

  const [activeLanExams, setActiveLanExams] = useState<Array<Exam & { questionCount?: number }>>([]);
  const [selectedExamId, setSelectedExamId] = useState(initialExamParam);
  const [participantNumber, setParticipantNumber] = useState('');
  const [examToken, setExamToken] = useState('');

  const [staffUsername, setStaffUsername] = useState('admin');
  const [staffSecret, setStaffSecret] = useState('');
  const [claimPasscode, setClaimPasscode] = useState('');
  const [claimName, setClaimName] = useState('Administrator Server Sekolah');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    apiFetch<{ envAdminConfigured: boolean; localAdminClaimed: boolean }>('/api/auth/bootstrap-status')
      .then(setBootstrapStatus)
      .catch(() => {});

    apiFetch<{ exams: Array<Exam & { questionCount?: number }> }>('/api/lan/exams/active')
      .then((res) => {
        const list = res.exams || [];
        setActiveLanExams(list);
        if (initialExamParam && list.some((ex) => ex.id === initialExamParam)) {
          setSelectedExamId(initialExamParam);
        } else if (list.length > 0) {
          setSelectedExamId(list[0].id);
        }
      })
      .catch(() => {});
  }, [initialExamParam]);

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal masuk dengan akun Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; role: UserRole; displayName: string }>(
        '/api/auth/claim-admin',
        {
          method: 'POST',
          body: JSON.stringify({ passcode: claimPasscode, displayName: claimName }),
        }
      );
      onLanAuthenticated(res.token, {
        uid: 'lan-admin',
        displayName: res.displayName,
        role: 'admin',
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyiapkan administrator server lokal.');
    } finally {
      setLoading(false);
    }
  };

  const handleLanStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; actor: LanSessionActor }>('/api/auth/lan-login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'staff',
          identifier: staffUsername,
          secret: staffSecret,
        }),
      });
      onLanAuthenticated(res.token, res.actor);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Kredensial server lokal tidak sesuai.');
    } finally {
      setLoading(false);
    }
  };

  const handlePesertaLanLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; actor: LanSessionActor }>('/api/auth/lan-login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'peserta',
          identifier: participantNumber,
          examId: selectedExamId || undefined,
          examToken,
        }),
      });
      onLanAuthenticated(res.token, res.actor, selectedExamId || undefined);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memverifikasi nomor peserta dan token ujian.');
    } finally {
      setLoading(false);
    }
  };

  const needsFirstRunClaim =
    !bootstrapStatus.envAdminConfigured && !bootstrapStatus.localAdminClaimed;

  return (
    <div className="min-h-screen bg-[#F6F8FC] flex flex-col justify-between">
      <div className="max-w-7xl w-full mx-auto px-6 py-10 flex-1 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Institutional Hero */}
          <div className="lg:col-span-7 bg-[#0B1F3A] text-white rounded-2xl overflow-hidden flex flex-col justify-between border border-[#16345E]">
            <div className="relative h-64 sm:h-80 w-full bg-[#102A4C]">
              <img
                src="/src/assets/images/hero_smpn2_darmaraja_1796799455874.jpg"
                alt="Lingkungan Pembelajaran dan Ruang Asesmen SMP Negeri 2 Darmaraja"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/45 to-transparent" />
              <div className="absolute bottom-5 left-7 right-7 flex items-center gap-4">
                <div className="w-14 h-14 rounded-xl bg-white p-1.5 shrink-0 border border-[#C9972C]/50">
                  <img
                    src="/src/assets/images/emblem_sipena_cbt_1796799456403.jpg"
                    alt="Lambang SIPENA CBT"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain rounded-lg"
                  />
                </div>
                <div>
                  <p className="text-xs font-medium tracking-wider text-[#E5C158]">
                    SISTEM ASESMEN TERINTEGRASI
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    SIPENA CBT
                  </h1>
                </div>
              </div>
            </div>

            <div className="p-7 sm:p-9 space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-white">
                  SMP NEGERI 2 DARMARAJA
                </h2>
                <p className="text-sm text-slate-300 mt-1 leading-relaxed">
                  Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/10 text-sm">
                <div>
                  <p className="font-semibold text-[#E5C158]">Penyusun Soal AI</p>
                  <p className="text-slate-300 text-xs mt-1">
                    Kisi-kisi, butir soal, kunci, dan rubrik terstruktur dari materi ajar guru.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#E5C158]">Bank & Paket Asesmen</p>
                  <p className="text-slate-300 text-xs mt-1">
                    Snapshot soal terversi sehingga naskah ujian terjaga konsisten.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#E5C158]">Hybrid Cloud & LAN</p>
                  <p className="text-slate-300 text-xs mt-1">
                    Operasional CBT lokal tetap berjalan di jaringan sekolah tanpa ketergantungan internet.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Panel */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-7 sm:p-9 flex flex-col justify-between">
            <div>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-[#0B1F3A]">Masuk ke SIPENA CBT</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Pilih jalur akses Cloud Sekolah atau Server Lokal LAN.
                </p>
              </div>

              {/* Segmented Mode Selector */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('cloud');
                    setErrorMsg('');
                  }}
                  className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    loginMode === 'cloud'
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  Akun Google
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('peserta');
                    setErrorMsg('');
                  }}
                  className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    loginMode === 'peserta'
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  Peserta LAN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('lan_staff');
                    setErrorMsg('');
                  }}
                  className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    loginMode === 'lan_staff'
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  Staf LAN
                </button>
              </div>

              {errorMsg && (
                <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}

              {loginMode === 'cloud' && (
                <div className="space-y-5">
                  <div className="p-4 rounded-xl bg-[#F6F8FC] border border-slate-200 text-sm text-slate-700 space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-[#0B1F3A]">
                      <ShieldCheck className="w-4 h-4 text-[#1D4ED8]" />
                      <span>Jalur Cloud & Sinkronisasi Sekolah</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Digunakan Administrator, Wakil Kepala Sekolah Bidang Kurikulum, Guru, dan Peserta Didik dengan akun Google terverifikasi untuk menyusun soal AI, mengelola bank soal, memantau ujian, dan mengunduh laporan resmi.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleSignIn}
                    className="w-full py-3 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>{loading ? 'Menghubungkan...' : 'Masuk dengan Akun Google'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {loginMode === 'peserta' && (
                <form onSubmit={handlePesertaLanLogin} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-[#F6F8FC] border border-slate-200 text-xs text-slate-600">
                    Jalur ujian CBT jaringan LAN sekolah. Tidak memerlukan koneksi internet.
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Pilih Jadwal Ujian Aktif (Server Lokal)
                    </label>
                    <select
                      value={selectedExamId}
                      onChange={(e) => setSelectedExamId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    >
                      {activeLanExams.length === 0 ? (
                        <option value="">Belum ada ujian aktif di server lokal</option>
                      ) : (
                        activeLanExams.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.title} ({ex.subjectName} · {ex.durationMinutes} mnt)
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Nomor Peserta / NISN
                    </label>
                    <input
                      type="text"
                      required
                      value={participantNumber}
                      onChange={(e) => setParticipantNumber(e.target.value)}
                      placeholder="Contoh: 26-07-001"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Token Ujian (Dari Pengawas)
                    </label>
                    <input
                      type="text"
                      value={examToken}
                      onChange={(e) => setExamToken(e.target.value.toUpperCase())}
                      placeholder="Contoh: DARM26"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] font-mono uppercase tracking-wider"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 bg-[#0B1F3A] hover:bg-[#16345E] text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{loading ? 'Memverifikasi...' : 'Masuk Ruang Ujian CBT'}</span>
                  </button>
                </form>
              )}

              {loginMode === 'lan_staff' && needsFirstRunClaim && (
                <form onSubmit={handleClaimAdmin} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Pengaturan Awal Server Lokal: Belum ada passcode administrator server yang ditetapkan. Tetapkan passcode pertama untuk mengaktifkan kontrol penuh LAN.
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Nama Administrator Server
                    </label>
                    <input
                      type="text"
                      required
                      value={claimName}
                      onChange={(e) => setClaimName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Passcode Administrator Baru (min. 6 karakter)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={claimPasscode}
                      onChange={(e) => setClaimPasscode(e.target.value)}
                      placeholder="Masukkan passcode rahasia server"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 bg-[#C9972C] hover:bg-[#B28422] text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{loading ? 'Menyimpan...' : 'Tetapkan & Masuk Sebagai Admin LAN'}</span>
                  </button>
                </form>
              )}

              {loginMode === 'lan_staff' && !needsFirstRunClaim && (
                <form onSubmit={handleLanStaffLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Username Server Lokal
                    </label>
                    <input
                      type="text"
                      required
                      value={staffUsername}
                      onChange={(e) => setStaffUsername(e.target.value)}
                      placeholder="admin atau username guru"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                      Kata Sandi / Passcode Server
                    </label>
                    <input
                      type="password"
                      required
                      value={staffSecret}
                      onChange={(e) => setStaffSecret(e.target.value)}
                      placeholder="Masukkan passcode"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 bg-[#0B1F3A] hover:bg-[#16345E] text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{loading ? 'Memeriksa...' : 'Masuk Server Lokal'}</span>
                  </button>
                </form>
              )}
            </div>

            <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>SMP Negeri 2 Darmaraja</span>
              <span>Mode Hybrid Cloud–LAN</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
