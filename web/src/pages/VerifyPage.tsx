import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QrCode, Upload, CheckCircle2, XCircle, Search, Hash, Clock } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';

export function VerifyPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCert = searchParams.get('c') || '';

  const [certNo, setCertNo] = useState(initialCert);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  const lookupByNumber = async (num: string) => {
    if (!num.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await apiFetch<any>(`/api/verify?c=${encodeURIComponent(num.trim())}`);
      setResult(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setResult({ matched: false, message: 'Mos ruxsatnoma topilmadi ✖' });
      } else {
        setError(err instanceof ApiError ? err.message : 'Verification failed');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCert) {
      lookupByNumber(initialCert);
    }
  }, [initialCert]);

  const handleNumberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchParams(certNo.trim() ? { c: certNo.trim() } : {});
    lookupByNumber(certNo);
  };

  const handleFileVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (certNo.trim()) fd.append('certificateNo', certNo.trim());
      const data = await apiFetch<any>('/api/verify/file', { method: 'POST', body: fd });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'File verification failed');
    } finally {
      setLoading(false);
    }
  };

  const cert = result?.certificate;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="text-center space-y-1">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0F2B5B] text-white mb-2">
          <QrCode className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-[#0F2B5B]">
          Reklamani tekshirish
        </h1>
        <p className="text-sm text-slate-600">
          Ruxsatnoma raqamini kiriting yoki reklama faylini yuklang.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <form onSubmit={handleNumberSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0F2B5B] flex items-center gap-1.5">
            <Search className="w-4 h-4" /> Raqam bo‘yicha
          </h2>
          <input
            type="text"
            value={certNo}
            onChange={(e) => setCertNo(e.target.value)}
            placeholder="AG-UZ-2026-000001"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 rounded-lg bg-[#0F2B5B] hover:bg-blue-900 text-white text-sm font-semibold"
          >
            Tekshirish
          </button>
        </form>

        <form onSubmit={handleFileVerify} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0F2B5B] flex items-center gap-1.5">
            <Upload className="w-4 h-4" /> Fayl bo‘yicha
          </h2>
          <input
            type="file"
            required
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold"
          />
          <button
            type="submit"
            disabled={loading || !file}
            className="w-full py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-50"
          >
            Faylni tekshirish
          </button>
        </form>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">{error}</div>
      )}

      {result && (
        <div
          className={`rounded-xl border-2 p-6 shadow-sm ${
            result.matched
              ? 'bg-emerald-50 border-emerald-400'
              : 'bg-red-50 border-red-400'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.matched ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-700 shrink-0" />
            ) : (
              <XCircle className="w-8 h-8 text-red-700 shrink-0" />
            )}
            <div className="flex-1">
              <h2 className={`text-lg font-bold ${result.matched ? 'text-emerald-950' : 'text-red-950'}`}>
                {result.matched ? 'Ruxsat berilgan — QR haqiqiy ✔' : 'Ruxsatnoma topilmadi ✖'}
              </h2>
              <p className="text-sm text-slate-800 mt-1">{result.message}</p>
              {result.uploadedSha256 && (
                <div className="mt-2 text-xs font-mono text-slate-600 break-all">
                  Uploaded SHA-256: {result.uploadedSha256}
                </div>
              )}
            </div>
          </div>

          {cert && (
            <div className="mt-5 pt-5 border-t border-slate-200/80 grid grid-cols-1 md:grid-cols-12 gap-5 bg-white rounded-lg p-4">
              <div className="md:col-span-4 space-y-3">
                {cert.submission?.thumbnailPath && cert.submission.thumbnailMime?.startsWith('image/') && (
                  <img
                    src={cert.submission.thumbnailPath}
                    alt={cert.submission.title}
                    className="w-full rounded-lg border border-slate-200"
                  />
                )}
                {cert.qrDataUrl && (
                  <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-lg border border-slate-200">
                    <img src={cert.qrDataUrl} alt="QR" className="w-20 h-20" />
                    <div className="text-[11px] text-slate-600">
                      <div className="font-bold text-[#0F2B5B]">{cert.number}</div>
                      <div>Ushbu QR kodni reklamaga joylashtiring — u haqiqiylik belgisi.</div>
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-8 text-xs space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-500">Ruxsatnoma raqami:</span>
                    <div className="font-mono font-bold text-sm text-[#0F2B5B]">{cert.number}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Holat:</span>
                    <div className="font-bold">
                      {cert.isValid ? 'ACTIVE / CLEARED ✔' : cert.revoked ? 'VOID / REVOKED ✖' : 'EXPIRED ✖'}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Tasdiqlangan sana:</span>
                    <div className="font-semibold">{new Date(cert.clearedAt).toLocaleString()}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Amal qilish muddati:</span>
                    <div className="font-semibold">{new Date(cert.validUntil).toLocaleDateString()}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Kim tasdiqlagan:</span>
                    <div className="font-semibold">
                      {cert.clearedBy?.name} ({cert.clearedBy?.role})
                      {cert.delegatedFrom && ` — delegated from ${cert.delegatedFrom.name}`}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Agentlik va brend:</span>
                    <div className="font-semibold">
                      {cert.submission?.agencyName} · {cert.submission?.brand}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="text-slate-500">Ruxsat etilgan kanallar:</span>{' '}
                  <strong>{(cert.submission?.channels || []).join(', ')}</strong>
                </div>

                <div className="p-2.5 rounded bg-blue-50 border border-blue-200 space-y-1">
                  <div className="font-semibold text-blue-950 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Ruxsat etilgan efir vaqti va joylar
                  </div>
                  {(cert.submission?.allowedTimeWindows || []).map((w: string, i: number) => (
                    <div key={i} className="text-blue-900">• {w}</div>
                  ))}
                </div>

                <div className="p-2.5 rounded bg-slate-50 border border-slate-200 font-mono text-[11px] break-all">
                  <div className="font-sans font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5" /> Tasdiqlangan fayl xeshi
                  </div>
                  {(cert.fileHashes || []).map((fh: any, idx: number) => (
                    <div key={idx}>
                      {fh.filename}: {fh.sha256}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
