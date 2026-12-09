import { accountService } from './account.service.ts';
import { formatDateTimeID, terbilangID } from './format.service.ts';
import { ledgerService } from './ledger.service.ts';
import { loadFromSession, saveToSession } from './storage.service.ts';

const TELLER_STORAGE_KEY = 'lentera_mbanking_teller_v1';
const TELLER_WD_STORAGE_KEY = 'lentera_mbanking_teller_wd_v1';
const TELLER_TR_STORAGE_KEY = 'lentera_mbanking_teller_tr_v1';

export interface TellerTransferPayload {
  tellerName: string;
  sourceAccountNumber: string;
  targetBankCode: string;
  targetBankName: string;
  targetAccountNumber: string;
  recipientName: string;
  amount: number;
  fee: number;
  note: string;
}

export interface TellerTransferReceipt {
  refNumber: string;
  timestamp: string;
  tellerName: string;
  sourceAccountNumber: string;
  senderName: string;
  targetBankName: string;
  targetAccountNumber: string;
  recipientName: string;
  amount: number;
  fee: number;
  totalDebit: number;
  amountInWords: string;
  balanceBefore: number;
  balanceAfter: number;
  note: string;
}

export interface TellerDepositPayload {
  tellerName: string;
  accountNumber: string;
  depositorName: string;
  depositorPhone: string;
  amount: number;
  note: string;
}

export interface TellerDepositReceipt {
  refNumber: string;
  timestamp: string;
  tellerName: string;
  accountId: string;
  accountNumber: string;
  holderName: string;
  productLabel: string;
  depositorName: string;
  depositorPhone: string;
  amount: number;
  amountInWords: string;
  balanceBefore: number;
  balanceAfter: number;
  note: string;
}

export type WithdrawalTokenStatus = 'MENUNGGU_SCAN' | 'BERHASIL' | 'DIBATALKAN';

export interface CashWithdrawalToken {
  code: string;
  qrPayload: string;
  amount: number;
  amountInWords: string;
  tellerName: string;
  createdAt: string;
  status: WithdrawalTokenStatus;
  redeemedByAccount?: string;
  redeemedByName?: string;
  redeemedAt?: string;
}

/**
 * Tanggung jawab tunggal: Mengelola transaksi Setor Tunai dan pembuatan/penukaran
 * Kode QR Tarik Tunai pada Dasbor Staff Teller.
 */
class TellerService {
  private receipts: TellerDepositReceipt[];
  private withdrawalTokens: CashWithdrawalToken[];
  private transferReceipts: TellerTransferReceipt[];

  constructor() {
    this.receipts = loadFromSession<TellerDepositReceipt[]>(TELLER_STORAGE_KEY, []);
    this.withdrawalTokens = loadFromSession<CashWithdrawalToken[]>(TELLER_WD_STORAGE_KEY, []);
    this.transferReceipts = loadFromSession<TellerTransferReceipt[]>(TELLER_TR_STORAGE_KEY, []);
  }

  public getReceipts(): readonly TellerDepositReceipt[] {
    return this.receipts;
  }

  public getTransferReceipts(): readonly TellerTransferReceipt[] {
    return this.transferReceipts;
  }

  public getWithdrawalTokens(): readonly CashWithdrawalToken[] {
    return this.withdrawalTokens;
  }

  public getPendingWithdrawalTokens(): readonly CashWithdrawalToken[] {
    return this.withdrawalTokens.filter((t) => t.status === 'MENUNGGU_SCAN');
  }

  public getDailySummary(): { count: number; totalCashIn: number; pendingWithdrawals: number } {
    return {
      count: this.receipts.length,
      totalCashIn: this.receipts.reduce((sum, r) => sum + r.amount, 0),
      pendingWithdrawals: this.getPendingWithdrawalTokens().length,
    };
  }

