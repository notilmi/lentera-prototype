import { TRANSACTION_RULES } from '../config/product-rules.ts';
import { accountService } from '../services/account.service.ts';
import { ebilyetService } from '../services/ebilyet.service.ts';
import {
  bindCurrencyInputs,
  formatDateID,
  formatIDR,
  formatThousandID,
  parseCurrencyValue,
  terbilangID,
} from '../services/format.service.ts';
import { routerService } from '../services/router.service.ts';
import type { GiroAccount } from '../types/account.ts';
import type { EBilyetGiro } from '../types/giro.ts';
import type { RouteParams } from '../types/navigation.ts';
import { renderLucideIcons } from '../ui/icons.ts';
import { modalController } from '../ui/modal.controller.ts';

type EBilyetTab = 'issue' | 'list';

const LANTERN_SVG = `
  <svg viewBox="0 0 64 76" fill="none" xmlns="http://www.w3.org/2000/svg" class="ebilyet-lantern-svg">
    <path d="M32 3L40 12H24L32 3Z" fill="currentColor"/>
    <rect x="20" y="13" width="24" height="5" rx="2" fill="currentColor"/>
    <path d="M16 22C16 19.8 17.8 18 20 18H44C46.2 18 48 19.8 48 22V48C48 51.5 45.2 54 42 54H22C18.8 54 16 51.5 16 48V22Z" stroke="currentColor" stroke-width="3.5"/>
    <ellipse cx="32" cy="36" rx="8" ry="12" stroke="currentColor" stroke-width="3"/>
    <path d="M12 24C8 29 8 43 12 48" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <path d="M52 24C56 29 56 43 52 48" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <rect x="21" y="55" width="22" height="5" rx="2" fill="currentColor"/>
    <path d="M24 61H40L32 72L24 61Z" fill="currentColor"/>
  </svg>
`;

function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '........................................';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return formatDateID(parsed);
}

