export type LoanKind = 'konsumtif' | 'umkm';

export interface LoanSimulationResult {
  kind: LoanKind;
  principal: number;
  tenorMonths: number;
  monthlyRatePercent: number;
  monthlyPrincipal: number;
  monthlyInterest: number;
  monthlyInstallment: number;
  provisionFee: number;
  netDisbursement: number;
  totalRepayment: number;
}

export interface LoanEligibilityResult {
  eligible: boolean;
  dsrPercent: number;
  maxDsrPercent: number;
  maxAllowedInstallment: number;
  reason: string;
}

export interface CreditDocumentItem {
  id: string;
  title: string;
  description: string;
  required: boolean;
  uploaded: boolean;
  fileName?: string;
}

export interface CreditVerificationReport {
  refNumber: string;
  generatedAt: string;
  decision: 'LAYAK' | 'PERLU_PENYESUAIAN';
  creditScore: number;
  riskTier: 'Risiko Rendah' | 'Risiko Menengah' | 'Risiko Tinggi';
  slikStatus: string;
  docsCompleteCount: number;
  docsRequiredCount: number;
  dsrPercent: number;
  maxDsrPercent: number;
  totalMonthlyDebt: number;
  netMonthlyCapacity: number;
  maxAllowedInstallment: number;
  recommendedPrincipal: number;
  recommendedTenor: number;
  simulation: LoanSimulationResult;
  summaryNotes: string[];
}

export interface LoanApplicationPayload {
  kind: LoanKind;
  principal: number;
  tenorMonths: number;
  purpose: string;
  disbursementAccountId: string;
  housingStatus?: string;
  externalMonthlyDebt?: number;
  // Individu (Konsumtif)
  employmentStatus?: string;
  companyName?: string;
  workYears?: number;
  monthlyIncome?: number;
  npwp?: string;
  // UMKM
  businessName?: string;
  businessSector?: string;
  businessYears?: number;
  businessAddress?: string;
  monthlyRevenue?: number;
  operationalCost?: number;
  nibNumber?: string;
  documents?: CreditDocumentItem[];
}

export interface ActiveLoan {
  id: string;
  contractNumber: string;
  kind: LoanKind;
  productName: string;
  principal: number;
  tenorMonths: number;
  monthlyRatePercent: number;
  monthlyInstallment: number;
  paidInstallments: number;
  remainingBalance: number;
  purpose: string;
  applicantSummary: string;
  dsrPercent: number;
  disbursementAccountNumber: string;
  openedAt: string;
  status: 'AKTIF' | 'LUNAS';
}
