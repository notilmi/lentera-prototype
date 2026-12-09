import { BANK_PROFILE } from '../config/bank-profile.ts';
import {
  DEMO_FAIL_INPUT,
  DEMO_PASS_INPUT,
  evaluate5C7P,
  randomize5C7PByRating,
  type AnalystInput,
  type AnalystVerdict,
  type FiveCScores,
  type RatingRandomTier,
  type SevenPScores,
} from '../services/analyst.service.ts';
import { authService } from '../services/auth.service.ts';
import { bindCurrencyInputs, formatIDR, parseCurrencyValue } from '../services/format.service.ts';
import { renderLucideIcons } from '../ui/icons.ts';

const FIVE_C_META: ReadonlyArray<{ key: keyof FiveCScores; label: string; hint: string }> = [
  { key: 'character', label: '1. Character (Karakter & SLIK)', hint: 'Integritas, kejujuran, & riwayat kredit/SLIK OJK' },
  { key: 'capacity', label: '2. Capacity (Kapasitas Bayar)', hint: 'Kemampuan arus kas/gaji melunasi angsuran' },
  { key: 'capital', label: '3. Capital (Modal / Ekuitas)', hint: 'Kekuatan modal sendiri & cadangan simpanan' },
  { key: 'collateral', label: '4. Collateral (Agunan)', hint: 'Nilai & likuiditas jaminan/agunan kredit' },
  { key: 'condition', label: '5. Condition (Kondisi Ekonomi)', hint: 'Stabilitas sektor usaha/pekerjaan terhadap pasar' },
];

const SEVEN_P_META: ReadonlyArray<{ key: keyof SevenPScores; label: string; hint: string }> = [
  { key: 'personality', label: '1. Personality (Kepribadian)', hint: 'Sikap kooperatif, kedisiplinan & rekam jejak sosial' },
  { key: 'party', label: '2. Party (Klasifikasi Golongan)', hint: 'Segmen risiko nasabah & profil industri' },
  { key: 'purpose', label: '3. Purpose (Tujuan Kredit)', hint: 'Kejelasan & produktivitas pemanfaatan dana' },
  { key: 'prospect', label: '4. Prospect (Prospek Masa Depan)', hint: 'Potensi pertumbuhan usaha / karier ke depan' },
  { key: 'payment', label: '5. Payment (Mekanisme Pelunasan)', hint: 'Sumber & kelancaran skema pembayaran angsuran' },
  { key: 'profitability', label: '6. Profitability (Profitabilitas)', hint: 'Kemampuan menghasilkan laba / surplus pendapatan' },
  { key: 'protection', label: '7. Protection (Perlindungan)', hint: 'Proteksi asuransi jiwa/kredit & kekuatan hukum' },
];

const SCORE_OPTIONS = [
  { val: 5, text: '5 — Sangat Baik' },
  { val: 4, text: '4 — Baik' },
  { val: 3, text: '3 — Cukup' },
  { val: 2, text: '2 — Kurang' },
  { val: 1, text: '1 — Buruk' },
] as const;

/**
 * Tanggung jawab tunggal: Merender Portal Staff Analis Kredit pada route terpisah (#analis-kredit)
 * dengan variabel pengecekan 5C & 7P otomatis serta tombol Demo Sukses / Demo Gagal.
 */
