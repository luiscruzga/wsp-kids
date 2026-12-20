import { useEffect, useRef } from 'react';

import type { GameOutcome } from '../logic/pool';

/** Calls `onFinish(make())` exactly once, the first render where `done` is true. */
export function useFinishWhen(done: boolean, make: () => GameOutcome, onFinish: (o: GameOutcome) => void) {
  const fired = useRef(false);
  useEffect(() => {
    if (done && !fired.current) {
      fired.current = true;
      onFinish(make());
    }
  });
}