  public executeCashDeposit(
    payload: TellerDepositPayload
  ): { ok: true; receipt: TellerDepositReceipt } | { ok: false; error: string } {
    const acc = accountService.getAccountByNumber(payload.accountNumber);
    if (!acc) {
      return { ok: false, error: `Nomor rekening "${payload.accountNumber}" tidak ditemukan.` };
    }
    if (acc.productKind === 'deposito') {
      return {
        ok: false,
        error: 'Rekening Deposito berjangka tidak dapat menerima setor tunai langsung. Pilih rekening Tabungan atau Giro.',
      };
    }
    if (!Number.isFinite(payload.amount) || payload.amount < 10_000) {
      return { ok: false, error: 'Nominal setor tunai minimal Rp 10.000.' };
    }
    if (!payload.depositorName.trim()) {
      return { ok: false, error: 'Masukkan nama penyetor.' };
    }

    const balanceBefore = acc.balance;
    const roundedAmount = Math.round(payload.amount);
    const creditRes = accountService.creditAccount(acc.id, roundedAmount);
    if (!creditRes.ok) {
      return { ok: false, error: creditRes.error };
    }

    const productLabel =
      acc.productKind === 'tabungan'
        ? acc.productName ?? 'Tabungan Lentera'
        : 'Giro Lentera Niaga';

    const depositor = payload.depositorName.trim();
    const cleanNote = payload.note.trim();

    ledgerService.recordEntry({
      productKind: acc.productKind,
      accountNumber: acc.accountNumber,
      description: `Setor Tunai Teller oleh ${depositor}${cleanNote ? ` — ${cleanNote}` : ''}`,
      amount: roundedAmount,
      type: 'CREDIT',
    });

    const receipt: TellerDepositReceipt = {
      refNumber: `TLR-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`,
      timestamp: formatDateTimeID(new Date()),
      tellerName: payload.tellerName.trim() || 'Siti Rahma (Loket 02)',
      accountId: acc.id,
      accountNumber: acc.accountNumber,
      holderName: acc.holderName,
      productLabel,
      depositorName: depositor,
      depositorPhone: payload.depositorPhone.trim() || '-',
      amount: roundedAmount,
      amountInWords: terbilangID(roundedAmount),
      balanceBefore,
      balanceAfter: creditRes.account.balance,
      note: cleanNote || 'Setoran Tunai Loket',
    };

    this.receipts = [receipt, ...this.receipts];
    saveToSession(TELLER_STORAGE_KEY, this.receipts);

    return { ok: true, receipt };
  }

  public createWithdrawalCode(params: {
    tellerName: string;
    amount: number;
  }): { ok: true; token: CashWithdrawalToken } | { ok: false; error: string } {
    if (!Number.isFinite(params.amount) || params.amount < 50_000) {
      return { ok: false, error: 'Nominal tarik tunai minimal Rp 50.000.' };
    }
    const rounded = Math.round(params.amount);
    const numCode = Math.floor(100000 + Math.random() * 899999);
    const code = `WD-${numCode}`;
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const qrPayload = `${baseUrl}?route=tarik-tunai&code=${encodeURIComponent(code)}&amount=${rounded}`;

    const token: CashWithdrawalToken = {
      code,
      qrPayload,
      amount: rounded,
      amountInWords: terbilangID(rounded),
      tellerName: params.tellerName.trim() || 'Siti Rahma (Loket 02)',
      createdAt: formatDateTimeID(new Date()),
      status: 'MENUNGGU_SCAN',
    };

    this.withdrawalTokens = [token, ...this.withdrawalTokens];
    saveToSession(TELLER_WD_STORAGE_KEY, this.withdrawalTokens);
    return { ok: true, token };
  }

  public findPendingToken(codeOrPayload: string): CashWithdrawalToken | undefined {
    const clean = codeOrPayload.trim().toUpperCase();
    return this.withdrawalTokens.find(
      (t) =>
        t.status === 'MENUNGGU_SCAN' &&
        (t.code === clean || t.qrPayload === clean || t.code === `WD-${clean}`)
    );
  }

  public redeemWithdrawalCode(
    codeOrPayload: string,
    sourceAccountId: string,
    fallbackAmount?: number
  ): { ok: true; token: CashWithdrawalToken; accountNumber: string } | { ok: false; error: string } {
    let token = this.findPendingToken(codeOrPayload);
    if (!token && fallbackAmount && fallbackAmount >= 50_000) {
      const cleanCode = codeOrPayload.trim().toUpperCase() || `WD-${String(Date.now()).slice(-6)}`;
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      token = {
        code: cleanCode,
        qrPayload: `${baseUrl}?route=tarik-tunai&code=${encodeURIComponent(cleanCode)}&amount=${Math.round(fallbackAmount)}`,
        amount: Math.round(fallbackAmount),
        amountInWords: terbilangID(fallbackAmount),
        tellerName: 'Loket Teller LENTERA',
        createdAt: formatDateTimeID(new Date()),
        status: 'MENUNGGU_SCAN',
      };
      this.withdrawalTokens = [token, ...this.withdrawalTokens];
    }
    if (!token) {
      return { ok: false, error: 'Kode tarik tunai tidak valid, sudah digunakan, atau dibatalkan.' };
    }

    const debitRes = accountService.debitAccount(sourceAccountId, token.amount);
    if (!debitRes.ok) {
      return { ok: false, error: debitRes.error };
    }

    const updated: CashWithdrawalToken = {
      ...token,
      status: 'BERHASIL',
      redeemedByAccount: debitRes.account.accountNumber,
      redeemedByName: debitRes.account.holderName,
      redeemedAt: formatDateTimeID(new Date()),
    };

    this.withdrawalTokens = this.withdrawalTokens.map((t) =>
      t.code === token.code ? updated : t
    );
    saveToSession(TELLER_WD_STORAGE_KEY, this.withdrawalTokens);

    ledgerService.recordEntry({
      productKind: debitRes.account.productKind,
      accountNumber: debitRes.account.accountNumber,
      description: `Tarik Tunai Teller (${token.code} • ${token.tellerName})`,
      amount: token.amount,
      type: 'DEBIT',
    });

    return { ok: true, token: updated, accountNumber: debitRes.account.accountNumber };
  }

