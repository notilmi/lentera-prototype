import { CREDIT_DOCUMENTS, LOAN_RULES } from '../config/product-rules.ts';
import { accountService } from '../services/account.service.ts';
import { authService } from '../services/auth.service.ts';
import { calculateLoanInstallment } from '../services/calculator.service.ts';
import { bindCurrencyInputs, formatIDR, parseCurrencyValue } from '../services/format.service.ts';
import { loanService } from '../services/loan.service.ts';
import { routerService } from '../services/router.service.ts';
import type {
  CreditDocumentItem,
  CreditVerificationReport,
  LoanApplicationPayload,
  LoanKind,
} from '../types/loan.ts';
import type { RouteParams } from '../types/navigation.ts';
import { renderLucideIcons } from '../ui/icons.ts';
import { modalController } from '../ui/modal.controller.ts';

type CreditApplyStep = 1 | 2 | 3 | 4;

interface CreditApplyDraft {
  step: CreditApplyStep;
  kind: LoanKind;
  principal: number;
  tenorMonths: number;
  disbursementAccountId: string;
  purpose: string;
  housingStatus: string;
  externalMonthlyDebt: number;
  // Individu
  employmentStatus: string;
  companyName: string;
  workYears: number;
  monthlyIncome: number;
  npwp: string;
  // UMKM
  businessName: string;
  businessSector: string;
  businessYears: number;
  businessAddress: string;
  monthlyRevenue: number;
  operationalCost: number;
  nibNumber: string;
  // Documents & Report
  documents: CreditDocumentItem[];
  verificationStage: number;
  report: CreditVerificationReport | null;
}

function buildDocsForKind(kind: LoanKind): CreditDocumentItem[] {
  return CREDIT_DOCUMENTS[kind].map((doc, idx) => ({
    id: doc.id,
    title: doc.title,
    description: doc.description,
    required: doc.required,
    uploaded: idx === 0, // e-KTP otomatis terlampir dari profil e-KYC
    fileName: idx === 0 ? 'e-KTP_Terverifikasi_eKYC.pdf' : undefined,
  }));
}

/**
 * Tanggung jawab tunggal: Merender halaman terdedikasi Pengajuan Kredit,
 * Daftar Dokumen Persyaratan, Fase Verifikasi Otomatis, serta Lembar Analisis & Rekomendasi Kredit.
 */
