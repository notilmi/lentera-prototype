import { BANK_PROFILE } from '../config/bank-profile.ts';
import { accountService } from '../services/account.service.ts';
import { authService } from '../services/auth.service.ts';
import {
  bindCurrencyInputs,
  formatIDR,
  parseCurrencyValue,
  setCurrencyInputValue,
  terbilangID,
} from '../services/format.service.ts';
import {
  tellerService,
  type CashWithdrawalToken,
  type TellerDepositReceipt,
} from '../services/teller.service.ts';
import type { BankAccount } from '../types/account.ts';
import { renderLucideIcons } from '../ui/icons.ts';

type TellerTab = 'deposit' | 'withdraw-code';

/**
 * Menghasilkan SVG matriks QR deterministik dari string payload agar tampil
 * realistis dan siap dipindai/didemokan pada layar loket Teller.
 */
function renderDeterministicQrSvg(payload: string): string {
  const size = 21;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinder = (r: number, c: number): boolean => {
    const inBox = (br: number, bc: number): boolean => {
      const dr = r - br;
      const dc = c - bc;
      if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return false;
      if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
      return dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
    };
    return inBox(0, 0) || inBox(0, size - 7) || inBox(size - 7, 0);
  };

  const isFinderArea = (r: number, c: number): boolean =>
    (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);

  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let dark = false;
      if (isFinderArea(r, c)) {
        dark = isFinder(r, c);
      } else {
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        dark = (hash >>> 0) % 2 === 0;
      }
      if (dark) {
        rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#0e0f0c"/>`);
      }
    }
  }

  return `<svg viewBox="0 0 ${size + 4} ${size + 4}" xmlns="http://www.w3.org/2000/svg" class="teller-qr-svg">${rects.join('')}</svg>`;
}

/**
 * Tanggung jawab tunggal: Merender Dasbor Staff Teller pada route terpisah (#teller)
 * untuk layanan Setor Tunai berdasarkan nomor rekening dan pembuatan Kode QR Tarik Tunai.
 */
