import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import { readQrFromSource } from '../lib/qr-decoder.ts';
import { Alert, Button, FeatureGlyph, Icon, PublicPage, cx, useAction } from '../lib/ui.tsx';
import { normalizeQrPayload, validateQrImageFile } from '../lib/verify-qr.ts';

type Result = {
  valid: boolean;
  baby_name?: string;
  baby_name_kh?: string | null;
  date_of_birth?: string;
  issuing_commune?: string;
  issuing_commune_km?: string;
};

export default function Verify() {
  const { t, label, formatDate } = useI18n();
  const [params] = useSearchParams();
  const initialQr = normalizeQrPayload(params.get('qr') ?? '');
  const [code, setCode] = useState(initialQr);
  const [result, setResult] = useState<Result>();
  const [scanning, setScanning] = useState(false);
  const [manualOpen, setManualOpen] = useState(Boolean(initialQr));
  const [dragging, setDragging] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const checkedParam = useRef('');
  const { busy, error, run, setError } = useAction();

  const check = (qr: string) => {
    const cleaned = normalizeQrPayload(qr);
    if (!cleaned) return Promise.resolve(false);
    setResult(undefined);
    return run('check', async () => setResult(await api('/api/registry/public/verify?localized=1', { body: { qr: cleaned } })));
  };

  useEffect(() => {
    if (initialQr && checkedParam.current !== initialQr) {
      checkedParam.current = initialQr;
      setCode(initialQr);
      setManualOpen(true);
      void run('check', async () => setResult(await api('/api/registry/public/verify?localized=1', { body: { qr: initialQr } })));
    }
  }, [initialQr, run]);

  const found = (qr: string) => {
    const cleaned = normalizeQrPayload(qr);
    setCode(cleaned);
    void check(cleaned);
  };

  const paste = async () => {
    try {
      const text = normalizeQrPayload(await navigator.clipboard.readText());
      if (text) found(text);
      else setError(t('verify.errEmptyClipboard'));
    } catch {
      setManualOpen(true);
      setError(t('verify.errClipboardBlocked'));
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
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        timer = setInterval(() => {
          const v = video.current;
          if (!v?.videoWidth) return;
          const qr = readQrFromSource(v, v.videoWidth, v.videoHeight);
          if (qr) {
            setScanning(false);
            found(qr);
          }
        }, 300);
      } catch {
        setScanning(false);
        setError(t('verify.errCamera'));
      }
    })();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [scanning, setError, t]);

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    const valid = validateQrImageFile({ type: file.type, size: file.size });
    if (!valid.ok) {
      setError(valid.reason === 'file_too_large' ? t('verify.errTooLarge') : t('verify.errUnsupported'));
      return;
    }
    const image = await createImageBitmap(file);
    const qr = readQrFromSource(image, image.width, image.height);
    if (qr) found(qr);
    else setError(t('verify.errNoQr'));
  };

  const onUploadChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void processFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    void processFile(file);
  };

  return (
    <PublicPage title={t('verify.title')} pageTitle={t('verify.pageTitle')} hideHeader>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx(
          'mx-auto flex min-h-[430px] max-w-3xl flex-col items-center justify-center rounded-2xl px-4 py-10 text-center transition',
          dragging && 'bg-primary-50 ring-2 ring-primary-500 ring-dashed',
        )}
      >
        <FeatureGlyph kind="shieldCheck" className="h-[72px] w-[72px] text-primary-500" />
        <h1 className="mt-4 text-[28px] font-bold text-[#1D1D1F] md:text-[32px]">{t('verify.title')}</h1>
        <p className="mt-2 max-w-md text-base text-[#4A5568]">
          {dragging ? t('verify.dropActive') : t('verify.subtitle')}
        </p>

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={t('verify.uploadButton')}
          onChange={onUploadChange}
        />

        <div className="mt-6 flex flex-col items-center gap-3">
          <Button
            icon="upload"
            busy={busy === 'check'}
            className="px-6"
            onClick={() => fileInput.current?.click()}
          >
            {t('verify.uploadButton')}
          </Button>
          <p className="text-sm font-medium text-[#596579]">{t('verify.dropHint')}</p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            variant="secondary"
            icon="camera"
            className="text-sm"
            onClick={() => setScanning((s) => !s)}
          >
            {scanning ? t('verify.stopCamera') : t('verify.scanCamera')}
          </Button>
          <Button variant="secondary" icon="paste" className="text-sm" onClick={() => void paste()}>
            {t('verify.pasteCode')}
          </Button>
          <Button
            variant="ghost"
            icon="file"
            className="text-sm"
            onClick={() => setManualOpen((m) => !m)}
          >
            {manualOpen ? t('verify.hideManual') : t('verify.enterManually')}
          </Button>
        </div>

        {scanning && (
          <div className="mt-5 w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-black p-1 shadow-xs">
            <video ref={video} muted playsInline className="w-full rounded-xl" />
          </div>
        )}

        {manualOpen && (
          <div className="rise mt-5 w-full max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-5 text-left shadow-xs">
            <label className="label">
              {t('verify.manualLabel')}
              <textarea
                className="field h-24 font-mono text-xs break-all"
                value={code}
                maxLength={1000}
                placeholder="BR1.…"
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <Button
              className="mt-3 w-full"
              icon="shield"
              busy={busy === 'check'}
              disabled={!normalizeQrPayload(code)}
              onClick={() => void check(code)}
            >
              {t('verify.checkButton')}
            </Button>
          </div>
        )}

        {error && (
          <div className="mt-5 w-full max-w-lg text-left">
            <Alert tone="red">{error}</Alert>
          </div>
        )}

        <div aria-live="polite" className="mt-6 w-full max-w-lg text-left">
          {result && (
            result.valid ? (
              <div className="rise overflow-hidden rounded-2xl border border-emerald-300 bg-white shadow-sm">
                <div className="flex items-center gap-3 bg-emerald-700 px-5 py-4 text-white">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20">
                    <Icon name="check" className="h-6 w-6" strokeWidth={2.8} />
                  </span>
                  <div>
                    <p className="text-lg font-bold">{t('verify.validTitle')}</p>
                    <p className="text-xs text-emerald-100">{t('verify.validSub')}</p>
                  </div>
                </div>
                <dl className="divide-y divide-[#E2E8F0] px-5 py-2 text-sm">
                  {[
                    [t('verify.fieldChild'), result.baby_name_kh ? `${result.baby_name_kh} · ${result.baby_name}` : result.baby_name],
                    [t('verify.fieldDob'), formatDate(result.date_of_birth!)],
                    [t('verify.fieldIssuedBy'), result.issuing_commune && label(result.issuing_commune, result.issuing_commune_km)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
                      <dt className="font-medium text-[#596579]">{k}</dt>
                      <dd className="min-w-0 break-words text-right font-bold text-[#1D1D1F]">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="border-t border-[#E2E8F0] bg-[#FAFBFD] px-5 py-3">
                  <Button
                    variant="secondary"
                    className="w-full text-sm"
                    onClick={() => {
                      setResult(undefined);
                      setCode('');
                    }}
                  >
                    {t('verify.verifyAnother')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rise overflow-hidden rounded-2xl border border-red-300 bg-white shadow-sm">
                <div className="flex items-center gap-3 bg-red-700 px-5 py-4 text-white">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20">
                    <Icon name="x" className="h-6 w-6" strokeWidth={2.8} />
                  </span>
                  <p className="text-lg font-bold">{t('verify.invalidTitle')}</p>
                </div>
                <p className="px-5 py-4 text-sm text-[#4A5568]">{t('verify.invalidBody')}</p>
                <div className="border-t border-[#E2E8F0] bg-[#FAFBFD] px-5 py-3">
                  <Button
                    variant="secondary"
                    className="w-full text-sm"
                    onClick={() => {
                      setResult(undefined);
                      setCode('');
                    }}
                  >
                    {t('verify.verifyAnother')}
                  </Button>
                </div>
              </div>
            )
          )}
        </div>

        <p className="mt-8 max-w-md text-xs text-[#596579]">{t('verify.privacyNote')}</p>
      </div>
    </PublicPage>
  );
}
