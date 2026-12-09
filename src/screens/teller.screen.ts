import { BANK_PROFILE } from '../config/bank-profile.ts';
import { TRANSACTION_RULES } from '../config/product-rules.ts';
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
  type TellerTransferReceipt,
} from '../services/teller.service.ts';
import type { BankAccount } from '../types/account.ts';
import { renderLucideIcons } from '../ui/icons.ts';
import { generateQrCodeSvg } from '../ui/qr-generator.ts';

type TellerTab = 'deposit' | 'withdraw-code' | 'transfer';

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
  let transferSourceQuery = transactable[0]?.accountNumber ?? '';
  let transferBankCode: string = TRANSACTION_RULES.transferBanks[0].code;
  let transferTargetAcc = '882099112233';
  let transferRecipientName = 'Nadia Kusuma';
  let transferAmount = 250_000;
  let transferNote = 'Pembayaran via loket';
  let note = 'Setoran tunai loket cabang';
  let errorMsg = '';
  let activeReceipt: TellerDepositReceipt | null = null;
  let activeTransferReceipt: TellerTransferReceipt | null = null;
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
                <div id="tlr-dynamic-qr-mount" class="teller-qr-svg">
                  ${generateQrCodeSvg(displayedToken.qrPayload)}
                </div>
                <span class="teller-qr-payload">${displayedToken.qrPayload}</span>
              </div>

              <div class="teller-qr-info">
                <span class="pill-badge badge-lime">
                  ${
                    displayedToken.status === 'MENUNGGU_SCAN'
                      ? 'QR DINAMIS • MENUNGGU SCAN NASABAH'
                      : displayedToken.status === 'BERHASIL'
                        ? `BERHASIL DITARIK (${displayedToken.redeemedByAccount})`
                        : 'DIBATALKAN'
                  }
                </span>

                <div class="teller-wd-code">${displayedToken.code}</div>
                <div class="teller-wd-amount">${formatIDR(displayedToken.amount)}</div>
                <p class="teller-wd-words">${displayedToken.amountInWords}</p>
                <p class="teller-wd-hint">
                  QR Dinamis ini mengarah langsung ke route pembayaran gratis <strong>?route=tarik-tunai</strong> untuk kode <strong>${displayedToken.code}</strong>.
                </p>

                <div class="teller-qr-actions">
                  <button type="button" class="btn btn-primary btn-sm" id="tlr-open-qr-route" data-url="${displayedToken.qrPayload}">
                    <i data-lucide="arrow-up-right" width="14" height="14"></i> Buka Route Pembayaran Gratis
                  </button>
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

  const renderTransferReceiptView = (r: TellerTransferReceipt): string => `
    <div class="surface-plate analysis-sheet">
      <div class="analysis-header">
        <div>
          <span class="pill-badge badge-lime">BUKTI TRANSFER TELLER</span>
          <h2>Transfer Dana Nasabah Berhasil</h2>
          <p>Ref: <strong>${r.refNumber}</strong> • ${r.timestamp} • Petugas: ${r.tellerName}</p>
        </div>
        <div class="analysis-decision-box is-layak">
          <span class="decision-tag">PEMINDAHBUKUAN SUKSES</span>
          <strong>${formatIDR(r.amount)}</strong>
          <small>${r.amountInWords}</small>
        </div>
      </div>

      <div class="calc-result-panel" style="margin-bottom: 16px;">
        <div class="calc-result-row"><span>Rekening Sumber</span><strong>${r.sourceAccountNumber} (${r.senderName})</strong></div>
        <div class="calc-result-row"><span>Tujuan Transfer</span><strong>${r.targetBankName} • ${r.targetAccountNumber}</strong></div>
        <div class="calc-result-row"><span>Nama Penerima</span><strong>${r.recipientName}</strong></div>
        <div class="calc-result-row"><span>Nominal & Biaya Admin</span><strong>${formatIDR(r.amount)} + ${r.fee === 0 ? 'Gratis' : formatIDR(r.fee)}</strong></div>
        <div class="calc-result-row"><span>Total Didebit</span><strong>${formatIDR(r.totalDebit)}</strong></div>
        <hr class="calc-divider" />
        <div class="calc-result-row"><span>Saldo Akhir Pengirim</span><strong class="text-positive">${formatIDR(r.balanceAfter)}</strong></div>
      </div>

      <div class="reg-actions-split">
        <button type="button" class="btn btn-secondary" id="tlr-tr-print">
          <i data-lucide="file-text" width="16" height="16"></i> Cetak Resi Transfer
        </button>
        <button type="button" class="btn btn-primary btn-lg" id="tlr-tr-new">
          <i data-lucide="plus" width="18" height="18"></i> Transaksi Transfer Baru
        </button>
      </div>
    </div>
  `;

  const renderTransferTab = (): string => {
    const allTransactable = accountService.getTransactableAccounts();
    const srcAcc = accountService.getAccountByNumber(transferSourceQuery);
    const canTransfer = srcAcc !== undefined && srcAcc.productKind !== 'deposito';
    const bankMeta =
      TRANSACTION_RULES.transferBanks.find((b) => b.code === transferBankCode) ??
      TRANSACTION_RULES.transferBanks[0];
    const totalDebit = transferAmount + bankMeta.fee;
    const transferReceipts = tellerService.getTransferReceipts();

    return `
      ${
        activeTransferReceipt
          ? renderTransferReceiptView(activeTransferReceipt)
          : `
            <div class="surface-plate">
              <div class="pane-header">
                <div>
                  <h3>Formulir Transfer Nasabah via Teller</h3>
                  <p>Bantu nasabah melakukan pemindahbukuan sesama LENTERA Bank maupun transfer antar bank nasional.</p>
                </div>
                <span class="pill-badge badge-lime">Real-time Debit</span>
              </div>

              ${errorMsg ? `<div class="auth-error-banner">${errorMsg}</div>` : ''}

              <form id="teller-transfer-form">
                <div class="form-group" style="margin-bottom: 12px;">
                  <label for="tlr-tr-src">Nomor Rekening Pengirim <span class="required-mark">*</span></label>
                  <div class="search-input-wrap">
                    <i data-lucide="search" width="16" height="16"></i>
                    <input type="text" id="tlr-tr-src" class="input-control search-control" placeholder="Contoh: 8820-4109-8821" value="${transferSourceQuery}" required />
                  </div>
                  <div class="quick-amt-row">
                    ${allTransactable
                      .map(
                        (acc) => `
                        <button type="button" class="filter-chip ${srcAcc?.id === acc.id ? 'active' : ''}" data-tlr-tr-pick="${acc.accountNumber}">
                          ${acc.accountNumber} (${acc.holderName.split(' ')[0]})
                        </button>
                      `
                      )
                      .join('')}
                  </div>
                </div>

                <div id="tlr-tr-src-preview" style="margin-bottom: 16px;">
                  ${renderAccountPreview(srcAcc)}
                </div>

                <div class="form-grid">
                  <div class="form-group">
                    <label for="tlr-tr-bank">Bank Tujuan <span class="required-mark">*</span></label>
                    <select id="tlr-tr-bank" class="input-control" required>
                      ${TRANSACTION_RULES.transferBanks
                        .map(
                          (b) =>
                            `<option value="${b.code}" ${b.code === transferBankCode ? 'selected' : ''}>${b.name} (${b.fee === 0 ? 'Gratis' : formatIDR(b.fee)})</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="tlr-tr-target-acc">Nomor Rekening Tujuan <span class="required-mark">*</span></label>
                    <input type="text" id="tlr-tr-target-acc" class="input-control" value="${transferTargetAcc}" required />
                  </div>
                  <div class="form-group">
                    <label for="tlr-tr-recipient">Nama Pemilik Rekening Tujuan <span class="required-mark">*</span></label>
                    <input type="text" id="tlr-tr-recipient" class="input-control" value="${transferRecipientName}" required />
                  </div>
                  <div class="form-group">
                    <label for="tlr-tr-note">Berita / Keterangan</label>
                    <input type="text" id="tlr-tr-note" class="input-control" value="${transferNote}" />
                  </div>
                  <div class="form-group full-width">
                    <label for="tlr-tr-amount">Nominal Transfer (Min. Rp 10.000) <span class="required-mark">*</span></label>
                    <div class="input-currency-wrap">
                      <span class="currency-prefix">Rp</span>
                      <input type="text" inputmode="numeric" data-currency-input id="tlr-tr-amount" class="input-control" value="${transferAmount}" required />
                    </div>
                    <div class="quick-amt-row">
                      ${TRANSACTION_RULES.quickAmounts
                        .map(
                          (amt) =>
                            `<button type="button" class="filter-chip" data-tlr-tr-quick="${amt}">${formatIDR(amt)}</button>`
                        )
                        .join('')}
                    </div>
                  </div>
                </div>

                <div class="calc-result-panel" style="margin: 16px 0;">
                  <div class="calc-result-row"><span>Terbilang</span><strong id="tlr-tr-terbilang" style="font-style: italic;">${terbilangID(transferAmount)}</strong></div>
                  <div class="calc-result-row"><span>Biaya Admin Bank</span><strong id="tlr-tr-fee">${bankMeta.fee === 0 ? 'Gratis (Rp 0)' : formatIDR(bankMeta.fee)}</strong></div>
                  <div class="calc-result-row"><span>Total Didebit dari Pengirim</span><strong id="tlr-tr-total">${formatIDR(totalDebit)}</strong></div>
                  <div class="calc-result-row">
                    <span>Estimasi Saldo Akhir Pengirim</span>
                    <strong id="tlr-tr-after-bal" class="text-positive">
                      ${canTransfer ? formatIDR(srcAcc.balance - totalDebit) : '-'}
                    </strong>
                  </div>
                </div>

                <button type="submit" class="btn btn-primary btn-lg w-full" ${canTransfer ? '' : 'disabled'}>
                  <i data-lucide="send" width="18" height="18"></i>
                  Proses Transfer Nasabah & Terbitkan Resi
                </button>
              </form>
            </div>
          `
      }

      <div class="surface-plate" style="margin-top: 16px;">
        <div class="plate-head-row">
          <h3>Riwayat Transfer Loket</h3>
          <span class="pill-badge">${transferReceipts.length} Resi</span>
        </div>
        ${
          transferReceipts.length > 0
            ? `<ul class="activity-list">
                ${transferReceipts
                  .map(
                    (item) => `
                    <li class="activity-row">
                      <div class="activity-left">
                        <span class="activity-icon is-debit"><i data-lucide="arrow-up-right" width="16" height="16"></i></span>
                        <div>
                          <strong class="activity-title">${item.sourceAccountNumber} → ${item.recipientName} (${item.targetAccountNumber})</strong>
                          <span class="activity-sub">${item.refNumber} • ${item.targetBankName} • ${item.timestamp}</span>
                        </div>
                      </div>
                      <span class="activity-amount is-debit">- ${formatIDR(item.totalDebit)}</span>
                    </li>
                  `
                  )
                  .join('')}
              </ul>`
            : `<p class="text-muted">Belum ada transaksi transfer loket yang diproses pada sesi ini.</p>`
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

          <div class="segmented-bar" role="tablist" style="margin-bottom: 16px; grid-template-columns: repeat(3, 1fr);">
            <button type="button" class="seg-btn ${activeTab === 'deposit' ? 'active' : ''}" data-tlr-tab="deposit">
              <i data-lucide="arrow-down-left" width="16" height="16"></i> Setor Tunai
            </button>
            <button type="button" class="seg-btn ${activeTab === 'transfer' ? 'active' : ''}" data-tlr-tab="transfer">
              <i data-lucide="send" width="16" height="16"></i> Transfer Nasabah
            </button>
            <button type="button" class="seg-btn ${activeTab === 'withdraw-code' ? 'active' : ''}" data-tlr-tab="withdraw-code">
              <i data-lucide="qr-code" width="16" height="16"></i> Kode Tarik Tunai
            </button>
          </div>

          ${
            activeTab === 'deposit'
              ? renderDepositTab()
              : activeTab === 'transfer'
                ? renderTransferTab()
                : renderWithdrawCodeTab()
          }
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

    document.getElementById('tlr-open-qr-route')?.addEventListener('click', (e) => {
      const targetUrl = (e.currentTarget as HTMLButtonElement).dataset.url;
      if (targetUrl) {
        window.history.pushState(null, '', targetUrl);
        authService.navigatePublic('tarik-tunai');
      }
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

    // Transfer Nasabah Tab Events
    document.getElementById('tlr-tr-print')?.addEventListener('click', () => {
      window.print();
    });

    document.getElementById('tlr-tr-new')?.addEventListener('click', () => {
      activeTransferReceipt = null;
      errorMsg = '';
      draw();
    });

    const refreshTransferPreview = (): void => {
      const bankMeta =
        TRANSACTION_RULES.transferBanks.find((b) => b.code === transferBankCode) ??
        TRANSACTION_RULES.transferBanks[0];
      const total = transferAmount + bankMeta.fee;
      const src = accountService.getAccountByNumber(transferSourceQuery);
      const terbilangEl = document.getElementById('tlr-tr-terbilang');
      const feeEl = document.getElementById('tlr-tr-fee');
      const totalEl = document.getElementById('tlr-tr-total');
      const afterEl = document.getElementById('tlr-tr-after-bal');

      if (terbilangEl) terbilangEl.textContent = terbilangID(transferAmount);
      if (feeEl) feeEl.textContent = bankMeta.fee === 0 ? 'Gratis (Rp 0)' : formatIDR(bankMeta.fee);
      if (totalEl) totalEl.textContent = formatIDR(total);
      if (afterEl) {
        afterEl.textContent =
          src && src.productKind !== 'deposito' ? formatIDR(src.balance - total) : '-';
      }
    };

    const trSrcInput = document.getElementById('tlr-tr-src') as HTMLInputElement | null;
    trSrcInput?.addEventListener('input', () => {
      transferSourceQuery = trSrcInput.value;
      const src = accountService.getAccountByNumber(transferSourceQuery);
      const previewEl = document.getElementById('tlr-tr-src-preview');
      if (previewEl) {
        previewEl.innerHTML = renderAccountPreview(src);
        renderLucideIcons();
      }
      refreshTransferPreview();
      const submitBtn = document.querySelector<HTMLButtonElement>('#teller-transfer-form button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = !(src && src.productKind !== 'deposito');
      }
    });

    container.querySelectorAll<HTMLButtonElement>('[data-tlr-tr-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        transferSourceQuery = btn.dataset.tlrTrPick ?? '';
        draw();
      });
    });

    document.getElementById('tlr-tr-bank')?.addEventListener('change', (e) => {
      transferBankCode = (e.target as HTMLSelectElement).value;
      refreshTransferPreview();
    });

    const trTargetInput = document.getElementById('tlr-tr-target-acc') as HTMLInputElement | null;
    trTargetInput?.addEventListener('input', () => {
      transferTargetAcc = trTargetInput.value;
      if (transferBankCode === 'LENTERA') {
        const internal = accountService.getAccountByNumber(transferTargetAcc);
        if (internal) {
          transferRecipientName = internal.holderName;
          const recInput = document.getElementById('tlr-tr-recipient') as HTMLInputElement | null;
          if (recInput) recInput.value = internal.holderName;
        }
      }
    });

    const trAmtInput = document.getElementById('tlr-tr-amount') as HTMLInputElement | null;
    trAmtInput?.addEventListener('input', () => {
      transferAmount = parseCurrencyValue(trAmtInput.value);
      refreshTransferPreview();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-tlr-tr-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        transferAmount = Number(btn.dataset.tlrTrQuick) || 100_000;
        setCurrencyInputValue(trAmtInput, transferAmount);
        refreshTransferPreview();
      });
    });

    document.getElementById('teller-transfer-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      errorMsg = '';
      transferBankCode = (document.getElementById('tlr-tr-bank') as HTMLSelectElement).value;
      const bankMeta =
        TRANSACTION_RULES.transferBanks.find((b) => b.code === transferBankCode) ??
        TRANSACTION_RULES.transferBanks[0];
      transferTargetAcc = (document.getElementById('tlr-tr-target-acc') as HTMLInputElement).value.trim();
      transferRecipientName = (document.getElementById('tlr-tr-recipient') as HTMLInputElement).value.trim();
      transferNote = (document.getElementById('tlr-tr-note') as HTMLInputElement).value.trim();
      transferAmount = parseCurrencyValue((document.getElementById('tlr-tr-amount') as HTMLInputElement).value);

      const res = tellerService.executeCustomerTransfer({
        tellerName,
        sourceAccountNumber: transferSourceQuery,
        targetBankCode: bankMeta.code,
        targetBankName: bankMeta.name,
        targetAccountNumber: transferTargetAcc,
        recipientName: transferRecipientName,
        amount: transferAmount,
        fee: bankMeta.fee,
        note: transferNote,
      });

      if (!res.ok) {
        errorMsg = res.error;
        draw();
        return;
      }

      activeTransferReceipt = res.receipt;
      draw();
    });
  };

  draw();
}