  public cancelWithdrawalCode(code: string): void {
    this.withdrawalTokens = this.withdrawalTokens.map((t) =>
      t.code === code && t.status === 'MENUNGGU_SCAN' ? { ...t, status: 'DIBATALKAN' } : t
    );
    saveToSession(TELLER_WD_STORAGE_KEY, this.withdrawalTokens);
  }

  public executeCustomerTransfer(
    payload: TellerTransferPayload
  ): { ok: true; receipt: TellerTransferReceipt } | { ok: false; error: string } {
    const srcAcc = accountService.getAccountByNumber(payload.sourceAccountNumber);
    if (!srcAcc) {
      return { ok: false, error: `Rekening sumber "${payload.sourceAccountNumber}" tidak ditemukan.` };
    }
    if (srcAcc.productKind === 'deposito') {
      return { ok: false, error: 'Rekening Deposito berjangka tidak dapat digunakan untuk transfer.' };
    }
    if (!Number.isFinite(payload.amount) || payload.amount < 10_000) {
      return { ok: false, error: 'Nominal transfer minimal Rp 10.000.' };
    }
    const cleanTargetAcc = payload.targetAccountNumber.trim();
    const cleanRecipient = payload.recipientName.trim();
    if (!cleanTargetAcc || !cleanRecipient) {
      return { ok: false, error: 'Lengkapi nomor rekening tujuan dan nama penerima.' };
    }

    const roundedAmount = Math.round(payload.amount);
    const fee = Math.max(0, Math.round(payload.fee));
    const totalDebit = roundedAmount + fee;
    const balanceBefore = srcAcc.balance;

    const debitRes = accountService.debitAccount(srcAcc.id, totalDebit);
    if (!debitRes.ok) {
      return { ok: false, error: debitRes.error };
    }

    // Jika tujuan adalah sesama rekening LENTERA yang ada di portofolio, kreditkan juga
    if (payload.targetBankCode === 'LENTERA') {
      const internalTarget = accountService.getAccountByNumber(cleanTargetAcc);
      if (internalTarget && internalTarget.id !== srcAcc.id && internalTarget.productKind !== 'deposito') {
        accountService.creditAccount(internalTarget.id, roundedAmount);
        ledgerService.recordEntry({
          productKind: internalTarget.productKind,
          accountNumber: internalTarget.accountNumber,
          description: `Transfer Masuk via Teller dari ${srcAcc.holderName} (${srcAcc.accountNumber})`,
          amount: roundedAmount,
          type: 'CREDIT',
        });
      }
    }

    const cleanNote = payload.note.trim();
    ledgerService.recordEntry({
      productKind: srcAcc.productKind,
      accountNumber: srcAcc.accountNumber,
      description: `Transfer via Teller ke ${payload.targetBankCode} (${cleanTargetAcc}) a.n. ${cleanRecipient}${cleanNote ? ` — ${cleanNote}` : ''}`,
      amount: totalDebit,
      type: 'DEBIT',
    });

    const receipt: TellerTransferReceipt = {
      refNumber: `TTR-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`,
      timestamp: formatDateTimeID(new Date()),
      tellerName: payload.tellerName.trim() || 'Siti Rahma (Loket 02)',
      sourceAccountNumber: srcAcc.accountNumber,
      senderName: srcAcc.holderName,
      targetBankName: payload.targetBankName,
      targetAccountNumber: cleanTargetAcc,
      recipientName: cleanRecipient,
      amount: roundedAmount,
      fee,
      totalDebit,
      amountInWords: terbilangID(roundedAmount),
      balanceBefore,
      balanceAfter: debitRes.account.balance,
      note: cleanNote || 'Transfer Loket Teller',
    };

    this.transferReceipts = [receipt, ...this.transferReceipts];
    saveToSession(TELLER_TR_STORAGE_KEY, this.transferReceipts);
    return { ok: true, receipt };
  }

  public reset(): void {
    this.receipts = [];
    this.withdrawalTokens = [];
    this.transferReceipts = [];
    saveToSession(TELLER_STORAGE_KEY, this.receipts);
    saveToSession(TELLER_WD_STORAGE_KEY, this.withdrawalTokens);
    saveToSession(TELLER_TR_STORAGE_KEY, this.transferReceipts);
  }
}

export const tellerService = new TellerService();
