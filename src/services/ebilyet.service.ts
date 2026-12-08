import type { CreateEBilyetPayload, EBilyetGiro } from '../types/giro.ts';
import { accountService } from './account.service.ts';
import { formatDateTimeID, terbilangID } from './format.service.ts';
import { ledgerService } from './ledger.service.ts';
import { loadFromSession, saveToSession } from './storage.service.ts';

const EBILYET_STORAGE_KEY = 'lentera_mbanking_ebilyet_v1';

/**
 * Tanggung jawab tunggal: Mengelola penerbitan, penyimpanan, kliring (pencairan),
 * dan pembatalan e-Bilyet Giro nasabah.
 */
class EBilyetService {
  private items: EBilyetGiro[];

  constructor() {
    this.items = loadFromSession<EBilyetGiro[]>(EBILYET_STORAGE_KEY, []);
  }

  public getAll(): readonly EBilyetGiro[] {
    return this.items;
  }

  public getByAccountId(accountId: string): readonly EBilyetGiro[] {
    return this.items.filter((item) => item.accountId === accountId);
  }

  public getNextSerialNumber(): string {
    const nextNum = this.items.length + 1;
    return String(nextNum).padStart(6, '0');
  }

  public issue(payload: CreateEBilyetPayload): { ok: true; bilyet: EBilyetGiro } | { ok: false; error: string } {
    const acc = accountService.getAccountById(payload.accountId);
    if (!acc || acc.productKind !== 'giro') {
      return { ok: false, error: 'Rekening Giro sumber tidak ditemukan.' };
    }
    if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
      return { ok: false, error: 'Nominal e-Bilyet Giro harus lebih dari Rp 0.' };
    }
    if (!payload.recipientAccountNumber.trim() || !payload.recipientName.trim() || !payload.recipientBank.trim()) {
      return { ok: false, error: 'Lengkapi data rekening, nama penerima, dan bank tujuan.' };
    }

    const bilyet: EBilyetGiro = {
      id: `bg-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      serialNumber: this.getNextSerialNumber(),
      accountId: acc.id,
      accountNumber: acc.accountNumber,
      drawerName: acc.holderName,
      effectiveDate: payload.effectiveDate,
      issueCity: payload.issueCity.trim() || 'Palembang',
      issueDate: payload.issueDate,
      amount: Math.round(payload.amount),
      amountInWords: terbilangID(payload.amount),
      recipientAccountNumber: payload.recipientAccountNumber.trim(),
      recipientName: payload.recipientName.trim(),
      recipientBank: payload.recipientBank.trim(),
      signatureDataUrl: payload.signatureDataUrl,
      hasOfficialStamp: payload.hasOfficialStamp,
      status: 'MENUNGGU_KLIRING',
      createdAt: formatDateTimeID(new Date()),
    };

    this.items = [bilyet, ...this.items];
    saveToSession(EBILYET_STORAGE_KEY, this.items);
    return { ok: true, bilyet };
  }

  public clearBilyet(id: string): { ok: true; bilyet: EBilyetGiro } | { ok: false; error: string } {
    const target = this.items.find((b) => b.id === id);
    if (!target) {
      return { ok: false, error: 'Warkat e-Bilyet Giro tidak ditemukan.' };
    }
    if (target.status !== 'MENUNGGU_KLIRING') {
      return { ok: false, error: 'Warkat ini sudah diproses atau dibatalkan.' };
    }

    const debitRes = accountService.debitAccount(target.accountId, target.amount);
    if (!debitRes.ok) {
      return { ok: false, error: debitRes.error };
    }

    const updated: EBilyetGiro = {
      ...target,
      status: 'CAIR',
      clearedAt: formatDateTimeID(new Date()),
    };

    this.items = this.items.map((b) => (b.id === id ? updated : b));
    saveToSession(EBILYET_STORAGE_KEY, this.items);

    ledgerService.recordEntry({
      productKind: 'giro',
      accountNumber: target.accountNumber,
      description: `Kliring e-Bilyet Giro No. ${target.serialNumber} (${target.recipientName})`,
      amount: target.amount,
      type: 'DEBIT',
    });

    return { ok: true, bilyet: updated };
  }

  public cancelBilyet(id: string): { ok: true; bilyet: EBilyetGiro } | { ok: false; error: string } {
    const target = this.items.find((b) => b.id === id);
    if (!target || target.status !== 'MENUNGGU_KLIRING') {
      return { ok: false, error: 'Hanya warkat berstatus Menunggu Kliring yang dapat dibatalkan.' };
    }

    const updated: EBilyetGiro = { ...target, status: 'DIBATALKAN' };
    this.items = this.items.map((b) => (b.id === id ? updated : b));
    saveToSession(EBILYET_STORAGE_KEY, this.items);
    return { ok: true, bilyet: updated };
  }

  public reset(): void {
    this.items = [];
    saveToSession(EBILYET_STORAGE_KEY, this.items);
  }
}

export const ebilyetService = new EBilyetService();
