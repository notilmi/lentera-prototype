import { BANK_PROFILE } from '../config/bank-profile.ts';
import { PRODUCT_RULES } from '../config/product-rules.ts';
import { accountService } from '../services/account.service.ts';
import { authService } from '../services/auth.service.ts';
import { formatIDR } from '../services/format.service.ts';
import { ledgerService } from '../services/ledger.service.ts';
import { routerService } from '../services/router.service.ts';
import type { SavingsVariant } from '../types/account.ts';
import { renderLucideIcons } from '../ui/icons.ts';

interface RegisterDraft {
  step: 1 | 2 | 3 | 4 | 5 | 6;
  savingsVariant: SavingsVariant;
  nik: string;
  fullName: string;
  birthPlace: string;
  birthDate: string;
  gender: string;
  maritalStatus: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  ktpCaptured: boolean;
  ktpImageUrl: string | null;
  selfieCaptured: boolean;
  selfieImageUrl: string | null;
  ekycStatus: 'idle' | 'checking' | 'verified';
  ekycScore: number;
  occupation: string;
  companyName: string;
  fundSource: string;
  incomeRange: string;
  accountPurpose: string;
  pin: string;
  confirmPin: string;
}

const STEP_LABELS = [
  'Produk',
  'Identitas',
  'Foto e-KTP',
  'Verif. Wajah',
  'Profil CDD',
  'Aktivasi',
] as const;

/**
 * Tanggung jawab tunggal: Merender halaman pendaftaran nasabah baru terpisah
 * dengan 6-step stepper standar perbankan dan kamera e-KYC terpisah (e-KTP & Wajah).
 */
