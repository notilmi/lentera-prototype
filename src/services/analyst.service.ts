import type { LoanKind } from '../types/loan.ts';
import { formatDateTimeID, formatIDR } from './format.service.ts';

export interface FiveCScores {
  character: number; // 1-5
  capacity: number;  // 1-5
  capital: number;   // 1-5
  collateral: number;// 1-5
  condition: number; // 1-5
}

export interface SevenPScores {
  personality: number;   // 1-5
  party: number;         // 1-5
  purpose: number;       // 1-5
  prospect: number;      // 1-5
  payment: number;       // 1-5
  profitability: number; // 1-5
  protection: number;    // 1-5
}

export interface AnalystInput {
  analystName: string;
  applicantName: string;
  applicantNik: string;
  segment: LoanKind;
  requestedAmount: number;
  tenorMonths: number;
  monthlyNetCapacity: number;
  fiveC: FiveCScores;
  sevenP: SevenPScores;
  analystNotes: string;
}

export interface AnalystVerdict {
  refCode: string;
  checkedAt: string;
  eligible: boolean;
  fiveCScore: number; // 0-100
  sevenPScore: number; // 0-100
  totalScore: number; // 0-100
  grade: 'A (Sangat Layak)' | 'B (Layak)' | 'C (Diragukan / Kurang Layak)' | 'D (Tidak Layak)';
  reasons: string[];
}

export const DEMO_PASS_INPUT: AnalystInput = {
  analystName: 'Putri Wulandari (Analis Kredit Senior)',
  applicantName: 'Budi Santoso',
  applicantNik: '1671011405950002',
  segment: 'umkm',
  requestedAmount: 75_000_000,
  tenorMonths: 24,
  monthlyNetCapacity: 28_000_000,
  fiveC: {
    character: 5,
    capacity: 5,
    capital: 4,
    collateral: 4,
    condition: 5,
  },
  sevenP: {
    personality: 5,
    party: 4,
    purpose: 5,
    prospect: 5,
    payment: 5,
    profitability: 4,
    protection: 4,
  },
  analystNotes: 'Debitur kooperatif, SLIK Kolektibilitas 1 (Lancar), arus kas usaha positif 3 tahun berturut-turut.',
};

export const DEMO_FAIL_INPUT: AnalystInput = {
  analystName: 'Putri Wulandari (Analis Kredit Senior)',
  applicantName: 'Andi Wijaya',
  applicantNik: '1671092208910008',
  segment: 'konsumtif',
  requestedAmount: 120_000_000,
  tenorMonths: 12,
  monthlyNetCapacity: 6_000_000,
  fiveC: {
    character: 2,
    capacity: 1,
    capital: 2,
    collateral: 2,
    condition: 2,
  },
  sevenP: {
    personality: 2,
    party: 2,
    purpose: 2,
    prospect: 2,
    payment: 1,
    profitability: 2,
    protection: 2,
  },
  analystNotes: 'Ditemukan riwayat tunggakan pada SLIK Kol 3 serta rasio cicilan melebihi kemampuan bayar bulanan.',
};

/**
 * Tanggung jawab tunggal: Menghitung skor prinsip 5C & 7P serta menentukan
 * kelayakan akhir calon debitur untuk Portal Staff Analis Kredit.
 */
export function evaluate5C7P(input: AnalystInput): AnalystVerdict {
  const cSum =
    input.fiveC.character +
    input.fiveC.capacity +
    input.fiveC.capital +
    input.fiveC.collateral +
    input.fiveC.condition;
  const pSum =
    input.sevenP.personality +
    input.sevenP.party +
    input.sevenP.purpose +
    input.sevenP.prospect +
    input.sevenP.payment +
    input.sevenP.profitability +
    input.sevenP.protection;

  const fiveCScore = Math.round((cSum / 25) * 100);
  const sevenPScore = Math.round((pSum / 35) * 100);
  const totalScore = Math.round((fiveCScore + sevenPScore) / 2);

  const reasons: string[] = [];
  if (input.fiveC.character < 3) reasons.push('Character di bawah standar minimum (riwayat integritas / SLIK kurang baik).');
  if (input.fiveC.capacity < 3) reasons.push('Capacity lemah — kemampuan arus kas belum mencukupi kewajiban angsuran.');
  if (input.sevenP.payment < 3) reasons.push('Payment kurang meyakinkan — sumber pelunasan berisiko macet.');
  if (totalScore < 65) reasons.push(`Skor gabungan 5C & 7P (${totalScore}/100) berada di bawah ambang kelayakan minimal (65/100).`);

  const eligible =
    totalScore >= 65 &&
    input.fiveC.character >= 3 &&
    input.fiveC.capacity >= 3 &&
    input.sevenP.payment >= 3;

  if (eligible) {
    reasons.push(`Prinsip 5C memperoleh skor ${fiveCScore}/100 dan prinsip 7P memperoleh skor ${sevenPScore}/100.`);
    reasons.push(
      `Plafon ${formatIDR(input.requestedAmount)} (${input.tenorMonths} bln) dinilai aman terhadap kapasitas ${formatIDR(input.monthlyNetCapacity)}/bln.`
    );
  }

  const grade: AnalystVerdict['grade'] =
    totalScore >= 85
      ? 'A (Sangat Layak)'
      : totalScore >= 65 && eligible
        ? 'B (Layak)'
        : totalScore >= 50
          ? 'C (Diragukan / Kurang Layak)'
          : 'D (Tidak Layak)';

  return {
    refCode: `5C7P-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`,
    checkedAt: formatDateTimeID(new Date()),
    eligible,
    fiveCScore,
    sevenPScore,
    totalScore,
    grade,
    reasons,
  };
}

export type RatingRandomTier = 'high' | 'mixed' | 'low' | 'any';

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Mengacak seluruh skor variabel 5C dan 7P berdasarkan rentang rating simulasi.
 */
export function randomize5C7PByRating(tier: RatingRandomTier): {
  fiveC: FiveCScores;
  sevenP: SevenPScores;
} {
  const ranges: Record<RatingRandomTier, [number, number]> = {
    high: [4, 5],
    mixed: [2, 5],
    low: [1, 3],
    any: [1, 5],
  };
  const [min, max] = ranges[tier];

  return {
    fiveC: {
      character: randomInt(min, max),
      capacity: randomInt(min, max),
      capital: randomInt(min, max),
      collateral: randomInt(min, max),
      condition: randomInt(min, max),
    },
    sevenP: {
      personality: randomInt(min, max),
      party: randomInt(min, max),
      purpose: randomInt(min, max),
      prospect: randomInt(min, max),
      payment: randomInt(min, max),
      profitability: randomInt(min, max),
      protection: randomInt(min, max),
    },
  };
}
