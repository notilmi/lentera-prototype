import { BANK_PROFILE } from '../config/bank-profile.ts';
import { accountService } from '../services/account.service.ts';
import { authService } from '../services/auth.service.ts';
import { formatIDR, terbilangID } from '../services/format.service.ts';
import { tellerService } from '../services/teller.service.ts';
import { renderLucideIcons } from '../ui/icons.ts';

/**
 * Tanggung jawab tunggal: Merender halaman tujuan QR Dinamis Tarik Tunai (#tarik-tunai / ?route=tarik-tunai)
 * yang menampilkan konfirmasi pembayaran/penarikan bebas biaya admin (Gratis Rp 0).
 */
export function renderTarikTunaiScreen(container: HTMLElement): void {
  const urlParams = new URLSearchParams(window.location.search);
  const hashQuery = window.location.hash.includes('?')
    ? new URLSearchParams(window.location.hash.split('?')[1])
    : null;

  const rawCode = urlParams.get('code') || hashQuery?.get('code') || '';
  const rawAmount = Number(urlParams.get('amount') || hashQuery?.get('amount') || 0);

  const pendingToken =
    (rawCode ? tellerService.findPendingToken(rawCode) : undefined) ??
    tellerService.getPendingWithdrawalTokens()[0];

  const code = pendingToken?.code ?? (rawCode || 'WD-DEMO01');
  const amount = pendingToken?.amount ?? (rawAmount >= 50_000 ? rawAmount : 500_000);
  const tellerLabel = pendingToken?.tellerName ?? 'Loket Teller LENTERA Bank';

  const accounts = accountService.getTransactableAccounts();
  let selectedAccountId = accounts[0]?.id ?? '';
  let pin = '';
  let errorMsg = '';
  let completedReceipt: {
    refId: string;
    accountNumber: string;
    timestamp: string;
  } | null = null;

  const draw = (): void => {
    container.innerHTML = `
      <div class="auth-page reg-page">
        <div class="auth-topbar">
          <button type="button" class="btn btn-secondary btn-sm" id="tt-back-home">
            <i data-lucide="arrow-left" width="16" height="16"></i>
            Ke Beranda
          </button>
          <button type="button" class="btn btn-tertiary btn-sm" id="tt-back-teller">
            Dasbor Teller
          </button>
        </div>

        <div class="auth-card" style="max-width: 460px;">
          <div class="auth-card-brand">
            <div class="logo-mark">
              <i data-lucide="sun" width="22" height="22"></i>
            </div>
            <div>
              <strong class="brand-name">${BANK_PROFILE.shortName}</strong>
              <span class="brand-sub">Konfirmasi Tarik Tunai QR Dinamis</span>
            </div>
          </div>

          ${
            completedReceipt
              ? `
                <div class="ekyc-status-panel is-verified" style="margin-bottom: 16px;">
                  <i data-lucide="check-circle-2" width="24" height="24"></i>
                  <div>
                    <strong>Tarik Tunai Berhasil • Gratis Biaya Admin</strong>
                    <span>Silakan terima uang tunai sebesar ${formatIDR(amount)} di ${tellerLabel}.</span>
                  </div>
                </div>

                <div class="reg-summary-box">
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Kode Penarikan</span>
                    <span class="modal-detail-val is-highlight">${completedReceipt.refId}</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Rekening Didebit</span>
                    <span class="modal-detail-val">${completedReceipt.accountNumber}</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Nominal Penarikan</span>
                    <span class="modal-detail-val">${formatIDR(amount)}</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Biaya Admin</span>
                    <span class="modal-detail-val text-positive">GRATIS (Rp 0)</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Total Didebit</span>
                    <span class="modal-detail-val is-highlight">${formatIDR(amount)}</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Waktu</span>
                    <span class="modal-detail-val">${completedReceipt.timestamp}</span>
                  </div>
                </div>

                <button type="button" class="btn btn-primary btn-lg w-full" id="tt-done-login">
                  Masuk ke M-Banking Nasabah
                </button>
              `
              : `
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom: 12px; flex-wrap:wrap;">
                  <span class="pill-badge badge-lime">BEBAS BIAYA ADMIN (GRATIS)</span>
                  <span class="pill-badge">${code}</span>
                </div>

                <h1 class="auth-title" style="font-size: 1.55rem;">${formatIDR(amount)}</h1>
                <p class="auth-subtitle" style="font-style: italic; margin-bottom: 16px;">
                  ${terbilangID(amount)}
                </p>

                <div class="reg-summary-box">
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Layanan</span>
                    <span class="modal-detail-val">Tarik Tunai Tanpa Kartu (${tellerLabel})</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Biaya Transaksi</span>
                    <span class="modal-detail-val text-positive">Gratis (Rp 0)</span>
                  </div>
                  <div class="modal-detail-row">
                    <span class="modal-detail-label">Total Pembayaran</span>
                    <span class="modal-detail-val is-highlight">${formatIDR(amount)}</span>
                  </div>
                </div>

                ${errorMsg ? `<div class="auth-error-banner">${errorMsg}</div>` : ''}

                <form id="tt-confirm-form">
                  <div class="form-group" style="margin-bottom: 12px;">
                    <label for="tt-account">Pilih Rekening Sumber Dana</label>
                    <select id="tt-account" class="input-control" required>
                      ${accounts
                        .map(
                          (acc) =>
                            `<option value="${acc.id}" ${acc.id === selectedAccountId ? 'selected' : ''}>${acc.productKind === 'tabungan' ? acc.productName ?? 'Tabungan' : 'Giro'} (${acc.accountNumber}) — ${formatIDR(acc.balance)}</option>`
                        )
                        .join('')}
                    </select>
                  </div>

                  <div class="form-group" style="margin-bottom: 16px;">
                    <label for="tt-pin">Masukkan 6-Digit PIN M-Banking</label>
                    <input
                      type="password"
                      id="tt-pin"
                      class="input-control"
                      maxlength="6"
                      minlength="6"
                      pattern="\\d{6}"
                      placeholder="Masukkan 6 digit PIN"
                      value="${pin}"
                      required
                    />
                  </div>

                  <button type="submit" class="btn btn-primary btn-lg w-full">
                    <i data-lucide="check-circle-2" width="18" height="18"></i>
                    Konfirmasi Tarik Tunai (Gratis)
                  </button>
                </form>
              `
          }
        </div>
      </div>
    `;

    bindEvents();
    renderLucideIcons();
  };

  const bindEvents = (): void => {
    document.getElementById('tt-back-home')?.addEventListener('click', () => {
      authService.navigatePublic('landing');
    });
    document.getElementById('tt-back-teller')?.addEventListener('click', () => {
      authService.openTellerPortal();
    });
    document.getElementById('tt-done-login')?.addEventListener('click', () => {
      authService.navigatePublic('login');
    });

    document.getElementById('tt-confirm-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMsg = '';
      selectedAccountId = (document.getElementById('tt-account') as HTMLSelectElement).value;
      pin = (document.getElementById('tt-pin') as HTMLInputElement).value.trim();

      if (!/^\d{6}$/.test(pin)) {
        errorMsg = 'PIN harus terdiri dari 6 digit angka.';
        draw();
        return;
      }

      const res = tellerService.redeemWithdrawalCode(code, selectedAccountId, amount);
      if (!res.ok) {
        errorMsg = res.error;
        draw();
        return;
      }

      completedReceipt = {
        refId: res.token.code,
        accountNumber: res.accountNumber,
        timestamp: res.token.redeemedAt ?? '',
      };
      draw();
    });
  };

  draw();
}
