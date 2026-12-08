import type { ProductKind, SavingsVariant } from './account.ts';
import type { LoanKind } from './loan.ts';

export type MainTabRoute =
  | 'home'
  | 'simpanan'
  | 'transaksi'
  | 'kredit'
  | 'riwayat'
  | 'profil';

export type SubScreenRoute = 'account-detail' | 'apply' | 'credit-apply' | 'ebilyet-giro';

export type ScreenRoute = MainTabRoute | SubScreenRoute;

export type SimpananSubTab = 'accounts' | 'catalog' | 'calculator';

export type TransaksiMode = 'transfer' | 'qris' | 'tagihan' | 'ewallet' | 'bilyet';

export interface RouteParams {
  simpananTab?: SimpananSubTab;
  txMode?: TransaksiMode;
  accountId?: string;
  product?: ProductKind;
  savingsVariant?: SavingsVariant;
  creditKind?: LoanKind;
  prefillAmount?: number;
  prefillTenor?: number;
}

export interface NavigationEntry {
  route: ScreenRoute;
  params?: RouteParams;
}
