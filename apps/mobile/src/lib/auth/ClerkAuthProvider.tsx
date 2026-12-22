import { ClerkProvider, useAuth, useUser } from '@clerk/expo';
import { useSignIn, useSignUp } from '@clerk/expo/legacy';
import { tokenCache } from '@clerk/expo/token-cache';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api, configureApi } from '../api';
import { env } from '../env';
import { AuthContext } from './context';
import type { AuthApi, ProfileUpdate } from './types';
import { prefs } from '../storage';

type SecondFactor = 'email_code' | 'phone_code' | 'totp';

function Bridge({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const { user } = useUser();
  const signInHook = useSignIn();
  const signUpHook = useSignUp();
  const secondFactor = useRef<SecondFactor>('email_code');
  const [, force] = useState(0);
  const getTokenRef = useRef(getToken);
  // latest getToken for the api client (written in an effect: refs can't be written while rendering)
  useLayoutEffect(() => {
    getTokenRef.current = getToken;
  });

  useEffect(() => {
    configureApi({
      getToken: () => getTokenRef.current(),
      onUnauthorized: () => {
        /* Clerk refreshes sessions itself; a 401 here means the user was suspended or removed. */
      },
    });
  }, []);

  const value = useMemo<AuthApi>(() => {
    const requireSignIn = () => {
      if (!signInHook.isLoaded) throw new Error('Cargando… intenta de nuevo en un segundo.');
      return signInHook;
    };
    const requireSignUp = () => {
      if (!signUpHook.isLoaded) throw new Error('Cargando… intenta de nuevo en un segundo.');
      return signUpHook;
    };

    const prepareSecond = async () => {
      const { signIn } = requireSignIn();
      const factors = signIn.supportedSecondFactors ?? [];
      const email = factors.find((f) => f.strategy === 'email_code');
      const phone = factors.find((f) => f.strategy === 'phone_code');
      if (email) {
        secondFactor.current = 'email_code';
        await signIn.prepareSecondFactor({ strategy: 'email_code', emailAddressId: (email as any).emailAddressId });
      } else if (phone) {
        secondFactor.current = 'phone_code';
        await signIn.prepareSecondFactor({ strategy: 'phone_code', phoneNumberId: (phone as any).phoneNumberId });
      } else {
        secondFactor.current = 'totp';
      }
    };

    return {
      mode: 'clerk',
      isLoaded,
      isSignedIn: !!isSignedIn,
      devCode: null,
      getToken: () => getToken(),
      async signIn(identifier, password) {
        const { signIn, setActive } = requireSignIn();
        const res = await signIn.create({ identifier: identifier.trim(), password });
        if (res.status === 'complete') {
          await setActive({ session: res.createdSessionId });
          return 'done';
        }
        if (res.status === 'needs_second_factor' || (res.status as string) === 'needs_client_trust') {
          await prepareSecond();
          return 'code';
        }
        throw new Error('No pudimos iniciar sesión con esos datos.');
      },
      async verifySignIn(code) {
        const { signIn, setActive } = requireSignIn();
        const res = await signIn.attemptSecondFactor({ strategy: secondFactor.current, code } as any);
        if (res.status !== 'complete') throw new Error('Código incorrecto.');
        await setActive({ session: res.createdSessionId });
      },
      async signUp({ email, password, displayName }) {
        const { signUp } = requireSignUp();
        const [firstName, ...rest] = displayName.trim().split(/\s+/);
        await signUp.create({
          emailAddress: email.trim(),
          password,
          firstName,
          lastName: rest.join(' ') || undefined,
          unsafeMetadata: { displayName: displayName.trim() },
        });
        await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      },
      async verifySignUp(code) {
        const { signUp, setActive } = requireSignUp();
        const res = await signUp.attemptEmailAddressVerification({ code });
        if (res.status !== 'complete') throw new Error('Falta completar algunos datos del registro.');
        await setActive({ session: res.createdSessionId });
      },
      async requestPasswordReset(email) {
        const { signIn } = requireSignIn();
        await signIn.create({ strategy: 'reset_password_email_code', identifier: email.trim() });
      },
      async confirmPasswordReset(code, password) {
        const { signIn, setActive } = requireSignIn();
        const res = await signIn.attemptFirstFactor({ strategy: 'reset_password_email_code', code, password });
        if (res.status === 'needs_second_factor') {
          await prepareSecond();
          force((n) => n + 1);
          throw new Error('Te enviamos otro código para confirmar el inicio de sesión.');
        }
        if (res.status !== 'complete') throw new Error('No pudimos cambiar la contraseña.');
        await setActive({ session: res.createdSessionId });
      },
      async resendCode(flow) {
        if (flow === 'signUp') await requireSignUp().signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
        else if (flow === 'signIn') await prepareSecond();
        else {
          const { signIn } = requireSignIn();
          const email = signIn.identifier;
          if (email) await signIn.create({ strategy: 'reset_password_email_code', identifier: email });
        }
      },
      async signOut() {
        await signOut();
        await prefs.del('me-cache').catch(() => {});
        queryClient.clear();
      },
      async updateProfile(input: ProfileUpdate) {
        if (user && input.displayName) {
          const [firstName, ...rest] = input.displayName.trim().split(/\s+/);
          await user.update({ firstName, lastName: rest.join(' ') || undefined, unsafeMetadata: { ...user.unsafeMetadata, displayName: input.displayName } });
        }
        let avatarUrl = input.avatarUrl;
        if (user && input.imageDataUrl) {
          const image = await user.setProfileImage({ file: input.imageDataUrl });
          avatarUrl = image.publicUrl ?? user.imageUrl;
        } else if (user && input.avatarUrl) {
          // Preset avatar: mirror it into Clerk so other Clerk surfaces show it too (best effort).
          try {
            const blob = await (await fetch(input.avatarUrl)).blob();
            await user.setProfileImage({ file: blob });
          } catch {
            /* the API copy is the source of truth for the app */
          }
        }
        await api('/v1/me', { method: 'PATCH', body: { displayName: input.displayName, avatarUrl, birthday: input.birthday } });
        await queryClient.invalidateQueries({ queryKey: ['me'] });
      },
    };
  }, [isLoaded, isSignedIn, getToken, signOut, signInHook, signUpHook, user, queryClient, force]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function ClerkAuthProvider({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider publishableKey={env.clerkPublishableKey} tokenCache={tokenCache}>
      <Bridge>{children}</Bridge>
    </ClerkProvider>
  );
}
