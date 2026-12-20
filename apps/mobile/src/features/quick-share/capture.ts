/** Native: no in-app screen capture (system screenshot + "Compartir → Pandi" covers it). */
export const canCaptureScreen = false;
export const canPasteImage = false;

export async function captureScreen(): Promise<string | null> {
  return null;
}

export async function pasteImage(): Promise<string | null> {
  return null;
}