export function renderCreditApplyScreen(container: HTMLElement, params?: RouteParams): void {
  const accounts = accountService.getTransactableAccounts();
  const user = authService.getCurrentUser();
  const initialKind: LoanKind = params?.creditKind ?? 'konsumtif';
  const initialTenors = LOAN_RULES[initialKind].tenors;
  const initialTenor =
    params?.prefillTenor && initialTenors.some((t) => t.months === params.prefillTenor)
      ? params.prefillTenor
      : initialTenors[1]?.months ?? initialTenors[0].months;

  const draft: CreditApplyDraft = {
    step: 1,
    kind: initialKind,
    principal: params?.prefillAmount ?? 25_000_000,
    tenorMonths: initialTenor,
    disbursementAccountId: accounts[0]?.id ?? '',
    purpose: initialKind === 'umkm' ? 'Modal kerja & pengadaan stok' : 'Renovasi rumah / kebutuhan keluarga',
    housingStatus: 'Milik Sendiri',
    externalMonthlyDebt: 0,
    employmentStatus: user.occupation || 'Karyawan Swasta',
    companyName: user.companyName || 'PT Lentera Digital Nusantara',
    workYears: 3,
    monthlyIncome: 9_500_000,
    npwp: '09.254.294.3-301.000',
    businessName: 'Warung Kuliner Sejahtera',
    businessSector: 'Kuliner & F&B',
    businessYears: 2,
    businessAddress: user.city || 'Palembang, Sumatera Selatan',
    monthlyRevenue: 30_000_000,
    operationalCost: 18_000_000,
    nibNumber: '1209230048112',
    documents: buildDocsForKind(initialKind),
    verificationStage: 0,
    report: null,
  };

  let errorMsg = '';

  const buildPayload = (): LoanApplicationPayload => ({
    kind: draft.kind,
    principal: draft.principal,
    tenorMonths: draft.tenorMonths,
    purpose: draft.purpose,
    disbursementAccountId: draft.disbursementAccountId,
    housingStatus: draft.housingStatus,
    externalMonthlyDebt: draft.externalMonthlyDebt,
    employmentStatus: draft.employmentStatus,
    companyName: draft.companyName,
    workYears: draft.workYears,
    monthlyIncome: draft.monthlyIncome,
    npwp: draft.npwp,
    businessName: draft.businessName,
    businessSector: draft.businessSector,
    businessYears: draft.businessYears,
    businessAddress: draft.businessAddress,
    monthlyRevenue: draft.monthlyRevenue,
    operationalCost: draft.operationalCost,
    nibNumber: draft.nibNumber,
    documents: draft.documents,
  });

  const renderStepper = (): string => {
    const steps = ['Data & Plafon', 'Dokumen', 'Verifikasi', 'Analisis & Rekomendasi'];
    return `
      <div class="credit-stepper">
        ${steps
          .map((lbl, i) => {
            const num = (i + 1) as CreditApplyStep;
            const isActive = draft.step === num;
            const isDone = draft.step > num;
            return `
              <div class="reg-step-item ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}">
                <span class="reg-step-circle">${isDone ? '<i data-lucide="check" width="14" height="14"></i>' : num}</span>
                <span class="reg-step-label">${lbl}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  };

  const renderStep1 = (): string => {
    const rule = LOAN_RULES[draft.kind];
    const clampedAmount = Math.min(rule.maxAmount, Math.max(rule.minAmount, draft.principal));
    if (!rule.tenors.some((t) => t.months === draft.tenorMonths)) {
      draft.tenorMonths = rule.tenors[1]?.months ?? rule.tenors[0].months;
    }
    const sim = calculateLoanInstallment(draft.kind, clampedAmount, draft.tenorMonths);
    const netBizProfit = Math.max(0, draft.monthlyRevenue - draft.operationalCost);

    return `
      <div class="catalog-grid two-col">
        ${(['konsumtif', 'umkm'] as const)
          .map((k) => {
            const r = LOAN_RULES[k];
            const isSel = draft.kind === k;
            return `
              <button type="button" class="segment-compare-card ${isSel ? 'active' : ''}" data-ca-kind="${k}">
                <div class="catalog-card-head">
                  <span class="tile-icon-badge ${isSel ? 'is-lime' : ''}">
                    <i data-lucide="${k === 'umkm' ? 'store' : 'user-check'}" width="20" height="20"></i>
                  </span>
                  <span class="pill-badge ${isSel ? 'badge-lime' : ''}">${r.segmentLabel}</span>
                </div>
                <h3>${r.productName}</h3>
                <p class="catalog-desc">Plafon ${formatIDR(r.minAmount)} – ${formatIDR(r.maxAmount)} • Mulai ${r.tenors[0].monthlyRatePercent.toFixed(2)}% / bln</p>
              </button>
            `;
          })
          .join('')}
      </div>

      <div class="surface-plate">
        <div class="pane-header">
          <div>
            <h3>Step 1: Data Pemohon & Rencana Pinjaman</h3>
            <p>Lengkapi data finansial secara akurat untuk bahan verifikasi dan analisis kredit otomatis.</p>
          </div>
          <span class="pill-badge badge-lime">Bunga ${sim.monthlyRatePercent.toFixed(2)}% / bln</span>
        </div>

        <form id="ca-step1-form">
          <div class="form-grid">
            ${
              draft.kind === 'umkm'
                ? `
                  <div class="form-group">
                    <label for="ca-biz-name">Nama Usaha / Toko / CV <span class="required-mark">*</span></label>
                    <input type="text" id="ca-biz-name" class="input-control" value="${draft.businessName}" required />
                  </div>
                  <div class="form-group">
                    <label for="ca-biz-sector">Bidang Usaha <span class="required-mark">*</span></label>
                    <select id="ca-biz-sector" class="input-control" required>
                      ${['Kuliner & F&B', 'Perdagangan / Ritel', 'Jasa & Layanan', 'Produksi / Kerajinan']
                        .map((s) => `<option value="${s}" ${draft.businessSector === s ? 'selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="ca-biz-years">Lama Usaha Berjalan (Tahun) <span class="required-mark">*</span></label>
                    <input type="number" id="ca-biz-years" class="input-control" min="0" max="50" value="${draft.businessYears}" required />
                  </div>
                  <div class="form-group">
                    <label for="ca-biz-nib">Nomor NIB / SKU <span class="required-mark">*</span></label>
                    <input type="text" id="ca-biz-nib" class="input-control" value="${draft.nibNumber}" required />
                  </div>
                  <div class="form-group">
                    <label for="ca-biz-rev">Omzet Kotor / Bulan <span class="required-mark">*</span></label>
                    <div class="input-currency-wrap">
                      <span class="currency-prefix">Rp</span>
                      <input type="text" inputmode="numeric" data-currency-input id="ca-biz-rev" class="input-control" value="${draft.monthlyRevenue}" required />
                    </div>
                  </div>
                  <div class="form-group">
                    <label for="ca-biz-cost">Biaya Operasional / Bulan <span class="required-mark">*</span></label>
                    <div class="input-currency-wrap">
                      <span class="currency-prefix">Rp</span>
                      <input type="text" inputmode="numeric" data-currency-input id="ca-biz-cost" class="input-control" value="${draft.operationalCost}" required />
                    </div>
                  </div>
                  <div class="form-group full-width">
                    <label for="ca-biz-addr">Alamat Lokasi Usaha <span class="required-mark">*</span></label>
                    <input type="text" id="ca-biz-addr" class="input-control" value="${draft.businessAddress}" required />
                  </div>
                `
                : `
                  <div class="form-group">
                    <label for="ca-ind-job">Status Pekerjaan <span class="required-mark">*</span></label>
                    <select id="ca-ind-job" class="input-control" required>
                      ${['Karyawan Swasta', 'ASN / Pegawai BUMN', 'Profesional / Freelancer']
                        .map((s) => `<option value="${s}" ${draft.employmentStatus === s ? 'selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="ca-ind-company">Nama Perusahaan / Instansi <span class="required-mark">*</span></label>
                    <input type="text" id="ca-ind-company" class="input-control" value="${draft.companyName}" required />
                  </div>
                  <div class="form-group">
                    <label for="ca-ind-years">Lama Bekerja (Tahun) <span class="required-mark">*</span></label>
                    <input type="number" id="ca-ind-years" class="input-control" min="0" max="50" value="${draft.workYears}" required />
                  </div>
                  <div class="form-group">
                    <label for="ca-ind-income">Penghasilan Bersih / Bulan <span class="required-mark">*</span></label>
                    <div class="input-currency-wrap">
                      <span class="currency-prefix">Rp</span>
                      <input type="text" inputmode="numeric" data-currency-input id="ca-ind-income" class="input-control" value="${draft.monthlyIncome}" required />
                    </div>
                  </div>
                  <div class="form-group">
                    <label for="ca-ind-npwp">Nomor NPWP <span class="required-mark">*</span></label>
                    <input type="text" id="ca-ind-npwp" class="input-control" value="${draft.npwp}" required />
                  </div>
                `
            }

            <div class="form-group">
              <label for="ca-ext-debt">Cicilan Lain di Luar LENTERA / Bulan</label>
              <div class="input-currency-wrap">
                <span class="currency-prefix">Rp</span>
                <input type="text" inputmode="numeric" data-currency-input id="ca-ext-debt" class="input-control" value="${draft.externalMonthlyDebt}" />
              </div>
            </div>

            <div class="form-group">
              <label for="ca-housing">Status Tempat Tinggal <span class="required-mark">*</span></label>
              <select id="ca-housing" class="input-control" required>
                ${['Milik Sendiri', 'Milik Keluarga', 'Sewa / Kontrak']
                  .map((h) => `<option value="${h}" ${draft.housingStatus === h ? 'selected' : ''}>${h}</option>`)
                  .join('')}
              </select>
            </div>

            <div class="form-group">
              <label for="ca-amount">Plafon Pinjaman (${formatIDR(rule.minAmount)} – ${formatIDR(rule.maxAmount)}) <span class="required-mark">*</span></label>
              <div class="input-currency-wrap">
                <span class="currency-prefix">Rp</span>
                <input type="text" inputmode="numeric" data-currency-input id="ca-amount" class="input-control" value="${clampedAmount}" required />
              </div>
            </div>

            <div class="form-group">
              <label for="ca-tenor">Tenor & Suku Bunga <span class="required-mark">*</span></label>
              <select id="ca-tenor" class="input-control" required>
                ${rule.tenors
                  .map(
                    (t) =>
                      `<option value="${t.months}" ${t.months === draft.tenorMonths ? 'selected' : ''}>${t.months} Bulan — ${t.monthlyRatePercent.toFixed(2)}% / bln</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="form-group">
              <label for="ca-account">Rekening Pencairan Dana <span class="required-mark">*</span></label>
              <select id="ca-account" class="input-control" required>
                ${accounts
                  .map(
                    (acc) =>
                      `<option value="${acc.id}" ${acc.id === draft.disbursementAccountId ? 'selected' : ''}>${acc.productKind === 'tabungan' ? acc.productName ?? 'Tabungan' : 'Giro'} (${acc.accountNumber}) — ${formatIDR(acc.balance)}</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="form-group full-width">
              <label for="ca-purpose">Tujuan Penggunaan Dana <span class="required-mark">*</span></label>
              <input type="text" id="ca-purpose" class="input-control" value="${draft.purpose}" required />
            </div>
          </div>

          ${
            draft.kind === 'umkm'
              ? `<div class="calc-result-panel" style="margin: 14px 0;">
                  <div class="calc-result-row"><span>Estimasi Laba Bersih Usaha / Bulan</span><strong class="text-positive">${formatIDR(netBizProfit)}</strong></div>
                  <div class="calc-result-row"><span>Estimasi Angsuran Pinjaman / Bulan</span><strong>${formatIDR(sim.monthlyInstallment)}</strong></div>
                </div>`
              : ''
          }

          <button type="submit" class="btn btn-primary btn-lg w-full" style="margin-top: 12px;">
            Lanjut ke Daftar Dokumen Persyaratan <i data-lucide="arrow-right" width="18" height="18"></i>
          </button>
        </form>
      </div>
    `;
  };

  const renderStep2Docs = (): string => {
    const reqCount = draft.documents.filter((d) => d.required).length;
    const doneCount = draft.documents.filter((d) => d.required && d.uploaded).length;

    return `
      <div class="surface-plate">
        <div class="pane-header">
          <div>
            <h3>Step 2: Daftar Dokumen Persyaratan Kredit</h3>
            <p>Lampirkan seluruh dokumen wajib (${doneCount}/${reqCount} terunggah) sebelum verifikasi otomatis dijalankan.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="ca-upload-all-demo">
            <i data-lucide="sparkles" width="14" height="14"></i>
            Lampirkan Semua Dokumen Demo
          </button>
        </div>

        <div class="doc-checklist">
          ${draft.documents
            .map(
              (doc) => `
              <div class="doc-row ${doc.uploaded ? 'is-uploaded' : ''}">
                <div class="doc-row-left">
                  <span class="tile-icon-badge ${doc.uploaded ? 'is-lime' : ''}">
                    <i data-lucide="${doc.uploaded ? 'file-check-2' : 'file-text'}" width="18" height="18"></i>
                  </span>
                  <div>
                    <div class="doc-title-line">
                      <strong>${doc.title}</strong>
                      <span class="pill-badge ${doc.required ? '' : 'badge-soft'}">${doc.required ? 'Wajib' : 'Opsional'}</span>
                    </div>
                    <p class="doc-desc">${doc.description}</p>
                    ${doc.fileName ? `<span class="doc-filename"><i data-lucide="paperclip" width="12" height="12"></i> ${doc.fileName}</span>` : ''}
                  </div>
                </div>

                <div class="doc-row-actions">
                  <label class="btn btn-secondary btn-sm">
                    <i data-lucide="upload" width="14" height="14"></i> File
                    <input type="file" class="hidden" data-doc-file="${doc.id}" />
                  </label>
                  <button type="button" class="btn ${doc.uploaded ? 'btn-tertiary' : 'btn-primary'} btn-sm" data-doc-sim="${doc.id}">
                    ${doc.uploaded ? 'Terlampir ✓' : 'Simulasikan'}
                  </button>
                </div>
              </div>
            `
            )
            .join('')}
        </div>

        <div class="reg-actions-split">
          <button type="button" class="btn btn-secondary" id="ca-back-step1">
            <i data-lucide="arrow-left" width="16" height="16"></i> Kembali ke Data
          </button>
          <button type="button" class="btn btn-primary btn-lg" id="ca-start-verify">
            Mulai Verifikasi Kredit Otomatis <i data-lucide="shield-check" width="18" height="18"></i>
          </button>
        </div>
      </div>
    `;
  };

  const renderStep3Verification = (): string => {
    const stages = [
      { title: 'Validasi Identitas & Kelengkapan Dokumen', sub: 'Mencocokkan NIK e-KYC & kelengkapan dokumen persyaratan kredit.' },
      { title: 'Pengecekan Riwayat Kredit (SLIK OJK Mock)', sub: 'Memeriksa kolektibilitas & riwayat kewajiban finansial eksternal.' },
      { title: 'Kalkulasi Debt Service Ratio (DSR) & Arus Kas', sub: 'Menghitung kemampuan bayar terhadap penghasilan bersih / omzet usaha.' },
      { title: 'Penyusunan Skor & Rekomendasi Kredit', sub: 'Menghasilkan keputusan kelayakan dan rekomendasi plafon/tenor otomatis.' },
    ];

    return `
      <div class="surface-plate">
        <div class="pane-header">
          <div>
            <h3>Step 3: Fase Verifikasi Kredit Otomatis</h3>
            <p>Sistem sedang memproses data yang Anda masukkan untuk menyusun Lembar Analisis Kredit.</p>
          </div>
          <span class="pill-badge badge-lime">Automated Engine</span>
        </div>

        <div class="verify-pipeline">
          ${stages
            .map((st, idx) => {
              const isDone = draft.verificationStage > idx + 1;
              const isRunning = draft.verificationStage === idx + 1;
              return `
                <div class="verify-step-row ${isDone ? 'is-done' : ''} ${isRunning ? 'is-running' : ''}">
                  <span class="verify-step-icon">
                    <i data-lucide="${isDone ? 'check-circle-2' : isRunning ? 'loader' : 'clock'}" width="18" height="18"></i>
                  </span>
                  <div>
                    <strong>${st.title}</strong>
                    <span>${st.sub}</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  const renderStep4AnalysisSheet = (): string => {
    const r = draft.report;
    if (!r) return '';
    const isLayak = r.decision === 'LAYAK';
    const rule = LOAN_RULES[draft.kind];

    return `
      <div class="surface-plate analysis-sheet">
        <div class="analysis-header">
          <div>
            <span class="pill-badge">${r.refNumber} • ${r.generatedAt}</span>
            <h2>Lembar Analisis & Rekomendasi Kredit</h2>
            <p>${rule.productName} (${rule.segmentLabel})</p>
          </div>
          <div class="analysis-decision-box ${isLayak ? 'is-layak' : 'is-adjust'}">
            <span class="decision-tag">${isLayak ? 'LAYAK DISETUJUI' : 'PERLU PENYESUAIAN'}</span>
            <strong>Skor Kredit: ${r.creditScore} / 100</strong>
            <small>${r.riskTier}</small>
          </div>
        </div>

        <div class="analysis-kpi-grid">
          <div class="analysis-kpi-card">
            <span>Status SLIK (Mock)</span>
            <strong>${r.slikStatus}</strong>
          </div>
          <div class="analysis-kpi-card">
            <span>Kelengkapan Dokumen</span>
            <strong>${r.docsCompleteCount} / ${r.docsRequiredCount} Dokumen Wajib</strong>
          </div>
          <div class="analysis-kpi-card">
            <span>Rasio Kewajiban (DSR)</span>
            <strong class="${r.dsrPercent <= r.maxDsrPercent ? 'text-positive' : 'text-negative'}">${r.dsrPercent}% (Maks. ${r.maxDsrPercent}%)</strong>
          </div>
          <div class="analysis-kpi-card">
            <span>Batas Aman Cicilan / Bln</span>
            <strong>${formatIDR(r.maxAllowedInstallment)}</strong>
          </div>
        </div>

        <div class="calc-result-panel" style="margin: 16px 0;">
          <div class="calc-result-row"><span>Plafon Pinjaman Diajukan</span><strong>${formatIDR(r.simulation.principal)}</strong></div>
          <div class="calc-result-row"><span>Tenor & Suku Bunga</span><strong>${r.simulation.tenorMonths} Bulan (${r.simulation.monthlyRatePercent.toFixed(2)}% / bln)</strong></div>
          <div class="calc-result-row"><span>Angsuran LENTERA / Bulan</span><strong>${formatIDR(r.simulation.monthlyInstallment)}</strong></div>
          <div class="calc-result-row"><span>Total Kewajiban Bulanan (Termasuk Eksternal)</span><strong>${formatIDR(r.totalMonthlyDebt)}</strong></div>
          <div class="calc-result-row"><span>Biaya Provisi (${rule.provisionPercent}%)</span><strong>${formatIDR(r.simulation.provisionFee)}</strong></div>
          <hr class="calc-divider" />
          <div class="calc-result-row"><span>Dana Bersih Siap Cair ke Rekening</span><strong class="text-positive">${formatIDR(r.simulation.netDisbursement)}</strong></div>
        </div>

        <div class="analysis-notes-box">
          <h3>Catatan Analisis & Rekomendasi Sistem</h3>
          <ul>
            ${r.summaryNotes.map((note) => `<li><i data-lucide="info" width="15" height="15"></i> <span>${note}</span></li>`).join('')}
          </ul>
        </div>

        ${
          !isLayak
            ? `<div class="analysis-rec-actions">
                <button type="button" class="btn btn-primary w-full" id="ca-apply-rec-principal">
                  <i data-lucide="sparkles" width="16" height="16"></i>
                  Terapkan Rekomendasi: Turunkan Plafon ke ${formatIDR(r.recommendedPrincipal)} (${r.recommendedTenor} Bln)
                </button>
              </div>`
            : ''
        }

        <div class="reg-actions-split">
          <button type="button" class="btn btn-secondary" id="ca-back-edit">
            <i data-lucide="arrow-left" width="16" height="16"></i> Ubah Data / Dokumen
          </button>
          <button type="button" class="btn btn-primary btn-lg" id="ca-final-disburse" ${isLayak ? '' : 'disabled'}>
            <i data-lucide="check-circle-2" width="18" height="18"></i>
            Setujui & Cairkan Dana Sekarang
          </button>
        </div>
      </div>
    `;
  };

  const draw = (): void => {
    const content =
      draft.step === 1
        ? renderStep1()
        : draft.step === 2
          ? renderStep2Docs()
          : draft.step === 3
            ? renderStep3Verification()
            : renderStep4AnalysisSheet();

    container.innerHTML = `
      <div class="screen-stack">
        ${renderStepper()}
        ${errorMsg ? `<div class="auth-error-banner">${errorMsg}</div>` : ''}
        ${content}
      </div>
    `;

    bindEvents();
    bindCurrencyInputs(container);
    renderLucideIcons();
  };

  const runVerificationPipeline = (): void => {
    draft.step = 3;
    draft.verificationStage = 1;
    draw();

    const advance = (stage: number, delay: number): void => {
      window.setTimeout(() => {
        draft.verificationStage = stage;
        draw();
      }, delay);
    };

    advance(2, 450);
    advance(3, 900);
    advance(4, 1350);
    window.setTimeout(() => {
      draft.report = loanService.generateAnalysisReport(buildPayload());
      draft.step = 4;
      draw();
    }, 1800);
  };

  const bindEvents = (): void => {
    // Step 1 events
    container.querySelectorAll<HTMLButtonElement>('[data-ca-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextKind = btn.dataset.caKind as LoanKind;
        if (nextKind !== draft.kind) {
          draft.kind = nextKind;
          draft.documents = buildDocsForKind(nextKind);
          draft.purpose =
            nextKind === 'umkm'
              ? 'Modal kerja & pengadaan stok'
              : 'Renovasi rumah / kebutuhan keluarga';
          draw();
        }
      });
    });

    document.getElementById('ca-step1-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMsg = '';
      const rule = LOAN_RULES[draft.kind];

      draft.principal = parseCurrencyValue((document.getElementById('ca-amount') as HTMLInputElement).value);
      draft.tenorMonths = Number((document.getElementById('ca-tenor') as HTMLSelectElement).value);
      draft.disbursementAccountId = (document.getElementById('ca-account') as HTMLSelectElement).value;
      draft.purpose = (document.getElementById('ca-purpose') as HTMLInputElement).value.trim();
      draft.housingStatus = (document.getElementById('ca-housing') as HTMLSelectElement).value;
      draft.externalMonthlyDebt = parseCurrencyValue(
        (document.getElementById('ca-ext-debt') as HTMLInputElement).value
      );

      if (draft.kind === 'umkm') {
        draft.businessName = (document.getElementById('ca-biz-name') as HTMLInputElement).value.trim();
        draft.businessSector = (document.getElementById('ca-biz-sector') as HTMLSelectElement).value;
        draft.businessYears = Number((document.getElementById('ca-biz-years') as HTMLInputElement).value) || 0;
        draft.nibNumber = (document.getElementById('ca-biz-nib') as HTMLInputElement).value.trim();
        draft.monthlyRevenue = parseCurrencyValue((document.getElementById('ca-biz-rev') as HTMLInputElement).value);
        draft.operationalCost = parseCurrencyValue((document.getElementById('ca-biz-cost') as HTMLInputElement).value);
        draft.businessAddress = (document.getElementById('ca-biz-addr') as HTMLInputElement).value.trim();
      } else {
        draft.employmentStatus = (document.getElementById('ca-ind-job') as HTMLSelectElement).value;
        draft.companyName = (document.getElementById('ca-ind-company') as HTMLInputElement).value.trim();
        draft.workYears = Number((document.getElementById('ca-ind-years') as HTMLInputElement).value) || 0;
        draft.monthlyIncome = parseCurrencyValue((document.getElementById('ca-ind-income') as HTMLInputElement).value);
        draft.npwp = (document.getElementById('ca-ind-npwp') as HTMLInputElement).value.trim();
      }

      if (draft.principal < rule.minAmount || draft.principal > rule.maxAmount) {
        errorMsg = `Plafon ${rule.productName} harus antara ${formatIDR(rule.minAmount)} dan ${formatIDR(rule.maxAmount)}.`;
        draw();
        return;
      }

      draft.step = 2;
      draw();
    });

    // Step 2 events (Documents)
    const toggleDocUpload = (docId: string, fileName?: string): void => {
      draft.documents = draft.documents.map((d) =>
        d.id === docId
          ? { ...d, uploaded: true, fileName: fileName ?? `${d.id}_simulasi.pdf` }
          : d
      );
      draw();
    };

    container.querySelectorAll<HTMLButtonElement>('[data-doc-sim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.docSim;
        if (id) toggleDocUpload(id);
      });
    });

    container.querySelectorAll<HTMLInputElement>('[data-doc-file]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const id = inp.dataset.docFile;
        const f = inp.files?.[0];
        if (id && f) toggleDocUpload(id, f.name);
      });
    });

    document.getElementById('ca-upload-all-demo')?.addEventListener('click', () => {
      draft.documents = draft.documents.map((d) => ({
        ...d,
        uploaded: true,
        fileName: d.fileName ?? `${d.id}_lampiran_demo.pdf`,
      }));
      draw();
    });

    document.getElementById('ca-back-step1')?.addEventListener('click', () => {
      draft.step = 1;
      draw();
    });

    document.getElementById('ca-start-verify')?.addEventListener('click', () => {
      runVerificationPipeline();
    });

    // Step 4 events (Analysis Sheet)
    document.getElementById('ca-back-edit')?.addEventListener('click', () => {
      draft.step = 1;
      draw();
    });

    document.getElementById('ca-apply-rec-principal')?.addEventListener('click', () => {
      if (!draft.report) return;
      draft.principal = draft.report.recommendedPrincipal;
      draft.tenorMonths = draft.report.recommendedTenor;
      draft.documents = draft.documents.map((d) => ({
        ...d,
        uploaded: true,
        fileName: d.fileName ?? `${d.id}_lampiran.pdf`,
      }));
      draft.report = loanService.generateAnalysisReport(buildPayload());
      draw();
    });

    document.getElementById('ca-final-disburse')?.addEventListener('click', () => {
      const res = loanService.applyLoan(buildPayload());
      if (!res.ok) {
        errorMsg = res.error;
        draw();
        return;
      }

      modalController.show({
        badge: 'Pencairan Berhasil',
        title: `${res.loan.productName} Resmi Aktif`,
        subtitle: `Dana pencairan telah masuk ke rekening ${res.loan.disbursementAccountNumber}.`,
        rows: [
          { label: 'Nomor Kontrak', value: res.loan.contractNumber, highlight: true },
          { label: 'Dana Cair Bersih', value: formatIDR(res.simulation.netDisbursement), highlight: true },
          { label: 'Angsuran / Bulan', value: `${formatIDR(res.loan.monthlyInstallment)} (${res.loan.tenorMonths}x)` },
        ],
        ctaLabel: 'Lihat Pinjaman Saya',
        onConfirm: () => routerService.navigate('kredit'),
      });
    });
  };

  draw();
}
