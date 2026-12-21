/** Lazy entry point: three.js (+ expo-gl on native) is only loaded when a world is opened. */
import { lazy, Suspense } from 'react';
import { View } from 'react-native';

import { PandiLoader } from '@/components/ui';

import type { MundoCanvasProps } from './types';

const Canvas = lazy(() => import('./MundoCanvas'));

export function MundoView(props: MundoCanvasProps) {
  return (
    <Suspense
      fallback={
        <View style={[{ alignItems: 'center', justifyContent: 'center' }, props.style]}>
          <PandiLoader />
        </View>
      }
    >
      <Canvas {...props} />
    </Suspense>
  );
}
