export type EBilyetStatus = 'MENUNGGU_KLIRING' | 'CAIR' | 'DIBATALKAN';

export interface EBilyetGiro {
  id: string;
  serialNumber: string;
  accountId: string;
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
  status: EBilyetStatus;
  createdAt: string;
  clearedAt?: string;
}

export interface CreateEBilyetPayload {
  accountId: string;
  effectiveDate: string;
  issueCity: string;
  issueDate: string;
  amount: number;
  recipientAccountNumber: string;
  recipientName: string;
  recipientBank: string;
  signatureDataUrl: string | null;
  hasOfficialStamp: boolean;
}
