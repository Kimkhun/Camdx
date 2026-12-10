import jsQR from 'jsqr';

/** Multi-scale QR decoder: large photos are scaled down, tight screenshots are scaled up with a white margin. */
export function readQrFromSource(source: CanvasImageSource, width: number, height: number): string | undefined {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  const fit = 1200 / Math.max(width, height);
  for (const scale of [Math.min(1, fit), Math.min(3, fit), Math.min(2, fit)]) {
    const margin = 24;
    canvas.width = Math.round(width * scale) + margin * 2;
    canvas.height = Math.round(height * scale) + margin * 2;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    context.drawImage(source, margin, margin, canvas.width - margin * 2, canvas.height - margin * 2);
    const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
    if (found) return found;
  }
  return undefined;
}