export function renderRegisterScreen(container: HTMLElement): void {
  const draft: RegisterDraft = {
    step: 1,
    savingsVariant: 'digital',
    nik: '',
    fullName: '',
    birthPlace: 'Palembang',
    birthDate: '1999-05-14',
    gender: 'Laki-laki',
    maritalStatus: 'Belum Menikah',
    address: 'Jl. Jend. Sudirman No. 45',
    city: 'Palembang, Sumatera Selatan',
    phone: '',
    email: '',
    ktpCaptured: false,
    ktpImageUrl: null,
    selfieCaptured: false,
    selfieImageUrl: null,
    ekycStatus: 'idle',
    ekycScore: 98.4,
    occupation: 'Karyawan Swasta',
    companyName: '',
    fundSource: 'Gaji / Penghasilan Rutin',
    incomeRange: 'Rp 5.000.000 – Rp 10.000.000',
    accountPurpose: 'Transaksi Harian & Menabung',
    pin: '',
    confirmPin: '',
  };

  let errorMessage = '';
  let showPin = false;
  let activeStream: MediaStream | null = null;

  const stopCamera = (): void => {
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
  };

  const startCamera = async (
    videoId: string,
    fallbackId: string,
    facing: 'environment' | 'user',
    expectedStep: 3 | 4
  ): Promise<void> => {
    stopCamera();
    const videoEl = document.getElementById(videoId) as HTMLVideoElement | null;
    const fallbackEl = document.getElementById(fallbackId);
    if (!videoEl || !navigator.mediaDevices?.getUserMedia) {
      fallbackEl?.classList.remove('hidden');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing } },
        audio: false,
      });
      if (draft.step !== expectedStep) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      activeStream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();
      fallbackEl?.classList.add('hidden');
    } catch {
      fallbackEl?.classList.remove('hidden');
    }
  };

  const captureVideoFrame = (videoId: string): string | null => {
    const videoEl = document.getElementById(videoId) as HTMLVideoElement | null;
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  const renderStepper = (): string => `
    <div class="reg-stepper" aria-label="Tahap Pendaftaran">
      ${STEP_LABELS.map((lbl, idx) => {
        const num = (idx + 1) as RegisterDraft['step'];
        const isDone = draft.step > num;
        const isActive = draft.step === num;
        return `
          <div class="reg-step-item ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}">
            <span class="reg-step-circle">${isDone ? '<i data-lucide="check" width="14" height="14"></i>' : num}</span>
            <span class="reg-step-label">${lbl}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const renderStep1 = (): string => {
    const dig = PRODUCT_RULES.savings;
    const reg = PRODUCT_RULES.savingsRegular;
    return `
      <div class="reg-step-head">
        <h2>Pilih Produk Tabungan Pertama Anda</h2>
        <p>Tentukan jenis rekening yang paling sesuai dengan kebutuhan transaksi Anda.</p>
      </div>

      <div class="reg-variant-grid">
        <button type="button" class="reg-variant-card ${draft.savingsVariant === 'digital' ? 'active' : ''}" data-pick-variant="digital">
          <div class="catalog-card-head">
            <span class="tile-icon-badge ${draft.savingsVariant === 'digital' ? 'is-lime' : ''}"><i data-lucide="wallet" width="20" height="20"></i></span>
            <span class="pill-badge badge-lime">${dig.interestRatePa.toFixed(2)}% p.a. • Admin Rp 0</span>
          </div>
          <h3>${dig.productName}</h3>
          <p class="catalog-desc">Tabungan digital serba cepat dengan kartu debit virtual instan & bebas biaya admin bulanan.</p>
          <ul class="spec-list">
            <li><span>Setoran Awal Min.</span><strong>${formatIDR(dig.minInitialDeposit)}</strong></li>
            <li><span>Biaya Admin</span><strong class="text-positive">Rp 0 / Bulan</strong></li>
          </ul>
        </button>

        <button type="button" class="reg-variant-card ${draft.savingsVariant === 'reguler' ? 'active' : ''}" data-pick-variant="reguler">
          <div class="catalog-card-head">
            <span class="tile-icon-badge ${draft.savingsVariant === 'reguler' ? 'is-lime' : ''}"><i data-lucide="book-open" width="20" height="20"></i></span>
            <span class="pill-badge">${reg.interestRatePa.toFixed(2)}% p.a. • Admin ${formatIDR(reg.monthlyAdminFee)}</span>
          </div>
          <h3>${reg.productName}</h3>
          <p class="catalog-desc">Tabungan konvensional dengan fasilitas kartu debit fisik, buku tabungan & layanan kantor cabang.</p>
          <ul class="spec-list">
            <li><span>Setoran Awal Min.</span><strong>${formatIDR(reg.minInitialDeposit)}</strong></li>
            <li><span>Biaya Admin</span><strong>${formatIDR(reg.monthlyAdminFee)} / Bulan</strong></li>
          </ul>
        </button>
      </div>

      <div class="reg-actions">
        <button type="button" class="btn btn-primary btn-lg w-full" id="reg-step1-next">
          Lanjut ke Data Identitas <i data-lucide="arrow-right" width="18" height="18"></i>
        </button>
      </div>
    `;
  };

  const renderStep2 = (): string => `
    <div class="reg-step-head">
      <h2>Data Identitas Sesuai e-KTP</h2>
      <p>Pastikan data sesuai dengan KTP elektronik Anda untuk keperluan validasi e-KYC.</p>
    </div>

    <form id="reg-step2-form">
      <div class="form-grid">
        <div class="form-group">
          <label for="reg-nik">NIK (16 Digit) <span class="required-mark">*</span></label>
          <input type="text" id="reg-nik" class="input-control" maxlength="16" pattern="\\d{16}" placeholder="1671012304990001" value="${draft.nik}" required />
        </div>
        <div class="form-group">
          <label for="reg-name">Nama Lengkap (Sesuai KTP) <span class="required-mark">*</span></label>
          <input type="text" id="reg-name" class="input-control" placeholder="Budi Santoso" value="${draft.fullName}" required />
        </div>
        <div class="form-group">
          <label for="reg-birthplace">Tempat Lahir <span class="required-mark">*</span></label>
          <input type="text" id="reg-birthplace" class="input-control" value="${draft.birthPlace}" required />
        </div>
        <div class="form-group">
          <label for="reg-birthdate">Tanggal Lahir <span class="required-mark">*</span></label>
          <input type="date" id="reg-birthdate" class="input-control" value="${draft.birthDate}" required />
        </div>
        <div class="form-group">
          <label for="reg-gender">Jenis Kelamin <span class="required-mark">*</span></label>
          <select id="reg-gender" class="input-control" required>
            <option value="Laki-laki" ${draft.gender === 'Laki-laki' ? 'selected' : ''}>Laki-laki</option>
            <option value="Perempuan" ${draft.gender === 'Perempuan' ? 'selected' : ''}>Perempuan</option>
          </select>
        </div>
        <div class="form-group">
          <label for="reg-marital">Status Perkawinan <span class="required-mark">*</span></label>
          <select id="reg-marital" class="input-control" required>
            <option value="Belum Menikah" ${draft.maritalStatus === 'Belum Menikah' ? 'selected' : ''}>Belum Menikah</option>
            <option value="Menikah" ${draft.maritalStatus === 'Menikah' ? 'selected' : ''}>Menikah</option>
            <option value="Cerai" ${draft.maritalStatus === 'Cerai' ? 'selected' : ''}>Cerai</option>
          </select>
        </div>
        <div class="form-group">
          <label for="reg-address">Alamat Lengkap (Sesuai KTP) <span class="required-mark">*</span></label>
          <input type="text" id="reg-address" class="input-control" value="${draft.address}" required />
        </div>
        <div class="form-group">
          <label for="reg-city">Kota / Provinsi <span class="required-mark">*</span></label>
          <input type="text" id="reg-city" class="input-control" value="${draft.city}" required />
        </div>
        <div class="form-group">
          <label for="reg-phone">Nomor WhatsApp / HP <span class="required-mark">*</span></label>
          <input type="tel" id="reg-phone" class="input-control" placeholder="0812xxxxxxxx" value="${draft.phone}" required />
        </div>
        <div class="form-group">
          <label for="reg-email">Alamat Email <span class="required-mark">*</span></label>
          <input type="email" id="reg-email" class="input-control" placeholder="nama@email.com" value="${draft.email}" required />
        </div>
      </div>

      <div class="reg-actions-split">
        <button type="button" class="btn btn-secondary" id="reg-prev-btn">
          <i data-lucide="arrow-left" width="16" height="16"></i> Kembali
        </button>
        <button type="submit" class="btn btn-primary btn-lg">
          Lanjut ke Foto e-KTP <i data-lucide="arrow-right" width="16" height="16"></i>
        </button>
      </div>
    </form>
  `;

  const renderStep3Ktp = (): string => `
    <div class="reg-step-head">
      <h2>Step 3: Ambil Foto e-KTP Asli</h2>
      <p>Kamera aktif otomatis. Posisikan e-KTP Anda tepat di dalam bingkai persegi panjang tanpa pantulan cahaya.</p>
    </div>

    <div class="ekyc-cam-stage">
      ${
        draft.ktpCaptured
          ? `<div class="ekyc-cam-box is-captured">
              ${
                draft.ktpImageUrl
                  ? `<img src="${draft.ktpImageUrl}" alt="Hasil Foto e-KTP" class="ekyc-captured-img" />`
                  : `<div class="ekyc-mock-preview">
                      <i data-lucide="id-card" width="44" height="44"></i>
                      <strong>Sampel e-KTP Terverifikasi</strong>
                      <span>NIK ${draft.nik} • ${draft.fullName}</span>
                    </div>`
              }
            </div>`
          : `<div class="ekyc-cam-box">
              <video id="reg-ktp-video" class="ekyc-video" autoplay playsinline muted></video>
              <div id="reg-ktp-fallback" class="ekyc-cam-fallback">
                <i data-lucide="id-card" width="40" height="40"></i>
                <span>Kamera tidak tersedia — gunakan opsi simulasi atau pilih file di bawah</span>
              </div>
              <div class="ekyc-ktp-guide">
                <span class="ekyc-guide-badge">Posisikan e-KTP di dalam kotak</span>
              </div>
            </div>`
      }
    </div>

    <div class="ekyc-cam-controls">
      ${
        draft.ktpCaptured
          ? `<button type="button" class="btn btn-secondary" id="ekyc-ktp-retake">
              <i data-lucide="rotate-ccw" width="16" height="16"></i> Foto Ulang e-KTP
            </button>`
          : `<button type="button" class="btn btn-primary" id="ekyc-ktp-snap">
              <i data-lucide="camera" width="16" height="16"></i> Ambil Foto e-KTP
            </button>
            <label class="btn btn-secondary">
              <i data-lucide="upload" width="16" height="16"></i> Unggah File
              <input type="file" accept="image/*" id="ekyc-ktp-file" class="hidden" />
            </label>
            <button type="button" class="btn btn-tertiary" id="ekyc-ktp-sample">
              <i data-lucide="sparkles" width="16" height="16"></i> Simulasikan Foto e-KTP
            </button>`
      }
    </div>

    <div class="reg-actions-split">
      <button type="button" class="btn btn-secondary" id="reg-prev-btn">
        <i data-lucide="arrow-left" width="16" height="16"></i> Kembali
      </button>
      <button type="button" class="btn btn-primary btn-lg" id="reg-step3-next" ${draft.ktpCaptured ? '' : 'disabled'}>
        Lanjut ke Verifikasi Wajah <i data-lucide="arrow-right" width="16" height="16"></i>
      </button>
    </div>
  `;

  const renderStep4Face = (): string => `
    <div class="reg-step-head">
      <h2>Step 4: Verifikasi Wajah (Selfie Liveness)</h2>
      <p>Kamera depan aktif otomatis. Arahkan wajah Anda ke dalam bingkai oval untuk pencocokan biometrik dengan e-KTP.</p>
    </div>

    <div class="ekyc-cam-stage">
      ${
        draft.selfieCaptured
          ? `<div class="ekyc-cam-box is-captured">
              ${
                draft.selfieImageUrl
                  ? `<img src="${draft.selfieImageUrl}" alt="Hasil Selfie Liveness" class="ekyc-captured-img" />`
                  : `<div class="ekyc-mock-preview">
                      <i data-lucide="scan-face" width="44" height="44"></i>
                      <strong>Selfie Liveness Berhasil</strong>
                      <span>Pencahayaan & deteksi wajah hidup optimal</span>
                    </div>`
              }
            </div>`
          : `<div class="ekyc-cam-box">
              <video id="reg-face-video" class="ekyc-video is-mirror" autoplay playsinline muted></video>
              <div id="reg-face-fallback" class="ekyc-cam-fallback">
                <i data-lucide="scan-face" width="40" height="40"></i>
                <span>Kamera depan tidak tersedia — gunakan simulasi di bawah</span>
              </div>
              <div class="ekyc-face-guide">
                <div class="ekyc-face-oval"></div>
                <span class="ekyc-guide-badge">Posisikan wajah di dalam oval</span>
              </div>
            </div>`
      }
    </div>

    <div class="ekyc-cam-controls">
      ${
        draft.selfieCaptured
          ? `<button type="button" class="btn btn-secondary" id="ekyc-face-retake">
              <i data-lucide="rotate-ccw" width="16" height="16"></i> Ambil Ulang Selfie
            </button>`
          : `<button type="button" class="btn btn-primary" id="ekyc-face-snap">
              <i data-lucide="camera" width="16" height="16"></i> Ambil Selfie & Verifikasi
            </button>
            <label class="btn btn-secondary">
              <i data-lucide="upload" width="16" height="16"></i> Unggah Foto
              <input type="file" accept="image/*" capture="user" id="ekyc-selfie-file" class="hidden" />
            </label>
            <button type="button" class="btn btn-tertiary" id="ekyc-selfie-sample">
              <i data-lucide="sparkles" width="16" height="16"></i> Simulasikan Selfie
            </button>`
      }
    </div>

    ${
      draft.ekycStatus === 'checking'
        ? `<div class="ekyc-status-panel is-checking">
            <i data-lucide="loader" width="20" height="20"></i>
            <div>
              <strong>Mencocokkan Wajah dengan e-KTP & Dukcapil Mock...</strong>
              <span>Memeriksa liveness dan kesesuaian NIK ${draft.nik}.</span>
            </div>
          </div>`
        : draft.ekycStatus === 'verified'
          ? `<div class="ekyc-status-panel is-verified">
              <i data-lucide="shield-check" width="22" height="22"></i>
              <div>
                <strong>e-KYC TERVERIFIKASI — Skor Kemiripan Wajah ${draft.ekycScore}%</strong>
                <span>Foto wajah cocok dengan e-KTP & data Dukcapil. Silakan lanjut ke Profil CDD.</span>
              </div>
            </div>`
          : ''
    }

    <div class="reg-actions-split">
      <button type="button" class="btn btn-secondary" id="reg-prev-btn">
        <i data-lucide="arrow-left" width="16" height="16"></i> Kembali
      </button>
      <button type="button" class="btn btn-primary btn-lg" id="reg-step4-next" ${draft.ekycStatus === 'verified' ? '' : 'disabled'}>
        Lanjut ke Profil CDD <i data-lucide="arrow-right" width="16" height="16"></i>
      </button>
    </div>
  `;

  const renderStep5Cdd = (): string => `
    <div class="reg-step-head">
      <h2>Step 5: Profil Pekerjaan & Sumber Dana (CDD)</h2>
      <p>Sesuai ketentuan POJK Customer Due Diligence untuk keamanan transaksi rekening Anda.</p>
    </div>

    <form id="reg-step5-form">
      <div class="form-grid">
        <div class="form-group">
          <label for="reg-job">Pekerjaan / Profesi <span class="required-mark">*</span></label>
          <select id="reg-job" class="input-control" required>
            ${['Karyawan Swasta', 'ASN / Pegawai BUMN', 'Wirausaha / UMKM', 'Profesional / Freelancer', 'Mahasiswa / Pelajar']
              .map((opt) => `<option value="${opt}" ${draft.occupation === opt ? 'selected' : ''}>${opt}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="reg-company">Nama Perusahaan / Usaha / Instansi <span class="required-mark">*</span></label>
          <input type="text" id="reg-company" class="input-control" placeholder="Contoh: PT Maju Sejahtera / Polsri" value="${draft.companyName}" required />
        </div>
        <div class="form-group">
          <label for="reg-fund">Sumber Dana Utama <span class="required-mark">*</span></label>
          <select id="reg-fund" class="input-control" required>
            ${['Gaji / Penghasilan Rutin', 'Hasil Usaha / Bisnis', 'Tabungan / Investasi', 'Orang Tua / Beasiswa']
              .map((opt) => `<option value="${opt}" ${draft.fundSource === opt ? 'selected' : ''}>${opt}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="reg-income">Rentang Penghasilan / Bulan <span class="required-mark">*</span></label>
          <select id="reg-income" class="input-control" required>
            ${['< Rp 5.000.000', 'Rp 5.000.000 – Rp 10.000.000', 'Rp 10.000.000 – Rp 25.000.000', '> Rp 25.000.000']
              .map((opt) => `<option value="${opt}" ${draft.incomeRange === opt ? 'selected' : ''}>${opt}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group full-width">
          <label for="reg-purpose">Tujuan Pembukaan Rekening <span class="required-mark">*</span></label>
          <select id="reg-purpose" class="input-control" required>
            ${['Transaksi Harian & Menabung', 'Pembayaran Gaji / Bisnis', 'Investasi & Deposito']
              .map((opt) => `<option value="${opt}" ${draft.accountPurpose === opt ? 'selected' : ''}>${opt}</option>`)
              .join('')}
          </select>
        </div>
      </div>

      <div class="reg-actions-split">
        <button type="button" class="btn btn-secondary" id="reg-prev-btn">
          <i data-lucide="arrow-left" width="16" height="16"></i> Kembali
        </button>
        <button type="submit" class="btn btn-primary btn-lg">
          Lanjut ke Konfirmasi <i data-lucide="arrow-right" width="16" height="16"></i>
        </button>
      </div>
    </form>
  `;

  const renderStep6Confirm = (): string => {
    const rule =
      draft.savingsVariant === 'reguler' ? PRODUCT_RULES.savingsRegular : PRODUCT_RULES.savings;
    return `
      <div class="reg-step-head">
        <h2>Step 6: Buat PIN Keamanan & Aktivasi Rekening</h2>
        <p>Periksa ringkasan pendaftaran Anda dan buat 6-digit PIN untuk akses M-Banking.</p>
      </div>

      <div class="reg-summary-box">
        <div class="modal-detail-row">
          <span class="modal-detail-label">Produk Tabungan</span>
          <span class="modal-detail-val is-highlight">${rule.productName} (${rule.interestRatePa.toFixed(2)}% p.a.)</span>
        </div>
        <div class="modal-detail-row">
          <span class="modal-detail-label">Nama & NIK</span>
          <span class="modal-detail-val">${draft.fullName} • ${draft.nik}</span>
        </div>
        <div class="modal-detail-row">
          <span class="modal-detail-label">Status e-KYC (e-KTP & Wajah)</span>
          <span class="modal-detail-val text-positive">TERVERIFIKASI (${draft.ekycScore}%)</span>
        </div>
        <div class="modal-detail-row">
          <span class="modal-detail-label">Pekerjaan & Sumber Dana</span>
          <span class="modal-detail-val">${draft.occupation} (${draft.fundSource})</span>
        </div>
      </div>

      <form id="reg-step6-form">
        <div class="form-grid">
          <div class="form-group">
            <label for="reg-pin">Buat PIN M-Banking (6 Digit) <span class="required-mark">*</span></label>
            <div class="input-password-wrap">
              <input type="${showPin ? 'text' : 'password'}" id="reg-pin" class="input-control" maxlength="6" minlength="6" pattern="\\d{6}" placeholder="6 digit angka" value="${draft.pin}" required />
              <button type="button" class="pin-eye-btn" id="reg-toggle-pin" aria-label="Toggle PIN">
                <i data-lucide="${showPin ? 'eye-off' : 'eye'}" width="16" height="16"></i>
              </button>
            </div>
          </div>
          <div class="form-group">
            <label for="reg-pin-confirm">Konfirmasi PIN (6 Digit) <span class="required-mark">*</span></label>
            <input type="${showPin ? 'text' : 'password'}" id="reg-pin-confirm" class="input-control" maxlength="6" minlength="6" pattern="\\d{6}" placeholder="Ulangi 6 digit PIN" value="${draft.confirmPin}" required />
          </div>
        </div>

        <label class="checkbox-row" style="margin-top: 12px;">
          <input type="checkbox" required checked />
          <span>Saya menyatakan data di atas benar dan menyetujui Syarat & Ketentuan Nasabah LENTERA Bank.</span>
        </label>

        <div class="reg-actions-split">
          <button type="button" class="btn btn-secondary" id="reg-prev-btn">
            <i data-lucide="arrow-left" width="16" height="16"></i> Kembali
          </button>
          <button type="submit" class="btn btn-primary btn-lg">
            <i data-lucide="check-circle-2" width="18" height="18"></i>
            Aktivasi Rekening Sekarang
          </button>
        </div>
      </form>
    `;
  };

  const draw = (): void => {
    stopCamera();

    const stepContent =
      draft.step === 1
        ? renderStep1()
        : draft.step === 2
          ? renderStep2()
          : draft.step === 3
            ? renderStep3Ktp()
            : draft.step === 4
              ? renderStep4Face()
              : draft.step === 5
                ? renderStep5Cdd()
                : renderStep6Confirm();

    container.innerHTML = `
      <div class="auth-page reg-page">
        <div class="auth-topbar reg-topbar">
          <button type="button" class="btn btn-secondary btn-sm" id="reg-back-landing">
            <i data-lucide="arrow-left" width="16" height="16"></i>
            Kembali ke Beranda
          </button>
          <button type="button" class="auth-switch-link" id="reg-to-login">
            Sudah punya akun? Masuk
          </button>
        </div>

        <div class="reg-card">
          <div class="auth-card-brand">
            <div class="logo-mark">
              <i data-lucide="sun" width="22" height="22"></i>
            </div>
            <div>
              <strong class="brand-name">${BANK_PROFILE.shortName}</strong>
              <span class="brand-sub">Pembukaan Rekening Digital • e-KYC</span>
            </div>
          </div>

          ${renderStepper()}

          ${errorMessage ? `<div class="auth-error-banner">${errorMessage}</div>` : ''}

          ${stepContent}
        </div>
      </div>
    `;

    bindEvents();
    renderLucideIcons();

    if (draft.step === 3 && !draft.ktpCaptured) {
      void startCamera('reg-ktp-video', 'reg-ktp-fallback', 'environment', 3);
    } else if (draft.step === 4 && !draft.selfieCaptured) {
      void startCamera('reg-face-video', 'reg-face-fallback', 'user', 4);
    }
  };

  const triggerFaceVerification = (): void => {
    draft.ekycStatus = 'checking';
    draw();
    window.setTimeout(() => {
      draft.ekycStatus = 'verified';
      draft.ekycScore = 98.4;
      draw();
    }, 950);
  };

  const bindEvents = (): void => {
    document.getElementById('reg-back-landing')?.addEventListener('click', () => {
      stopCamera();
      authService.navigatePublic('landing');
    });

    document.getElementById('reg-to-login')?.addEventListener('click', () => {
      stopCamera();
      authService.navigatePublic('login');
    });

    document.getElementById('reg-prev-btn')?.addEventListener('click', () => {
      errorMessage = '';
      if (draft.step > 1) {
        draft.step = (draft.step - 1) as RegisterDraft['step'];
        draw();
      }
    });

    // Step 1
    container.querySelectorAll<HTMLButtonElement>('[data-pick-variant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draft.savingsVariant = btn.dataset.pickVariant as SavingsVariant;
        draw();
      });
    });

    document.getElementById('reg-step1-next')?.addEventListener('click', () => {
      errorMessage = '';
      draft.step = 2;
      draw();
    });

    // Step 2
    document.getElementById('reg-step2-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMessage = '';
      draft.nik = (document.getElementById('reg-nik') as HTMLInputElement).value.trim();
      draft.fullName = (document.getElementById('reg-name') as HTMLInputElement).value.trim();
      draft.birthPlace = (document.getElementById('reg-birthplace') as HTMLInputElement).value.trim();
      draft.birthDate = (document.getElementById('reg-birthdate') as HTMLInputElement).value;
      draft.gender = (document.getElementById('reg-gender') as HTMLSelectElement).value;
      draft.maritalStatus = (document.getElementById('reg-marital') as HTMLSelectElement).value;
      draft.address = (document.getElementById('reg-address') as HTMLInputElement).value.trim();
      draft.city = (document.getElementById('reg-city') as HTMLInputElement).value.trim();
      draft.phone = (document.getElementById('reg-phone') as HTMLInputElement).value.trim();
      draft.email = (document.getElementById('reg-email') as HTMLInputElement).value.trim();

      if (!/^\d{16}$/.test(draft.nik)) {
        errorMessage = 'NIK harus terdiri dari tepat 16 digit angka.';
        draw();
        return;
      }
      draft.step = 3;
      draw();
    });

    // Step 3 (Foto e-KTP)
    document.getElementById('ekyc-ktp-snap')?.addEventListener('click', () => {
      draft.ktpImageUrl = captureVideoFrame('reg-ktp-video');
      draft.ktpCaptured = true;
      draw();
    });

    document.getElementById('ekyc-ktp-sample')?.addEventListener('click', () => {
      draft.ktpImageUrl = null;
      draft.ktpCaptured = true;
      draw();
    });

    document.getElementById('ekyc-ktp-file')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      draft.ktpImageUrl = URL.createObjectURL(file);
      draft.ktpCaptured = true;
      draw();
    });

    document.getElementById('ekyc-ktp-retake')?.addEventListener('click', () => {
      draft.ktpCaptured = false;
      draft.ktpImageUrl = null;
      draw();
    });

    document.getElementById('reg-step3-next')?.addEventListener('click', () => {
      if (!draft.ktpCaptured) return;
      draft.step = 4;
      draw();
    });

    // Step 4 (Verifikasi Wajah)
    document.getElementById('ekyc-face-snap')?.addEventListener('click', () => {
      draft.selfieImageUrl = captureVideoFrame('reg-face-video');
      draft.selfieCaptured = true;
      triggerFaceVerification();
    });

    document.getElementById('ekyc-selfie-sample')?.addEventListener('click', () => {
      draft.selfieImageUrl = null;
      draft.selfieCaptured = true;
      triggerFaceVerification();
    });

    document.getElementById('ekyc-selfie-file')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      draft.selfieImageUrl = URL.createObjectURL(file);
      draft.selfieCaptured = true;
      triggerFaceVerification();
    });

    document.getElementById('ekyc-face-retake')?.addEventListener('click', () => {
      draft.selfieCaptured = false;
      draft.selfieImageUrl = null;
      draft.ekycStatus = 'idle';
      draw();
    });

    document.getElementById('reg-step4-next')?.addEventListener('click', () => {
      if (draft.ekycStatus !== 'verified') return;
      draft.step = 5;
      draw();
    });

    // Step 5 (CDD)
    document.getElementById('reg-step5-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMessage = '';
      draft.occupation = (document.getElementById('reg-job') as HTMLSelectElement).value;
      draft.companyName = (document.getElementById('reg-company') as HTMLInputElement).value.trim();
      draft.fundSource = (document.getElementById('reg-fund') as HTMLSelectElement).value;
      draft.incomeRange = (document.getElementById('reg-income') as HTMLSelectElement).value;
      draft.accountPurpose = (document.getElementById('reg-purpose') as HTMLSelectElement).value;
      draft.step = 6;
      draw();
    });

    // Step 6 (PIN & Activate)
    document.getElementById('reg-toggle-pin')?.addEventListener('click', () => {
      showPin = !showPin;
      draw();
    });

    document.getElementById('reg-step6-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMessage = '';
      draft.pin = (document.getElementById('reg-pin') as HTMLInputElement).value.trim();
      draft.confirmPin = (document.getElementById('reg-pin-confirm') as HTMLInputElement).value.trim();

      if (draft.pin !== draft.confirmPin) {
        errorMessage = 'PIN dan Konfirmasi PIN tidak cocok.';
        draw();
        return;
      }

      const res = authService.registerUser({
        fullName: draft.fullName,
        email: draft.email,
        phone: draft.phone,
        nik: draft.nik,
        pin: draft.pin,
        savingsVariant: draft.savingsVariant,
        birthPlace: draft.birthPlace,
        birthDate: draft.birthDate,
        gender: draft.gender,
        maritalStatus: draft.maritalStatus,
        address: draft.address,
        city: draft.city,
        occupation: draft.occupation,
        companyName: draft.companyName,
        fundSource: draft.fundSource,
        incomeRange: draft.incomeRange,
        accountPurpose: draft.accountPurpose,
        ekycVerified: true,
        ekycScore: draft.ekycScore,
      });

      if (!res.ok || !res.user) {
        errorMessage = res.error ?? 'Gagal membuat akun.';
        draw();
        return;
      }

      const acc = accountService.initializeForRegisteredUser(res.user);
      ledgerService.initializeForRegisteredUser(acc.accountNumber, acc.balance);
      routerService.navigate('home');
    });
  };

  draw();
}
