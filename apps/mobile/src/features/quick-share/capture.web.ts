/**
 * Web capture helpers for "compartir rápido".
 * - captureScreen: the browser asks the user which screen/window/tab to share (explicit consent
 *   every time), we grab ONE frame and stop the stream immediately.
 * - pasteImage: reads an image from the clipboard (e.g. after Win+Shift+S / Cmd+Ctrl+Shift+4).
 */
export const canCaptureScreen = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
export const canPasteImage = typeof navigator !== 'undefined' && !!(navigator.clipboard as any)?.read;

export async function captureScreen(): Promise<string | null> {
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
    const track = stream.getVideoTracks()[0];
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    // give the compositor a moment so the first frame isn't black
    await new Promise((r) => setTimeout(r, 250));
    const w = video.videoWidth || track.getSettings().width || 1280;
    const h = video.videoHeight || track.getSettings().height || 720;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  } catch {
    return null; // user cancelled or not allowed
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

export async function pasteImage(): Promise<string | null> {
  try {
    const items = await (navigator.clipboard as any).read();
    for (const item of items) {
      const type = item.types.find((t: string) => t.startsWith('image/'));
      if (type) {
        const blob: Blob = await item.getType(type);
        return await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
      }
    }
    return null;
  } catch {
    return null;
  }
}
