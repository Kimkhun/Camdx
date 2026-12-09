import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { api, date } from '../lib/api.ts';
import { Alert, Button, Card, Icon, PublicPage, useAction } from '../lib/ui.tsx';

type Result = { valid: boolean; baby_name?: string; date_of_birth?: string; issuing_commune?: string };

/** Tries a few sizes: large photos are shrunk, small screenshots of a dense code are enlarged. */
function readQr(source: CanvasImageSource, width: number, height: number): string | undefined {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const fit = 1200 / Math.max(width, height);
  for (const scale of [Math.min(1, fit), Math.min(3, fit), Math.min(2, fit)]) {
    const margin = 24; // a screenshot cropped tight to the code still needs a white border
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

export default function Verify() {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<Result>();
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const { busy, error, run, setError } = useAction();

  const check = (qr: string) => {
    setResult(undefined);
    return run('check', async () => setResult(await api('/api/registry/public/verify', { body: { qr: qr.trim() } })));
  };

  const found = (qr: string) => {
    setCode(qr);
    void check(qr);
  };

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) found(text);
      else setError('The clipboard is empty. Use "Copy code" on a certificate first.');
    } catch {
      setError('This browser blocked reading the clipboard. Paste into the box with Ctrl+V instead.');
    }
  };

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval>;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        timer = setInterval(() => {
          const v = video.current;
          if (!v?.videoWidth) return;
          const qr = readQr(v, v.videoWidth, v.videoHeight);
          if (qr) {
            setScanning(false);
            found(qr);
          }
        }, 300);
      } catch {
        setScanning(false);
        setError('Camera not available (it needs localhost or HTTPS). Paste the code or upload a picture instead.');
      }
    })();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scanning]);

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const image = await createImageBitmap(file);
    const qr = readQr(image, image.width, image.height);
    if (qr) found(qr);
    else setError('No QR code found in that picture');
  };

  return (
    <PublicPage icon="qr" width="max-w-3xl" title="Verify a birth certificate" description="No sign-in needed. You learn only whether the certificate is genuine, the child's name, date of birth and the issuing commune.">
      <div className="grid items-start gap-5 md:grid-cols-[3fr_2fr]">
        <Card title="Certificate code" icon="qr">
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => setScanning(!scanning)} className="flex flex-col items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-3 text-xs font-semibold text-slate-700 transition hover:border-accent hover:text-accent">
              <Icon name="camera" />
              {scanning ? 'Stop camera' : 'Scan'}
            </button>
            <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-3 text-xs font-semibold text-slate-700 transition hover:border-accent hover:text-accent">
              <Icon name="upload" />
              Upload picture
              <input type="file" accept="image/*" className="sr-only" onChange={upload} />
            </label>
            <button type="button" onClick={() => void paste()} className="flex flex-col items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-3 text-xs font-semibold text-slate-700 transition hover:border-accent hover:text-accent">
              <Icon name="paste" />
              Paste code
            </button>
          </div>
          {scanning && <video ref={video} muted playsInline className="mt-3 w-full rounded-md bg-black" />}
          <label className="label mt-4">
            Or type / paste the code
            <textarea className="field h-24 font-mono text-xs break-all" value={code} maxLength={1000} placeholder="BR1.…" onChange={(e) => setCode(e.target.value)} />
          </label>
          <Button className="mt-3 w-full py-2.5" icon="shield" busy={busy === 'check'} disabled={!code.trim()} onClick={() => void check(code)}>
            Check certificate
          </Button>
          {error && <div className="mt-3"><Alert tone="red">{error}</Alert></div>}
        </Card>

        <div aria-live="polite">
          {!result ? (
            <div className="rounded-lg border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Icon name="shield" className="h-6 w-6" />
              </span>
              The result appears here. The check uses the commune's digital signature, so a changed or invented certificate fails.
            </div>
          ) : result.valid ? (
            <div className="rise overflow-hidden rounded-lg border border-emerald-300 bg-white shadow-sm">
              <div className="flex items-center gap-3 bg-emerald-700 px-5 py-4 text-white">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
                  <Icon name="check" className="h-6 w-6" strokeWidth={2.8} />
                </span>
                <div>
                  <p className="text-lg font-bold">Genuine certificate</p>
                  <p className="text-xs text-emerald-100">Signature valid · not revoked</p>
                </div>
              </div>
              <dl className="divide-y divide-slate-100 px-5 py-2 text-sm">
                {[['Child', result.baby_name], ['Date of birth', date(result.date_of_birth!)], ['Issued by', result.issuing_commune]].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 py-2.5">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="text-right font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <div className="rise overflow-hidden rounded-lg border border-red-300 bg-white shadow-sm">
              <div className="flex items-center gap-3 bg-red-700 px-5 py-4 text-white">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
                  <Icon name="x" className="h-6 w-6" strokeWidth={2.8} />
                </span>
                <p className="text-lg font-bold">Not valid</p>
              </div>
              <p className="px-5 py-4 text-sm text-slate-600">The signature does not match, or the commune has revoked this certificate. Do not accept it.</p>
            </div>
          )}
        </div>
      </div>
    </PublicPage>
  );
}
