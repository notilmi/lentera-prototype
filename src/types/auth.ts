import type { SavingsVariant } from './account.ts';

export type PublicRoute =
  | 'landing'
  | 'login'
  | 'register'
  | 'analis-kredit'
  | 'teller'
  | 'tarik-tunai';

export interface UserProfile {
  fullName: string;
  cif: string;
  nik: string;
  phone: string;
  email: string;
  tier: string;
  isDemo: boolean;
  savingsVariant?: SavingsVariant;
  birthPlace?: string;
  birthDate?: string;
  gender?: string;
  maritalStatus?: string;
  address?: string;
  city?: string;
  occupation?: string;
  companyName?: string;
  fundSource?: string;
  incomeRange?: string;
  accountPurpose?: string;
  ekycVerified?: boolean;
  ekycScore?: number;
}

export interface RegisteredCredentials {
  profile: UserProfile;
  pin: string;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: UserProfile | null;
  publicRoute: PublicRoute;
}