export function renderTellerScreen(container: HTMLElement): void {
  const transactable = accountService.getTransactableAccounts();
  let activeTab: TellerTab = 'deposit';
  let tellerName = 'Siti Rahma (Teller Loket 02)';
  let accountQuery = transactable[0]?.accountNumber ?? '';
  let depositorName = transactable[0]?.holderName ?? '';
  let depositorPhone = '081273890012';
  let depositAmount = 1_000_000;
  let withdrawAmount = 500_000;
  let note = 'Setoran tunai loket cabang';
  let errorMsg = '';
  let activeReceipt: TellerDepositReceipt | null = null;
  let activeToken: CashWithdrawalToken | null =
    tellerService.getPendingWithdrawalTokens()[0] ?? null;

  const findAccount = (): BankAccount | undefined =>
    accountService.getAccountByNumber(accountQuery);

  const renderAccountPreview = (acc: BankAccount | undefined): string => {
    if (!accountQuery.trim()) {
      return `
        <div class="teller-lookup-box is-empty">
          <i data-lucide="search" width="18" height="18"></i>
          <span>Masukkan nomor rekening Tabungan atau Giro untuk memulai setor tunai.</span>
        </div>
      `;
    }
    if (!acc) {
      return `
        <div class="teller-lookup-box is-error">
          <i data-lucide="alert-triangle" width="18" height="18"></i>
          <span>Nomor rekening <strong>${accountQuery}</strong> tidak ditemukan di sistem LENTERA Bank.</span>
        </div>
      `;
    }
    if (acc.productKind === 'deposito') {
      return `
        <div class="teller-lookup-box is-error">
          <i data-lucide="alert-triangle" width="18" height="18"></i>
          <span>Rekening <strong>${acc.accountNumber}</strong> adalah Deposito Berjangka dan tidak menerima setor tunai langsung.</span>
        </div>
      `;
    }

    const productLabel =
      acc.productKind === 'tabungan'
        ? acc.productName ?? 'Tabungan Lentera'
        : 'Giro Lentera Niaga';

    return `
      <div class="teller-lookup-box is-found">
        <div class="teller-found-left">
          <span class="tile-icon-badge is-lime"><i data-lucide="${acc.productKind === 'tabungan' ? 'wallet' : 'building-2'}" width="18" height="18"></i></span>
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong>${acc.holderName}</strong>
              <span class="pill-badge badge-lime">${acc.status}</span>
            </div>
            <span>${productLabel} • ${acc.accountNumber}</span>
          </div>
        </div>
        <div class="teller-found-bal">
          <small>Saldo Saat Ini</small>
          <strong>${formatIDR(acc.balance)}</strong>
        </div>
      </div>
    `;
  };

  const renderReceiptView = (r: TellerDepositReceipt): string => `
    <div class="surface-plate analysis-sheet">
      <div class="analysis-header">
        <div>
          <span class="pill-badge badge-lime">BUKTI SETOR TUNAI TELLER</span>
          <h2>Setoran Tunai Berhasil Diproses</h2>
          <p>Ref: <strong>${r.refNumber}</strong> • ${r.timestamp} • Petugas: ${r.tellerName}</p>
        </div>
        <div class="analysis-decision-box is-layak">
          <span class="decision-tag">KAS MASUK TERVERIFIKASI</span>
          <strong>${formatIDR(r.amount)}</strong>
          <small>${r.amountInWords}</small>
        </div>
      </div>

      <div class="calc-result-panel" style="margin-bottom: 16px;">
        <div class="calc-result-row"><span>Nomor Rekening Tujuan</span><strong>${r.accountNumber}</strong></div>
        <div class="calc-result-row"><span>Nama Pemilik Rekening</span><strong>${r.holderName} (${r.productLabel})</strong></div>
        <div class="calc-result-row"><span>Nama Penyetor</span><strong>${r.depositorName} (${r.depositorPhone})</strong></div>
        <div class="calc-result-row"><span>Keterangan</span><strong>${r.note}</strong></div>
        <div class="calc-result-row"><span>Saldo Sebelum Setor</span><strong>${formatIDR(r.balanceBefore)}</strong></div>
        <hr class="calc-divider" />
        <div class="calc-result-row"><span>Saldo Akhir Rekening</span><strong class="text-positive">${formatIDR(r.balanceAfter)}</strong></div>
      </div>

      <div class="reg-actions-split">
        <button type="button" class="btn btn-secondary" id="tlr-print-receipt">
          <i data-lucide="file-text" width="16" height="16"></i> Cetak Resi Teller
        </button>
        <button type="button" class="btn btn-primary btn-lg" id="tlr-new-deposit">
          <i data-lucide="plus" width="18" height="18"></i> Transaksi Setor Tunai Baru
        </button>
      </div>
    </div>
  `;

  const renderDepositTab = (): string => {
    const receipts = tellerService.getReceipts();
    const allTransactable = accountService.getTransactableAccounts();
    const matchedAcc = findAccount();
    const canSubmit = matchedAcc !== undefined && matchedAcc.productKind !== 'deposito';

    return `
      ${
        activeReceipt
          ? renderReceiptView(activeReceipt)
          : `
            <div class="surface-plate">
              <div class="pane-header">
                <div>
                  <h3>Formulir Setor Tunai Nasabah</h3>
                  <p>Cari nomor rekening nasabah, konfirmasi identitas pemilik, lalu input nominal kas masuk.</p>
                </div>
                <span class="pill-badge badge-lime">Real-time Credit</span>
              </div>

              ${errorMsg ? `<div class="auth-error-banner">${errorMsg}</div>` : ''}

              <form id="teller-deposit-form">
                <div class="form-group" style="margin-bottom: 12px;">
                  <label for="tlr-acc-number">Nomor Rekening Tujuan <span class="required-mark">*</span></label>
                  <div class="search-input-wrap">
                    <i data-lucide="search" width="16" height="16"></i>
                    <input
                      type="text"
                      id="tlr-acc-number"
                      class="input-control search-control"
                      placeholder="Contoh: 8820-4109-8821"
                      value="${accountQuery}"
                      required
                    />
                  </div>
                  <div class="quick-amt-row">
                    ${allTransactable
                      .map(
                        (acc) => `
                        <button type="button" class="filter-chip ${matchedAcc?.id === acc.id ? 'active' : ''}" data-tlr-pick="${acc.accountNumber}">
                          ${acc.accountNumber} (${acc.holderName.split(' ')[0]})
                        </button>
                      `
                      )
                      .join('')}
                  </div>
                </div>

                <div id="tlr-acc-preview" style="margin-bottom: 16px;">
                  ${renderAccountPreview(matchedAcc)}
                </div>

                <div class="form-grid">
                  <div class="form-group">
                    <label for="tlr-staff">Nama Petugas Teller <span class="required-mark">*</span></label>
                    <input type="text" id="tlr-staff" class="input-control" value="${tellerName}" required />
                  </div>
                  <div class="form-group">
                    <label for="tlr-depositor">Nama Penyetor <span class="required-mark">*</span></label>
                    <input type="text" id="tlr-depositor" class="input-control" value="${depositorName}" placeholder="Nama pembawa uang tunai" required />
                  </div>
                  <div class="form-group">
                    <label for="tlr-phone">No. HP / Identitas Penyetor</label>
                    <input type="tel" id="tlr-phone" class="input-control" value="${depositorPhone}" />
                  </div>
                  <div class="form-group">
                    <label for="tlr-note">Berita / Keterangan</label>
                    <input type="text" id="tlr-note" class="input-control" value="${note}" />
                  </div>
                  <div class="form-group full-width">
                    <label for="tlr-amount">Nominal Setor Tunai (Min. Rp 10.000) <span class="required-mark">*</span></label>
                    <div class="input-currency-wrap">
                      <span class="currency-prefix">Rp</span>
                      <input type="text" inputmode="numeric" data-currency-input id="tlr-amount" class="input-control" value="${depositAmount}" required />
                    </div>
                    <div class="quick-amt-row">
                      ${[100_000, 500_000, 1_000_000, 5_000_000]
                        .map(
                          (amt) =>
                            `<button type="button" class="filter-chip" data-tlr-quick="${amt}">${formatIDR(amt)}</button>`
                        )
                        .join('')}
                    </div>
                  </div>
                </div>

                <div class="calc-result-panel" style="margin: 16px 0;">
                  <div class="calc-result-row"><span>Terbilang</span><strong id="tlr-terbilang" style="font-style: italic;">${terbilangID(depositAmount)}</strong></div>
                  <div class="calc-result-row">
                    <span>Estimasi Saldo Setelah Setor</span>
                    <strong id="tlr-after-bal" class="text-positive">
                      ${canSubmit ? formatIDR(matchedAcc.balance + depositAmount) : '-'}
                    </strong>
                  </div>
                </div>

                <button type="submit" class="btn btn-primary btn-lg w-full" ${canSubmit ? '' : 'disabled'}>
                  <i data-lucide="check-circle-2" width="18" height="18"></i>
                  Proses Setor Tunai & Terbitkan Resi
                </button>
              </form>
            </div>
          `
      }

      <div class="surface-plate" style="margin-top: 16px;">
        <div class="plate-head-row">
          <h3>Riwayat Setor Tunai Loket</h3>
          <span class="pill-badge">${receipts.length} Resi</span>
        </div>
        ${
          receipts.length > 0
            ? `<ul class="activity-list">
                ${receipts
                  .map(
                    (item) => `
                    <li class="activity-row">
                      <div class="activity-left">
                        <span class="activity-icon"><i data-lucide="arrow-down-left" width="16" height="16"></i></span>
                        <div>
                          <strong class="activity-title">${item.accountNumber} • ${item.holderName}</strong>
                          <span class="activity-sub">${item.refNumber} • Penyetor: ${item.depositorName} • ${item.timestamp}</span>
                        </div>
                      </div>
                      <span class="activity-amount is-credit">+ ${formatIDR(item.amount)}</span>
                    </li>
                  `
                  )
                  .join('')}
              </ul>`
            : `<p class="text-muted">Belum ada transaksi setor tunai yang diproses pada sesi ini.</p>`
        }
      </div>
    `;
  };

  const renderWithdrawCodeTab = (): string => {
    const allTokens = tellerService.getWithdrawalTokens();
    const displayedToken =
      activeToken
        ? allTokens.find((t) => t.code === activeToken?.code) ?? activeToken
        : allTokens[0] ?? null;

    return `
      <div class="surface-plate">
        <div class="pane-header">
          <div>
            <h3>Buat Kode & QR Tarik Tunai</h3>
            <p>Masukkan nominal tarik tunai terlebih dahulu, lalu tampilkan QR / Kode agar nasabah tinggal scan melalui M-Banking.</p>
          </div>
          <span class="pill-badge badge-lime">Cardless Teller QR</span>
        </div>

        ${errorMsg ? `<div class="auth-error-banner">${errorMsg}</div>` : ''}

        <form id="teller-wd-form">
          <div class="form-grid">
            <div class="form-group">
              <label for="tlr-wd-staff">Nama Petugas Teller</label>
              <input type="text" id="tlr-wd-staff" class="input-control" value="${tellerName}" required />
            </div>
            <div class="form-group">
              <label for="tlr-wd-amount">Nominal Tarik Tunai (Min. Rp 50.000) <span class="required-mark">*</span></label>
              <div class="input-currency-wrap">
                <span class="currency-prefix">Rp</span>
                <input type="text" inputmode="numeric" data-currency-input id="tlr-wd-amount" class="input-control" value="${withdrawAmount}" required />
              </div>
              <div class="quick-amt-row">
                ${[100_000, 500_000, 1_000_000, 2_000_000]
                  .map(
                    (amt) =>
                      `<button type="button" class="filter-chip" data-tlr-wd-quick="${amt}">${formatIDR(amt)}</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="form-group full-width">
              <label>Nominal dalam Huruf (Terbilang)</label>
              <div class="input-control" id="tlr-wd-terbilang" style="background: var(--color-canvas-soft); font-style: italic;">
                ${terbilangID(withdrawAmount)}
              </div>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg w-full" style="margin-top: 14px;">
            <i data-lucide="qr-code" width="18" height="18"></i>
            Tampilkan Kode QR Tarik Tunai
          </button>
        </form>
      </div>

      ${
        displayedToken
          ? `
            <div class="surface-plate teller-qr-stage" style="margin-top: 16px;">
              <div class="teller-qr-box">
                ${renderDeterministicQrSvg(displayedToken.qrPayload)}
                <span class="teller-qr-payload">${displayedToken.qrPayload}</span>
              </div>

              <div class="teller-qr-info">
                <span class="pill-badge ${
                  displayedToken.status === 'BERHASIL'
                    ? 'badge-lime'
                    : displayedToken.status === 'DIBATALKAN'
                      ? ''
                      : 'badge-lime'
                }">
                  ${
                    displayedToken.status === 'MENUNGGU_SCAN'
                      ? 'MENUNGGU SCAN NASABAH'
                      : displayedToken.status === 'BERHASIL'
                        ? `BERHASIL DITARIK (${displayedToken.redeemedByAccount})`
                        : 'DIBATALKAN'
                  }
                </span>

                <div class="teller-wd-code">${displayedToken.code}</div>
                <div class="teller-wd-amount">${formatIDR(displayedToken.amount)}</div>
                <p class="teller-wd-words">${displayedToken.amountInWords}</p>
                <p class="teller-wd-hint">
                  Minta nasabah membuka menu <strong>QRIS / Scan</strong> di aplikasi LENTERA M-Banking dan memindai atau memilih kode <strong>${displayedToken.code}</strong>.
                </p>

                <div class="teller-qr-actions">
                  <button type="button" class="btn btn-secondary btn-sm" id="tlr-copy-wd-code" data-code="${displayedToken.code}">
                    <i data-lucide="copy" width="14" height="14"></i> Salin Kode
                  </button>
                  ${
                    displayedToken.status === 'MENUNGGU_SCAN'
                      ? `<button type="button" class="btn btn-tertiary btn-sm" id="tlr-cancel-wd-code" data-code="${displayedToken.code}">
                          Batalkan Kode
                        </button>`
                      : ''
                  }
                </div>
              </div>
            </div>
          `
          : ''
      }

      <div class="surface-plate" style="margin-top: 16px;">
        <div class="plate-head-row">
          <h3>Daftar Kode Tarik Tunai</h3>
          <span class="pill-badge">${allTokens.length} Kode</span>
        </div>
        ${
          allTokens.length > 0
            ? `<ul class="activity-list">
                ${allTokens
                  .map(
                    (tok) => `
                    <li class="activity-row">
                      <div class="activity-left">
                        <span class="activity-icon"><i data-lucide="qr-code" width="16" height="16"></i></span>
                        <div>
                          <strong class="activity-title">${tok.code} • ${formatIDR(tok.amount)}</strong>
                          <span class="activity-sub">${tok.status === 'BERHASIL' ? `Berhasil oleh ${tok.redeemedByName} (${tok.redeemedByAccount}) • ${tok.redeemedAt}` : `${tok.status.replace('_', ' ')} • ${tok.createdAt}`}</span>
                        </div>
                      </div>
                      <button type="button" class="btn btn-secondary btn-sm" data-select-wd="${tok.code}">Lihat QR</button>
                    </li>
                  `
                  )
                  .join('')}
              </ul>`
            : `<p class="text-muted">Belum ada kode tarik tunai yang dibuat pada sesi ini.</p>`
        }
      </div>
    `;
  };

  const draw = (): void => {
    const summary = tellerService.getDailySummary();

    container.innerHTML = `
      <div class="auth-page reg-page">
        <div class="auth-topbar analyst-topbar">
          <button type="button" class="btn btn-secondary btn-sm" id="tlr-back-landing">
            <i data-lucide="arrow-left" width="16" height="16"></i>
            Kembali ke Beranda
          </button>
          <button type="button" class="btn btn-tertiary btn-sm" id="tlr-go-login">
            Login Nasabah
          </button>
        </div>

        <div class="analyst-shell">
          <div class="auth-card-brand" style="margin-bottom: 16px;">
            <div class="logo-mark">
              <i data-lucide="sun" width="22" height="22"></i>
            </div>
            <div>
              <strong class="brand-name">${BANK_PROFILE.shortName} • Dasbor Teller</strong>
              <span class="brand-sub">Layanan Loket Setor Tunai & Kode Scan Tarik Tunai</span>
            </div>
          </div>

          <div class="teller-kpi-strip">
            <div class="teller-kpi-card">
              <span>Petugas Loket</span>
              <strong>${tellerName}</strong>
            </div>
            <div class="teller-kpi-card">
              <span>Setor Tunai / QR Tarik Aktif</span>
              <strong>${summary.count} Setor • ${summary.pendingWithdrawals} QR Aktif</strong>
            </div>
            <div class="teller-kpi-card is-highlight">
              <span>Total Kas Masuk</span>
              <strong>${formatIDR(summary.totalCashIn)}</strong>
            </div>
          </div>

          <div class="segmented-bar" role="tablist" style="margin-bottom: 16px; grid-template-columns: repeat(2, 1fr);">
            <button type="button" class="seg-btn ${activeTab === 'deposit' ? 'active' : ''}" data-tlr-tab="deposit">
              <i data-lucide="arrow-down-left" width="16" height="16"></i> Setor Tunai
            </button>
            <button type="button" class="seg-btn ${activeTab === 'withdraw-code' ? 'active' : ''}" data-tlr-tab="withdraw-code">
              <i data-lucide="qr-code" width="16" height="16"></i> Kode Tarik Tunai (Scan)
            </button>
          </div>

          ${activeTab === 'deposit' ? renderDepositTab() : renderWithdrawCodeTab()}
        </div>
      </div>
    `;

    bindEvents();
    bindCurrencyInputs(container);
    renderLucideIcons();
  };

  const bindEvents = (): void => {
    document.getElementById('tlr-back-landing')?.addEventListener('click', () => {
      authService.navigatePublic('landing');
    });
    document.getElementById('tlr-go-login')?.addEventListener('click', () => {
      authService.navigatePublic('login');
    });

    container.querySelectorAll<HTMLButtonElement>('[data-tlr-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        errorMsg = '';
        activeTab = btn.dataset.tlrTab as TellerTab;
        draw();
      });
    });

    // Deposit Tab Events
    document.getElementById('tlr-print-receipt')?.addEventListener('click', () => {
      window.print();
    });

    document.getElementById('tlr-new-deposit')?.addEventListener('click', () => {
      activeReceipt = null;
      errorMsg = '';
      draw();
    });

    const accInput = document.getElementById('tlr-acc-number') as HTMLInputElement | null;
    accInput?.addEventListener('input', () => {
      accountQuery = accInput.value;
      const previewEl = document.getElementById('tlr-acc-preview');
      const matched = findAccount();
      if (previewEl) {
        previewEl.innerHTML = renderAccountPreview(matched);
        renderLucideIcons();
      }
      const afterEl = document.getElementById('tlr-after-bal');
      if (afterEl) {
        afterEl.textContent =
          matched && matched.productKind !== 'deposito'
            ? formatIDR(matched.balance + depositAmount)
            : '-';
      }
      const submitBtn = document.querySelector<HTMLButtonElement>('#teller-deposit-form button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = !(matched && matched.productKind !== 'deposito');
      }
    });

    container.querySelectorAll<HTMLButtonElement>('[data-tlr-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        accountQuery = btn.dataset.tlrPick ?? '';
        const matched = findAccount();
        if (matched) depositorName = matched.holderName;
        draw();
      });
    });

    const amtInput = document.getElementById('tlr-amount') as HTMLInputElement | null;
    const refreshAmountPreview = (): void => {
      const terbilangEl = document.getElementById('tlr-terbilang');
      const afterEl = document.getElementById('tlr-after-bal');
      const matched = findAccount();
      if (terbilangEl) terbilangEl.textContent = terbilangID(depositAmount);
      if (afterEl) {
        afterEl.textContent =
          matched && matched.productKind !== 'deposito'
            ? formatIDR(matched.balance + depositAmount)
            : '-';
      }
    };

    amtInput?.addEventListener('input', () => {
      depositAmount = parseCurrencyValue(amtInput.value);
      refreshAmountPreview();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-tlr-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        depositAmount = Number(btn.dataset.tlrQuick) || 100_000;
        setCurrencyInputValue(amtInput, depositAmount);
        refreshAmountPreview();
      });
    });

    document.getElementById('teller-deposit-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMsg = '';
      tellerName = (document.getElementById('tlr-staff') as HTMLInputElement).value.trim();
      depositorName = (document.getElementById('tlr-depositor') as HTMLInputElement).value.trim();
      depositorPhone = (document.getElementById('tlr-phone') as HTMLInputElement).value.trim();
      note = (document.getElementById('tlr-note') as HTMLInputElement).value.trim();
      depositAmount = parseCurrencyValue((document.getElementById('tlr-amount') as HTMLInputElement).value);

      const res = tellerService.executeCashDeposit({
        tellerName,
        accountNumber: accountQuery,
        depositorName,
        depositorPhone,
        amount: depositAmount,
        note,
      });

      if (!res.ok) {
        errorMsg = res.error;
        draw();
        return;
      }

      activeReceipt = res.receipt;
      draw();
    });

    // Withdrawal Code Tab Events
    const wdAmtInput = document.getElementById('tlr-wd-amount') as HTMLInputElement | null;
    const wdTerbilangEl = document.getElementById('tlr-wd-terbilang');

    wdAmtInput?.addEventListener('input', () => {
      withdrawAmount = parseCurrencyValue(wdAmtInput.value);
      if (wdTerbilangEl) wdTerbilangEl.textContent = terbilangID(withdrawAmount);
    });

    container.querySelectorAll<HTMLButtonElement>('[data-tlr-wd-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        withdrawAmount = Number(btn.dataset.tlrWdQuick) || 100_000;
        setCurrencyInputValue(wdAmtInput, withdrawAmount);
        if (wdTerbilangEl) wdTerbilangEl.textContent = terbilangID(withdrawAmount);
      });
    });

    document.getElementById('teller-wd-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMsg = '';
      tellerName = (document.getElementById('tlr-wd-staff') as HTMLInputElement).value.trim();
      withdrawAmount = parseCurrencyValue((document.getElementById('tlr-wd-amount') as HTMLInputElement).value);

      const res = tellerService.createWithdrawalCode({
        tellerName,
        amount: withdrawAmount,
      });
      if (!res.ok) {
        errorMsg = res.error;
        draw();
        return;
      }

      activeToken = res.token;
      draw();
    });

    document.getElementById('tlr-copy-wd-code')?.addEventListener('click', (e) => {
      const code = (e.currentTarget as HTMLButtonElement).dataset.code ?? '';
      navigator.clipboard?.writeText(code).catch(() => {});
      (e.currentTarget as HTMLButtonElement).textContent = 'Tersalin!';
    });

    document.getElementById('tlr-cancel-wd-code')?.addEventListener('click', (e) => {
      const code = (e.currentTarget as HTMLButtonElement).dataset.code ?? '';
      tellerService.cancelWithdrawalCode(code);
      draw();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-select-wd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.selectWd;
        activeToken = tellerService.getWithdrawalTokens().find((t) => t.code === code) ?? null;
        draw();
      });
    });
  };

  draw();
}
