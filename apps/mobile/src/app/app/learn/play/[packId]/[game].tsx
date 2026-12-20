import { useLocalSearchParams } from 'expo-router';

import { Player, type PlayerParams } from '@/features/learn/play/Player';

export default function PlayScreen() {
  const p = useLocalSearchParams<{ packId: string; game: string; challengeTo?: string; challengeToName?: string; challengeId?: string; ids?: string; fromScore?: string; fromName?: string }>();
  const params: PlayerParams = { ...p, packId: String(p.packId ?? ''), game: String(p.game ?? '') };
  return <Player key={`${params.packId}-${params.game}-${params.challengeId ?? ''}-${params.challengeTo ?? ''}`} {...params} />;
}
