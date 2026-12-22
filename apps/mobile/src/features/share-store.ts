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

let pendingLink: string | null = null;

/** Hand-off of a link shared into Pandi (TikTok, Instagram, YouTube… → Compartir → Pandi). */
export function setPendingLink(url: string) {
  pendingLink = url;
}

export function takePendingLink(): string | null {
  const v = pendingLink;
  pendingLink = null;
  return v;
}

export function peekPendingShare(): string | null {
  return pending;
}
