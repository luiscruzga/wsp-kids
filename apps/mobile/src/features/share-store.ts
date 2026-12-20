/** Hand-off of an image shared into Pandi (Android share sheet) to the quick-share screen. */
let pending: string | null = null;

export function setPendingShare(uri: string) {
  pending = uri;
}

export function takePendingShare(): string | null {
  const v = pending;
  pending = null;
  return v;
}

export function peekPendingShare(): string | null {
  return pending;
}