export function renderAnalystScreen(container: HTMLElement): void {
  let state: AnalystInput = structuredClone(DEMO_PASS_INPUT);
  let randomTier: RatingRandomTier = 'mixed';
  let phase: 'form' | 'checking' | 'result' = 'form';
  let checkStage = 0;
  let verdict: AnalystVerdict | null = null;

  const runAutomatedCheck = (): void => {
    phase = 'checking';
    checkStage = 1;
    draw();

    window.setTimeout(() => { checkStage = 2; draw(); }, 400);
    window.setTimeout(() => { checkStage = 3; draw(); }, 800);
    window.setTimeout(() => { checkStage = 4; draw(); }, 1200);
    window.setTimeout(() => {
      verdict = evaluate5C7P(state);
      phase = 'result';
      draw();
    }, 1600);
  };

  const renderScoreSelect = (group: '5c' | '7p', key: string, currentVal: number): string => `
    <select class="input-control" data-score-group="${group}" data-score-key="${key}">
      ${SCORE_OPTIONS.map(
        (opt) => `<option value="${opt.val}" ${opt.val === currentVal ? 'selected' : ''}>${opt.text}</option>`
      ).join('')}
    </select>
  `;

  const renderFormPhase = (): string => `
    <div class="analyst-demo-bar">
      <div>
        <strong>Mode Demo Presentasi Staff Analis:</strong>
        <span>Pilih skenario untuk langsung mengisi & menguji pengecekan otomatis 5C & 7P.</span>
      </div>
      <div class="analyst-demo-btns">
        <select id="an-random-tier" class="input-control" style="width:auto; min-width:175px; padding:7px 12px; font-size:0.82rem;">
          <option value="high" ${randomTier === 'high' ? 'selected' : ''}>Rating Tinggi (4–5)</option>
          <option value="mixed" ${randomTier === 'mixed' ? 'selected' : ''}>Rating Campuran (2–5)</option>
          <option value="low" ${randomTier === 'low' ? 'selected' : ''}>Rating Rendah (1–3)</option>
          <option value="any" ${randomTier === 'any' ? 'selected' : ''}>Acak Penuh (1–5)</option>
        </select>
        <button type="button" class="btn btn-tertiary btn-sm" id="an-randomize-btn">
          <i data-lucide="sparkles" width="15" height="15"></i> Acak 5C & 7P
        </button>
        <button type="button" class="btn btn-primary btn-sm" id="an-demo-pass">
          <i data-lucide="check-circle-2" width="15" height="15"></i> Demo Sukses (Berhak)
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="an-demo-fail">
          <i data-lucide="alert-triangle" width="15" height="15"></i> Demo Gagal (Ditolak)
        </button>
      </div>
    </div>

    <form id="analyst-eval-form">
      <div class="surface-plate" style="margin-bottom: 16px;">
        <div class="pane-header">
          <div>
            <h3>Identitas Calon Debitur & Pengajuan</h3>
            <p>Inputan data calon debitur yang diperiksa oleh staff analis kredit.</p>
          </div>
          <span class="pill-badge">Portal Internal Analis</span>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label for="an-staff">Nama Staff Analis Kredit</label>
            <input type="text" id="an-staff" class="input-control" value="${state.analystName}" required />
          </div>
          <div class="form-group">
            <label for="an-applicant">Nama Calon Debitur</label>
            <input type="text" id="an-applicant" class="input-control" value="${state.applicantName}" required />
          </div>
          <div class="form-group">
            <label for="an-nik">NIK Calon Debitur</label>
            <input type="text" id="an-nik" class="input-control" maxlength="16" value="${state.applicantNik}" required />
          </div>
          <div class="form-group">
            <label for="an-segment">Segmen Kredit</label>
            <select id="an-segment" class="input-control">
              <option value="konsumtif" ${state.segment === 'konsumtif' ? 'selected' : ''}>Individu (Konsumtif)</option>
              <option value="umkm" ${state.segment === 'umkm' ? 'selected' : ''}>UMKM (Modal Kerja)</option>
            </select>
          </div>
          <div class="form-group">
            <label for="an-amount">Plafon Diajukan</label>
            <div class="input-currency-wrap">
              <span class="currency-prefix">Rp</span>
              <input type="text" inputmode="numeric" data-currency-input id="an-amount" class="input-control" value="${state.requestedAmount}" required />
            </div>
          </div>
          <div class="form-group">
            <label for="an-capacity">Penghasilan / Omzet Bersih per Bulan</label>
            <div class="input-currency-wrap">
              <span class="currency-prefix">Rp</span>
              <input type="text" inputmode="numeric" data-currency-input id="an-capacity" class="input-control" value="${state.monthlyNetCapacity}" required />
            </div>
          </div>
        </div>
      </div>

      <div class="analyst-two-col">
        <div class="surface-plate">
          <div class="pane-header">
            <div>
              <h3>Variabel Prinsip 5C</h3>
              <p>Bobot penilaian 50% kelayakan debitur.</p>
            </div>
            <span class="pill-badge badge-lime">5C</span>
          </div>
          <div class="analyst-criteria-stack">
            ${FIVE_C_META.map(
              (c) => `
              <div class="form-group">
                <label>${c.label}</label>
                <span class="criteria-hint">${c.hint}</span>
                ${renderScoreSelect('5c', c.key, state.fiveC[c.key])}
              </div>
            `
            ).join('')}
          </div>
        </div>

        <div class="surface-plate">
          <div class="pane-header">
            <div>
              <h3>Variabel Prinsip 7P</h3>
              <p>Bobot penilaian 50% kelayakan kredit.</p>
            </div>
            <span class="pill-badge badge-lime">7P</span>
          </div>
          <div class="analyst-criteria-stack">
            ${SEVEN_P_META.map(
              (p) => `
              <div class="form-group">
                <label>${p.label}</label>
                <span class="criteria-hint">${p.hint}</span>
                ${renderScoreSelect('7p', p.key, state.sevenP[p.key])}
              </div>
            `
            ).join('')}
          </div>
        </div>
      </div>

      <div class="surface-plate" style="margin-top: 16px;">
        <div class="form-group">
          <label for="an-notes">Catatan Lapangan / Wawancara Analis</label>
          <input type="text" id="an-notes" class="input-control" value="${state.analystNotes}" />
        </div>
        <button type="submit" class="btn btn-primary btn-lg w-full" style="margin-top: 14px;">
          <i data-lucide="shield-check" width="18" height="18"></i>
          Jalankan Pengecekan Otomatis 5C & 7P
        </button>
      </div>
    </form>
  `;

  const renderCheckingPhase = (): string => {
    const stages = [
      'Memvalidasi identitas & profil calon debitur',
      'Menghitung skor tertimbang Prinsip 5C (Character, Capacity, Capital, Collateral, Condition)',
      'Menghitung skor tertimbang Prinsip 7P (Personality, Party, Purpose, Prospect, Payment, Profitability, Protection)',
      'Menetapkan keputusan akhir kelayakan penerimaan kredit',
    ];
    return `
      <div class="surface-plate">
        <div class="pane-header">
          <div>
            <h3>Proses Pengecekan Otomatis Berjalan...</h3>
            <p>Menganalisis kelayakan ${state.applicantName} (${formatIDR(state.requestedAmount)}).</p>
          </div>
          <span class="pill-badge badge-lime">Scoring Engine</span>
        </div>
        <div class="verify-pipeline">
          ${stages
            .map((s, idx) => {
              const done = checkStage > idx + 1;
              const run = checkStage === idx + 1;
              return `
                <div class="verify-step-row ${done ? 'is-done' : ''} ${run ? 'is-running' : ''}">
                  <span class="verify-step-icon">
                    <i data-lucide="${done ? 'check-circle-2' : run ? 'loader' : 'clock'}" width="18" height="18"></i>
                  </span>
                  <strong>${s}</strong>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  const renderResultPhase = (): string => {
    if (!verdict) return '';
    const ok = verdict.eligible;
    return `
      <div class="surface-plate analysis-sheet">
        <div class="analysis-header">
          <div>
            <span class="pill-badge">${verdict.refCode} • ${verdict.checkedAt}</span>
            <h2>${ok ? 'NASABAH BERHAK MENERIMA KREDIT' : 'NASABAH TIDAK BERHAK MENERIMA KREDIT'}</h2>
            <p>Calon Debitur: <strong>${state.applicantName}</strong> (${state.applicantNik}) • Analis: ${state.analystName}</p>
          </div>
          <div class="analysis-decision-box ${ok ? 'is-layak' : 'is-adjust'}">
            <span class="decision-tag">${ok ? 'DISETUJUI / BERHAK' : 'DITOLAK / TIDAK BERHAK'}</span>
            <strong>Skor Total: ${verdict.totalScore} / 100</strong>
            <small>Peringkat: ${verdict.grade}</small>
          </div>
        </div>

        <div class="analysis-kpi-grid">
          <div class="analysis-kpi-card">
            <span>Skor Prinsip 5C (Bobot 50%)</span>
            <strong>${verdict.fiveCScore} / 100</strong>
          </div>
          <div class="analysis-kpi-card">
            <span>Skor Prinsip 7P (Bobot 50%)</span>
            <strong>${verdict.sevenPScore} / 100</strong>
          </div>
          <div class="analysis-kpi-card">
            <span>Plafon Diajukan</span>
            <strong>${formatIDR(state.requestedAmount)} (${state.tenorMonths} Bln)</strong>
          </div>
          <div class="analysis-kpi-card">
            <span>Kapasitas Bersih / Bln</span>
            <strong>${formatIDR(state.monthlyNetCapacity)}</strong>
          </div>
        </div>

        <div class="analysis-notes-box" style="margin-top: 16px;">
          <h3>Hasil Evaluasi Otomatis 5C & 7P</h3>
          <ul>
            ${verdict.reasons.map((r) => `<li><i data-lucide="info" width="15" height="15"></i> <span>${r}</span></li>`).join('')}
            ${state.analystNotes ? `<li><i data-lucide="file-text" width="15" height="15"></i> <span>Catatan Staff: ${state.analystNotes}</span></li>` : ''}
          </ul>
        </div>

        <div class="reg-actions-split">
          <button type="button" class="btn btn-secondary" id="an-back-form">
            <i data-lucide="arrow-left" width="16" height="16"></i> Ubah Inputan 5C & 7P
          </button>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-tertiary" id="an-rerun-fail">
              Uji Skenario Gagal
            </button>
            <button type="button" class="btn btn-primary" id="an-rerun-pass">
              Uji Skenario Sukses
            </button>
          </div>
        </div>
      </div>
    `;
  };

  const draw = (): void => {
    const bodyHtml =
      phase === 'form'
        ? renderFormPhase()
        : phase === 'checking'
          ? renderCheckingPhase()
          : renderResultPhase();

    container.innerHTML = `
      <div class="auth-page reg-page">
        <div class="auth-topbar analyst-topbar">
          <button type="button" class="btn btn-secondary btn-sm" id="an-back-landing">
            <i data-lucide="arrow-left" width="16" height="16"></i>
            Kembali ke Beranda
          </button>
          <button type="button" class="btn btn-tertiary btn-sm" id="an-go-login">
            Login Nasabah
          </button>
        </div>

        <div class="analyst-shell">
          <div class="auth-card-brand" style="margin-bottom: 16px;">
            <div class="logo-mark">
              <i data-lucide="sun" width="22" height="22"></i>
            </div>
            <div>
              <strong class="brand-name">${BANK_PROFILE.shortName} • Portal Analis Kredit</strong>
              <span class="brand-sub">Route Terpisah Staff Underwriting — Uji Kelayakan 5C & 7P</span>
            </div>
          </div>

          ${bodyHtml}
        </div>
      </div>
    `;

    bindEvents();
    bindCurrencyInputs(container);
    renderLucideIcons();
  };

  const syncFormState = (): void => {
    const getVal = (id: string): string =>
      (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';

    const staff = getVal('an-staff');
    if (staff) state.analystName = staff;
    const app = getVal('an-applicant');
    if (app) state.applicantName = app;
    const nik = getVal('an-nik');
    if (nik) state.applicantNik = nik;
    const seg = getVal('an-segment');
    if (seg === 'konsumtif' || seg === 'umkm') state.segment = seg;
    const amtEl = document.getElementById('an-amount') as HTMLInputElement | null;
    if (amtEl) state.requestedAmount = parseCurrencyValue(amtEl.value);
    const capEl = document.getElementById('an-capacity') as HTMLInputElement | null;
    if (capEl) state.monthlyNetCapacity = parseCurrencyValue(capEl.value);
    const notes = getVal('an-notes');
    if (notes !== undefined) state.analystNotes = notes;

    container.querySelectorAll<HTMLSelectElement>('[data-score-group]').forEach((sel) => {
      const grp = sel.dataset.scoreGroup;
      const key = sel.dataset.scoreKey;
      const val = Number(sel.value) || 3;
      if (grp === '5c' && key && key in state.fiveC) {
        state.fiveC[key as keyof FiveCScores] = val;
      } else if (grp === '7p' && key && key in state.sevenP) {
        state.sevenP[key as keyof SevenPScores] = val;
      }
    });
  };

  const bindEvents = (): void => {
    document.getElementById('an-back-landing')?.addEventListener('click', () => {
      authService.navigatePublic('landing');
    });
    document.getElementById('an-go-login')?.addEventListener('click', () => {
      authService.navigatePublic('login');
    });

    document.getElementById('an-random-tier')?.addEventListener('change', (e) => {
      randomTier = (e.target as HTMLSelectElement).value as RatingRandomTier;
    });

    document.getElementById('an-randomize-btn')?.addEventListener('click', () => {
      syncFormState();
      const randomized = randomize5C7PByRating(randomTier);
      state.fiveC = randomized.fiveC;
      state.sevenP = randomized.sevenP;
      draw();
    });

    document.getElementById('an-demo-pass')?.addEventListener('click', () => {
      state = structuredClone(DEMO_PASS_INPUT);
      runAutomatedCheck();
    });

    document.getElementById('an-demo-fail')?.addEventListener('click', () => {
      state = structuredClone(DEMO_FAIL_INPUT);
      runAutomatedCheck();
    });

    document.getElementById('an-rerun-pass')?.addEventListener('click', () => {
      state = structuredClone(DEMO_PASS_INPUT);
      runAutomatedCheck();
    });

    document.getElementById('an-rerun-fail')?.addEventListener('click', () => {
      state = structuredClone(DEMO_FAIL_INPUT);
      runAutomatedCheck();
    });

    document.getElementById('an-back-form')?.addEventListener('click', () => {
      phase = 'form';
      draw();
    });

    document.getElementById('analyst-eval-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      syncFormState();
      runAutomatedCheck();
    });
  };

  draw();
}
