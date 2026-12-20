import type { User } from '../api-types';

export type SignInResult = 'done' | 'code';

export interface ProfileUpdate {
  displayName?: string;
  avatarUrl?: string | null;
  /** base64 data URL of an uploaded photo (already resized). */
  imageDataUrl?: string;
  birthday?: string | null;
}

/** Common surface for Clerk and mock auth. Screens only talk to this. */
export interface AuthApi {
  mode: 'clerk' | 'mock';
  isLoaded: boolean;
  isSignedIn: boolean;
  getToken: () => Promise<string | null>;
  signIn: (identifier: string, password: string) => Promise<SignInResult>;
  verifySignIn: (code: string) => Promise<void>;
  signUp: (input: { email: string; password: string; displayName: string }) => Promise<void>;
  verifySignUp: (code: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordReset: (code: string, password: string) => Promise<void>;
  resendCode: (flow: 'signIn' | 'signUp' | 'reset') => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (input: ProfileUpdate) => Promise<void>;
  /** Mock only: last verification code issued by the dev API, shown as a hint. */
  devCode: string | null;
  /** Mock only: demo accounts for one-tap login. */
  demoUsers?: () => Promise<User[]>;
  quickSignIn?: (identifier: string) => Promise<void>;
}
