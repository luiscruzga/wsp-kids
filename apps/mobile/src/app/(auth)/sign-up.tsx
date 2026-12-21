import { Link, router } from 'expo-router';
import { KeyRound, Mail, Smile } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthLayout } from '@/components/layout/AuthLayout';
import { CodeStep } from '@/components/layout/CodeStep';
import { Button, Text, TextField } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useAuthApi } from '@/lib/auth';
import { openPrivacyPolicy } from '@/lib/distribution';
import { useTheme } from '@/theme/ThemeProvider';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function SignUp() {
  const auth = useAuthApi();
  const { theme } = useTheme();
  const [form, setForm] = useState({ displayName: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form | 'general', string>>>({});
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'form' | 'code'>('form');

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    const e: typeof errors = {};
    if (form.displayName.trim().length < 2) e.displayName = 'Cuéntanos tu nombre.';
    if (!EMAIL.test(form.email.trim())) e.email = 'Revisa el correo.';
    if (form.password.length < 8) e.password = 'Mínimo 8 caracteres.';
    if (form.password !== form.confirm) e.confirm = 'Las contraseñas no coinciden.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      await auth.signUp({ email: form.email, password: form.password, displayName: form.displayName });
      setStep('code');
    } catch (err) {
      setErrors({ general: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  if (step === 'code') {
    return (
      <AuthLayout title="Verifica tu correo" subtitle="Así sabemos que eres una persona adulta real.">
        <CodeStep
          destination={form.email}
          devCode={auth.devCode}
          onSubmit={async (code) => {
            await auth.verifySignUp(code);
            router.replace('/app');
          }}
          onResend={() => auth.resendCode('signUp')}
          onBack={() => setStep('form')}
          submitLabel="Crear mi cuenta"
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Crea tu cuenta familiar"
      subtitle="Las cuentas las crean mamá o papá. Luego agregas a tus peques desde el panel."
      footer={
        <Text center muted>
          ¿Ya tienes cuenta?{' '}
          <Link href="/sign-in" style={{ color: theme.colors.primary, fontFamily: 'Nunito_800ExtraBold' }}>
            Inicia sesión
          </Link>
        </Text>
      }
    >
      <View style={{ gap: 14 }}>
        <TextField label="Tu nombre" type="name" icon={Smile} placeholder="Ej: Carla Muñoz" value={form.displayName} onChangeText={set('displayName')} error={errors.displayName} />
        <TextField label="Correo" type="email" icon={Mail} placeholder="tu@correo.cl" value={form.email} onChangeText={set('email')} error={errors.email} />
        <TextField label="Contraseña" type="new-password" icon={KeyRound} placeholder="Mínimo 8 caracteres" value={form.password} onChangeText={set('password')} error={errors.password} />
        <TextField label="Repite la contraseña" type="new-password" icon={KeyRound} value={form.confirm} onChangeText={set('confirm')} error={errors.confirm} onSubmitEditing={submit} returnKeyType="go" />
        {errors.general && (
          <Text variant="small" color={theme.colors.danger}>
            {errors.general}
          </Text>
        )}
        <Button label="Continuar" size="lg" full loading={loading} onPress={submit} />
        <Text variant="small" muted center>
          Al continuar aceptas la{' '}
          <Text variant="small" color={theme.colors.primary} onPress={openPrivacyPolicy} accessibilityRole="link">
            política de privacidad
          </Text>{' '}
          y das tu consentimiento para crear las cuentas de tus peques.
        </Text>
      </View>
    </AuthLayout>
  );
}
