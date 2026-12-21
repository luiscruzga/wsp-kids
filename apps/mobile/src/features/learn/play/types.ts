import type { StudyPack } from '@/lib/api-types';
import type { GameOutcome } from '../logic/pool';
import type { Pace } from '../pace';

export interface GameProps {
  pack: StudyPack;
  seed: number;
  paused: boolean;
  /** question ids answered wrong before (they come back more) */
  missed: string[];
  /** fixed question ids (friend challenge) */
  ids?: string[];
  /** async challenge: everyone plays every question (no lives) */
  challenge?: boolean;
  onFinish: (o: GameOutcome) => void;
  /** kid's avatar for Aventura */
  me?: { avatarUrl: string | null; displayName: string } | null;
  /** kid's "Velocidad": timers, preview times, motion speed */
  pace: Pace;
}
