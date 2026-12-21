/**
 * Lazy entry point for the 3D avatar: three.js (+ expo-gl on native) is only loaded when a 3D view is shown,
 * so chat startup stays fast. Use this component, never import Avatar3DCanvas directly.
 */
import { lazy, Suspense } from 'react';
import { View } from 'react-native';

import { PandiLoader } from '@/components/ui';

import type { Avatar3DProps } from './types';

const Canvas = lazy(() => import('./Avatar3DCanvas'));

export function Avatar3D(props: Avatar3DProps) {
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

export type { Avatar3DHandle, Avatar3DProps, Emote } from './types';
