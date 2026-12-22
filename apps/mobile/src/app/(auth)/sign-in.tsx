import { Link, router } from 'expo-router';
import { KeyRound, UserRound } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AuthLayout } from '@/components/layout/AuthLayout';
import { CodeStep } from '@/components/layout/CodeStep';
import { Avatar, Button, Text, TextField, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { User } from '@/lib/api-types';
import { type AuthApi, useAuthApi } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

/** Fuera del componente para que el React Compiler no se salte la pantalla (`?.` dentro de un try). */
async function quickSignIn(auth: AuthApi, identifier: string): Promise<{ ok: true } | { ok: false; error: unknown }> {
  try {
    await auth.quickSignIn?.(identifier);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}

export default function SignIn() {
  const auth = useAuthApi();
  const toast = useToast();
  const { theme } = useTheme();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState<User[]>([]);
  const passRef = useRef<any>(null);

  useEffect(() => {
    auth.demoUsers?.().then(setDemo).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (!identifier.trim() || !password) return setError('Escribe tu correo o usuario y tu contraseña.');
    setLoading(true);
    setError(null);
    try {
      const next = await auth.signIn(identifier, password);
      if (next === 'code') setStep('code');
      else router.replace('/app');
    } catch (e) {
      setError(errorMessage(e));
    }
    setLoading(false);
  };

  if (step === 'code') {
    return (
      <AuthLayout title="Confirma que eres tú" subtitle="Por seguridad pedimos un código cada vez que inicias sesión.">
        <CodeStep
          destination={identifier.includes('@') ? identifier : undefined}
          devCode={auth.devCode}
          onSubmit={async (code) => {
            await auth.verifySignIn(code);
            router.replace('/app');
          }}
          onResend={() => auth.resendCode('signIn')}
          onBack={() => setStep('form')}
          submitLabel="Entrar"
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="¡Hola de nuevo!"
      subtitle="Entra con tu correo (papás) o con tu usuario (peques)."
      footer={
        <Text center muted>
          ¿Eres mamá o papá y no tienes cuenta?{' '}
          <Link href="/sign-up" style={{ color: theme.colors.primary, fontFamily: 'Nunito_800ExtraBold' }}>
            Crear cuenta
          </Link>
        </Text>
      }
    >
      <View style={{ gap: 14 }}>
        <TextField
          label="Correo o usuario"
          type="username"
          icon={UserRound}
          placeholder="tu@correo.cl o sofi_123"
          value={identifier}
          onChangeText={setIdentifier}
          returnKeyType="next"
          onSubmitEditing={() => passRef.current?.focus()}
          autoComplete="username"
        />
        <TextField
          ref={passRef}
          label="Contraseña"
          type="password"
          icon={KeyRound}
          placeholder="••••••••"
          value={password}
          onChangeText={setPassword}
          returnKeyType="go"
          onSubmitEditing={submit}
          error={error}
        />
        <Link href="/forgot-password" style={{ alignSelf: 'flex-end', color: theme.colors.primary, fontFamily: 'Nunito_700Bold' }}>
          ¿Olvidaste tu contraseña?
        </Link>
        <Button label="Entrar" size="lg" full loading={loading} onPress={submit} />
      </View>

      {demo.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text variant="small" muted>
            Entrar rápido con una cuenta demo
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 6, paddingRight: 6 }}>
            {demo.map((u) => (
              <Pressable
                key={u.id}
                onPress={async () => {
                  const r = await quickSignIn(auth, u.email ?? u.username ?? '');
                  if (r.ok) router.replace('/app');
                  else toast.error('No se pudo entrar', errorMessage(r.error));
                }}
                style={({ pressed }) => ({
                  alignItems: 'center',
                  gap: 6,
                  width: 92,
                  padding: 10,
                  borderRadius: radius.md,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  transform: [{ translateY: pressed ? 2 : 0 }],
                  boxShadow: pressed ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
                })}
                accessibilityLabel={`Entrar como ${u.displayName}`}
              >
                <Avatar uri={u.avatarUrl} name={u.displayName} size={44} />
                <Text variant="small" numberOfLines={1}>
                  {u.displayName.split(' ')[0]}
                </Text>
                <Text variant="tiny" muted>
                  {u.role === 'child' ? 'PEQUE' : u.role === 'admin' ? 'ADMIN' : 'PAPÁS'}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </AuthLayout>
  );
}