function renderBilyetPaper(data: {
  serialNumber: string;
  accountNumber: string;
  drawerName: string;
  effectiveDate: string;
  issueCity: string;
  issueDate: string;
  amount: number;
  amountInWords: string;
  recipientAccountNumber: string;
  recipientName: string;
  recipientBank: string;
  signatureDataUrl: string | null;
  hasOfficialStamp: boolean;
  status?: EBilyetGiro['status'];
}): string {
  const numText = data.amount > 0 ? formatThousandID(data.amount) : '';
  const wordsText = data.amount > 0 ? data.amountInWords : '........................................................';
  const effText = formatDisplayDate(data.effectiveDate);
  const issDateText = formatDisplayDate(data.issueDate);

  return `
    <div class="ebilyet-paper">
      <div class="ebilyet-corner-tl" aria-hidden="true"></div>
      <div class="ebilyet-corner-br" aria-hidden="true"></div>
      <div class="ebilyet-watermark" aria-hidden="true">${LANTERN_SVG}</div>

      ${
        data.status === 'CAIR'
          ? `<div class="ebilyet-status-stamp is-cair">LUNAS / CAIR</div>`
          : data.status === 'DIBATALKAN'
            ? `<div class="ebilyet-status-stamp is-void">DIBATALKAN</div>`
            : ''
      }

      <div class="ebilyet-header">
        <div class="ebilyet-brand">
          <div class="ebilyet-brand-icon">${LANTERN_SVG}</div>
          <div>
            <div class="ebilyet-brand-name">LENTERA<br/>BANK</div>
            <div class="ebilyet-brand-tag">Light Your Financial Future</div>
          </div>
        </div>
        <div class="ebilyet-serial-pill">BILYET GIRO No. ${data.serialNumber}</div>
      </div>

      <div class="ebilyet-body">
        <p class="ebilyet-line">
          Diminta kepada Saudara supaya pada tanggal
          <span class="ebilyet-dotted">${effText}</span>
          memindahkan dana
        </p>

        <div class="ebilyet-line ebilyet-amount-row">
          <span>atas beban rekening kami sejumlah Rp</span>
          <span class="ebilyet-nominal-box">${numText}</span>
          <span class="ebilyet-dotted ebilyet-words-field">(${wordsText})*</span>
        </div>

        <p class="ebilyet-line">
          untuk untung rekening nomor
          <span class="ebilyet-dotted">${data.recipientAccountNumber || '............................'}</span>
          atas nama
          <span class="ebilyet-dotted">${data.recipientName || '............................'}</span>
          Pada Bank
          <span class="ebilyet-dotted">${data.recipientBank || '....................'}</span>
        </p>
      </div>

      <div class="ebilyet-footer">
        <div class="ebilyet-footer-left">
          <div class="ebilyet-drawer-line">Rek. Giro: <strong>${data.accountNumber}</strong></div>
          <div class="ebilyet-drawer-line">Penarik: <strong>${data.drawerName}</strong></div>
          <div class="ebilyet-footnote">*) Nominal dalam huruf</div>
        </div>

        <div class="ebilyet-footer-right">
          <div class="ebilyet-place-date">
            ${data.issueCity || 'Palembang'}, <span class="ebilyet-dotted">${issDateText}</span>
          </div>
          <div class="ebilyet-sign-label">Tanda Tangan (dan Cap Perusahaan)</div>
          <div class="ebilyet-sign-box">
            ${data.signatureDataUrl ? `<img src="${data.signatureDataUrl}" alt="Tanda Tangan" class="ebilyet-sign-img" />` : ''}
            ${
              data.hasOfficialStamp
                ? `<span class="ebilyet-company-stamp">CAP RESMI<br/>${data.drawerName.slice(0, 16).toUpperCase()}</span>`
                : ''
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Tanggung jawab tunggal: Merender halaman terdedikasi e-Bilyet Giro
 * (penerbitan warkat dengan live preview 1:1, kanvas tanda tangan, & kliring simulasi).
 */
export function renderEBilyetGiroScreen(container: HTMLElement, params?: RouteParams): void {
  const giroAccounts = accountService
    .getAccounts()
    .filter((a): a is GiroAccount => a.productKind === 'giro');

  if (giroAccounts.length === 0) {
    container.innerHTML = `
      <div class="surface-plate empty-inline">
        <i data-lucide="building-2" width="32" height="32"></i>
        <p>Anda belum memiliki rekening Giro Lentera Niaga. Buka rekening Giro terlebih dahulu untuk menerbitkan e-Bilyet Giro.</p>
        <button type="button" class="btn btn-primary btn-sm" id="ebg-open-giro">Buka Giro Niaga</button>
      </div>
    `;
    document.getElementById('ebg-open-giro')?.addEventListener('click', () => {
      routerService.navigate('apply', { product: 'giro' });
    });
    renderLucideIcons();
    return;
  }

  let selectedAccount =
    giroAccounts.find((g) => g.id === params?.accountId) ?? giroAccounts[0];
  let activeTab: EBilyetTab = 'issue';

  const todayIso = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

  const formDraft = {
    effectiveDate: nextWeek,
    issueCity: 'Palembang',
    issueDate: todayIso,
    amount: 5_000_000,
    recipientAccountNumber: '112000988776',
    recipientName: 'PT Sriwijaya Logistik',
    recipientBank: 'Bank Mandiri',
    signatureDataUrl: null as string | null,
    hasOfficialStamp: true,
  };

  const draw = (): void => {
    const accountBilyets = ebilyetService.getByAccountId(selectedAccount.id);

    container.innerHTML = `
      <div class="screen-stack">
        <div class="segmented-bar" role="tablist">
          <button type="button" class="seg-btn ${activeTab === 'issue' ? 'active' : ''}" data-ebg-tab="issue">
            <i data-lucide="file-check-2" width="16" height="16"></i> Terbitkan e-Bilyet
          </button>
          <button type="button" class="seg-btn ${activeTab === 'list' ? 'active' : ''}" data-ebg-tab="list">
            <i data-lucide="layers" width="16" height="16"></i> Daftar Warkat (${accountBilyets.length})
          </button>
        </div>

        ${
          activeTab === 'issue'
            ? renderIssueTab(selectedAccount)
            : renderListTab(accountBilyets)
        }
      </div>
    `;

    bindEvents();
    bindCurrencyInputs(container);
    renderLucideIcons();
  };

  const renderIssueTab = (acc: GiroAccount): string => {
    const previewHtml = renderBilyetPaper({
      serialNumber: ebilyetService.getNextSerialNumber(),
      accountNumber: acc.accountNumber,
      drawerName: acc.holderName,
      effectiveDate: formDraft.effectiveDate,
      issueCity: formDraft.issueCity,
      issueDate: formDraft.issueDate,
      amount: formDraft.amount,
      amountInWords: terbilangID(formDraft.amount),
      recipientAccountNumber: formDraft.recipientAccountNumber,
      recipientName: formDraft.recipientName,
      recipientBank: formDraft.recipientBank,
      signatureDataUrl: formDraft.signatureDataUrl,
      hasOfficialStamp: formDraft.hasOfficialStamp,
    });

    return `
      <div class="surface-plate">
        <div class="pane-header">
          <div>
            <h3>Pratinjau Warkat e-Bilyet Giro</h3>
            <p>Tampilan warkat terbarui otomatis sesuai data yang Anda isikan di bawah.</p>
          </div>
          <span class="pill-badge badge-lime">Saldo Giro: ${formatIDR(acc.balance)}</span>
        </div>

        <div class="ebilyet-preview-scroll" id="ebg-live-preview">
          ${previewHtml}
        </div>
      </div>

      <div class="surface-plate">
        <form id="ebg-issue-form">
          <div class="form-grid">
            ${
              giroAccounts.length > 1
                ? `<div class="form-group full-width">
                    <label for="ebg-acc">Rekening Giro Penarik</label>
                    <select id="ebg-acc" class="input-control">
                      ${giroAccounts
                        .map(
                          (g) =>
                            `<option value="${g.id}" ${g.id === acc.id ? 'selected' : ''}>${g.holderName} (${g.accountNumber}) — ${formatIDR(g.balance)}</option>`
                        )
                        .join('')}
                    </select>
                  </div>`
                : ''
            }
            <div class="form-group">
              <label for="ebg-eff-date">Tanggal Efektif Pemindahbukuan <span class="required-mark">*</span></label>
              <input type="date" id="ebg-eff-date" class="input-control" value="${formDraft.effectiveDate}" required />
            </div>
            <div class="form-group">
              <label for="ebg-amount">Nominal Pemindahbukuan <span class="required-mark">*</span></label>
              <div class="input-currency-wrap">
                <span class="currency-prefix">Rp</span>
                <input type="text" inputmode="numeric" data-currency-input id="ebg-amount" class="input-control" value="${formDraft.amount}" required />
              </div>
            </div>
            <div class="form-group">
              <label for="ebg-rec-acc">Nomor Rekening Penerima <span class="required-mark">*</span></label>
              <input type="text" id="ebg-rec-acc" class="input-control" value="${formDraft.recipientAccountNumber}" required />
            </div>
            <div class="form-group">
              <label for="ebg-rec-name">Atas Nama Penerima <span class="required-mark">*</span></label>
              <input type="text" id="ebg-rec-name" class="input-control" value="${formDraft.recipientName}" required />
            </div>
            <div class="form-group">
              <label for="ebg-rec-bank">Pada Bank Tujuan <span class="required-mark">*</span></label>
              <select id="ebg-rec-bank" class="input-control" required>
                ${TRANSACTION_RULES.transferBanks
                  .map(
                    (b) =>
                      `<option value="${b.name}" ${formDraft.recipientBank === b.name ? 'selected' : ''}>${b.name}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="ebg-city">Kota & Tanggal Terbit</label>
              <div style="display:flex; gap:8px;">
                <input type="text" id="ebg-city" class="input-control" value="${formDraft.issueCity}" required />
                <input type="date" id="ebg-issue-date" class="input-control" value="${formDraft.issueDate}" required />
              </div>
            </div>

            <div class="form-group full-width">
              <label>Tanda Tangan Digital & Cap Perusahaan</label>
              <div class="ebilyet-sign-pad-wrap">
                <canvas id="ebg-sign-canvas" class="ebilyet-sign-canvas" width="380" height="110"></canvas>
                <div class="ebilyet-sign-tools">
                  <button type="button" class="btn btn-secondary btn-sm" id="ebg-sign-clear">Hapus Goresan</button>
                  <button type="button" class="btn btn-tertiary btn-sm" id="ebg-sign-demo">
                    <i data-lucide="sparkles" width="14" height="14"></i> Bubuhkan TTD Demo
                  </button>
                  <label class="checkbox-row" style="margin: 0;">
                    <input type="checkbox" id="ebg-stamp-toggle" ${formDraft.hasOfficialStamp ? 'checked' : ''} />
                    <span>Cap Perusahaan</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg w-full" style="margin-top: 14px;">
            <i data-lucide="file-check-2" width="18" height="18"></i>
            Terbitkan e-Bilyet Giro No. ${ebilyetService.getNextSerialNumber()}
          </button>
        </form>
      </div>
    `;
  };

  const renderListTab = (list: readonly EBilyetGiro[]): string => {
    if (list.length === 0) {
      return `
        <div class="surface-plate empty-inline">
          <i data-lucide="file-text" width="32" height="32"></i>
          <p>Belum ada e-Bilyet Giro yang diterbitkan untuk rekening ini.</p>
          <button type="button" class="btn btn-primary btn-sm" id="ebg-go-issue">Terbitkan e-Bilyet Pertama</button>
        </div>
      `;
    }

    return `
      <div class="ebilyet-list-stack">
        ${list
          .map((item) => {
            const isPending = item.status === 'MENUNGGU_KLIRING';
            const badgeText =
              item.status === 'CAIR'
                ? `CAIR • ${item.clearedAt}`
                : item.status === 'DIBATALKAN'
                  ? 'DIBATALKAN'
                  : 'MENUNGGU KLIRING';

            return `
              <div class="surface-plate">
                <div class="plate-head-row">
                  <div>
                    <strong>Warkat No. ${item.serialNumber}</strong>
                    <span class="row-sub">Penerima: ${item.recipientName} (${item.recipientBank}) • Terbit ${item.createdAt}</span>
                  </div>
                  <span class="pill-badge ${item.status === 'CAIR' ? 'badge-lime' : ''}">${badgeText}</span>
                </div>

                <div class="ebilyet-preview-scroll" style="margin: 12px 0;">
                  ${renderBilyetPaper(item)}
                </div>

                <div class="ebilyet-card-actions">
                  ${
                    isPending
                      ? `<button type="button" class="btn btn-primary btn-sm" data-ebg-clear="${item.id}">
                          <i data-lucide="check-circle-2" width="15" height="15"></i>
                          Proses Kliring / Cairkan (${formatIDR(item.amount)})
                        </button>
                        <button type="button" class="btn btn-secondary btn-sm" data-ebg-void="${item.id}">
                          Batalkan Warkat
                        </button>`
                      : ''
                  }
                  <button type="button" class="btn btn-tertiary btn-sm" data-ebg-print>
                    <i data-lucide="file-text" width="14" height="14"></i> Cetak Warkat
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  };

  const refreshLivePreview = (): void => {
    const previewWrap = document.getElementById('ebg-live-preview');
    if (!previewWrap) return;
    previewWrap.innerHTML = renderBilyetPaper({
      serialNumber: ebilyetService.getNextSerialNumber(),
      accountNumber: selectedAccount.accountNumber,
      drawerName: selectedAccount.holderName,
      effectiveDate: formDraft.effectiveDate,
      issueCity: formDraft.issueCity,
      issueDate: formDraft.issueDate,
      amount: formDraft.amount,
      amountInWords: terbilangID(formDraft.amount),
      recipientAccountNumber: formDraft.recipientAccountNumber,
      recipientName: formDraft.recipientName,
      recipientBank: formDraft.recipientBank,
      signatureDataUrl: formDraft.signatureDataUrl,
      hasOfficialStamp: formDraft.hasOfficialStamp,
    });
  };

  const bindSignatureCanvas = (): void => {
    const canvas = document.getElementById('ebg-sign-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = '#0b2c66';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';

    let drawing = false;
    const getPos = (e: MouseEvent | TouchEvent): { x: number; y: number } => {
      const rect = canvas.getBoundingClientRect();
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    const start = (e: MouseEvent | TouchEvent): void => {
      drawing = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    };
    const move = (e: MouseEvent | TouchEvent): void => {
      if (!drawing) return;
      if ('touches' in e) e.preventDefault();
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    };
    const end = (): void => {
      if (!drawing) return;
      drawing = false;
      formDraft.signatureDataUrl = canvas.toDataURL('image/png');
      refreshLivePreview();
    };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);

    document.getElementById('ebg-sign-clear')?.addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      formDraft.signatureDataUrl = null;
      refreshLivePreview();
    });

    document.getElementById('ebg-sign-demo')?.addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.beginPath();
      ctx.moveTo(60, 72);
      ctx.bezierCurveTo(95, 25, 130, 88, 165, 45);
      ctx.bezierCurveTo(195, 20, 220, 82, 275, 58);
      ctx.lineTo(315, 62);
      ctx.stroke();
      formDraft.signatureDataUrl = canvas.toDataURL('image/png');
      refreshLivePreview();
    });
  };

  const bindEvents = (): void => {
    container.querySelectorAll<HTMLButtonElement>('[data-ebg-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.ebgTab as EBilyetTab;
        draw();
      });
    });

    document.getElementById('ebg-go-issue')?.addEventListener('click', () => {
      activeTab = 'issue';
      draw();
    });

    if (activeTab === 'issue') {
      bindSignatureCanvas();

      document.getElementById('ebg-acc')?.addEventListener('change', (e) => {
        const id = (e.target as HTMLSelectElement).value;
        const found = giroAccounts.find((g) => g.id === id);
        if (found) {
          selectedAccount = found;
          draw();
        }
      });

      const syncField = (id: string, cb: (val: string) => void): void => {
        document.getElementById(id)?.addEventListener('input', (e) => {
          cb((e.target as HTMLInputElement).value);
          refreshLivePreview();
        });
      };

      syncField('ebg-eff-date', (v) => (formDraft.effectiveDate = v));
      syncField('ebg-amount', (v) => (formDraft.amount = parseCurrencyValue(v)));
      syncField('ebg-rec-acc', (v) => (formDraft.recipientAccountNumber = v));
      syncField('ebg-rec-name', (v) => (formDraft.recipientName = v));
      syncField('ebg-city', (v) => (formDraft.issueCity = v));
      syncField('ebg-issue-date', (v) => (formDraft.issueDate = v));

      document.getElementById('ebg-rec-bank')?.addEventListener('change', (e) => {
        formDraft.recipientBank = (e.target as HTMLSelectElement).value;
        refreshLivePreview();
      });

      document.getElementById('ebg-stamp-toggle')?.addEventListener('change', (e) => {
        formDraft.hasOfficialStamp = (e.target as HTMLInputElement).checked;
        refreshLivePreview();
      });

      document.getElementById('ebg-issue-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const res = ebilyetService.issue({
          accountId: selectedAccount.id,
          effectiveDate: formDraft.effectiveDate,
          issueCity: formDraft.issueCity,
          issueDate: formDraft.issueDate,
          amount: formDraft.amount,
          recipientAccountNumber: formDraft.recipientAccountNumber,
          recipientName: formDraft.recipientName,
          recipientBank: formDraft.recipientBank,
          signatureDataUrl: formDraft.signatureDataUrl,
          hasOfficialStamp: formDraft.hasOfficialStamp,
        });

        if (!res.ok) {
          modalController.show({
            badge: 'Gagal Menerbitkan',
            title: 'Periksa Data e-Bilyet',
            subtitle: res.error,
            rows: [],
            ctaLabel: 'Perbaiki',
          });
          return;
        }

        modalController.show({
          badge: 'e-Bilyet Giro Terbit',
          title: `Warkat No. ${res.bilyet.serialNumber} Diterbitkan`,
          subtitle: 'Saldo Giro belum dipotong hingga warkat diproses kliring/cair.',
          rows: [
            { label: 'Penerima', value: `${res.bilyet.recipientName} (${res.bilyet.recipientBank})` },
            { label: 'Tanggal Efektif', value: formatDisplayDate(res.bilyet.effectiveDate) },
            { label: 'Nominal', value: formatIDR(res.bilyet.amount), highlight: true },
            { label: 'Status', value: 'MENUNGGU KLIRING' },
          ],
          ctaLabel: 'Lihat Daftar Warkat',
          onConfirm: () => {
            activeTab = 'list';
            draw();
          },
        });
      });
    }

    container.querySelectorAll<HTMLButtonElement>('[data-ebg-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ebgClear;
        if (!id) return;
        const res = ebilyetService.clearBilyet(id);
        if (!res.ok) {
          modalController.show({
            badge: 'Kliring Gagal',
            title: 'Saldo Giro Tidak Mencukupi',
            subtitle: res.error,
            rows: [],
            ctaLabel: 'Mengerti',
          });
          return;
        }

        // Refresh account reference balance
        const updatedAcc = accountService.getAccountById(selectedAccount.id);
        if (updatedAcc && updatedAcc.productKind === 'giro') selectedAccount = updatedAcc;

        modalController.show({
          badge: 'Kliring Berhasil',
          title: `e-Bilyet No. ${res.bilyet.serialNumber} Cair`,
          subtitle: 'Saldo Giro telah didebit dan mutasi tercatat di Riwayat.',
          rows: [
            { label: 'Nominal Didebit', value: formatIDR(res.bilyet.amount), highlight: true },
            { label: 'Penerima', value: res.bilyet.recipientName },
            { label: 'Sisa Saldo Giro', value: formatIDR(selectedAccount.balance) },
          ],
          ctaLabel: 'Selesai',
          onConfirm: () => draw(),
        });
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-ebg-void]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ebgVoid;
        if (id) {
          ebilyetService.cancelBilyet(id);
          draw();
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-ebg-print]').forEach((btn) => {
      btn.addEventListener('click', () => window.print());
    });
  };

  draw();
}
