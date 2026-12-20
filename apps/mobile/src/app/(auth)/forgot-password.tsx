import { Link, router } from 'expo-router';
import { KeyRound, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthLayout } from '@/components/layout/AuthLayout';
import { CodeStep } from '@/components/layout/CodeStep';
import { Button, Text, TextField } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useAuthApi } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function ForgotPassword() {
  const auth = useAuthApi();
  const { theme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = async () => {
    if (!email.includes('@')) return setError('Escribe el correo de tu cuenta.');
    setLoading(true);
    setError(null);
    try {
      await auth.requestPasswordReset(email);
      setStep('code');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  if (step === 'code') {
    return (
      <AuthLayout title="Nueva contraseña" subtitle="Escribe el código y tu nueva contraseña.">
        <CodeStep
          destination={email}
          devCode={auth.devCode}
          onSubmit={async (code) => {
            if (password.length < 8) throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
            await auth.confirmPasswordReset(code, password);
            router.replace('/app');
          }}
          onResend={() => auth.resendCode('reset')}
          onBack={() => setStep('email')}
          submitLabel="Cambiar contraseña"
        >
          <TextField label="Nueva contraseña" type="new-password" icon={KeyRound} value={password} onChangeText={setPassword} placeholder="Mínimo 8 caracteres" />
        </CodeStep>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="¿Olvidaste tu contraseña?"
      subtitle="Te enviaremos un código para crear una nueva. Si eres peque, pídele a tu mamá o papá que la cambie desde su panel."
      footer={
        <Link href="/sign-in" style={{ color: theme.colors.primary, fontFamily: 'Nunito_800ExtraBold', textAlign: 'center' }}>
          Volver a iniciar sesión
        </Link>
      }
    >
      <View style={{ gap: 14 }}>
        <TextField label="Correo" type="email" icon={Mail} placeholder="tu@correo.cl" value={email} onChangeText={setEmail} error={error} onSubmitEditing={request} returnKeyType="send" />
        <Button label="Enviar código" size="lg" full loading={loading} onPress={request} />
        <Text variant="small" muted center>
          El código vence en 10 minutos.
        </Text>
      </View>
    </AuthLayout>
  );
}
