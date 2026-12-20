import type { ReactNode } from 'react';

import { AUTH_MODE } from '../env';
import { ClerkAuthProvider } from './ClerkAuthProvider';
import { MockAuthProvider } from './MockAuthProvider';

export { useAuthApi } from './context';
export type { AuthApi } from './types';

export function AuthProvider({ children }: { children: ReactNode }) {
  return AUTH_MODE === 'clerk' ? <ClerkAuthProvider>{children}</ClerkAuthProvider> : <MockAuthProvider>{children}</MockAuthProvider>;
}
