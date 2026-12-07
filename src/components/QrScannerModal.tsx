import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { AlertCircle, Camera, CameraOff, CheckCircle2, QrCode, UserPlus } from 'lucide-react';
import { api } from '../api';
import type { QrScanResult } from '../types';
import { Modal } from './Modal';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  courseId: number;
  courseLabel: string;
  date: string;
  onMarkedPresent: () => void;
}

export function QrScannerModal({
  open,
  onClose,
  courseId,
  courseLabel,
  date,
  onMarkedPresent,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScanTimesRef = useRef<Record<string, number>>({});
  const processingRef = useRef(false);

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    unrecognizedOrNotEnrolledCode?: string;
    canAutoEnroll?: boolean;
  } | null>(null);
  const [sessionLog, setSessionLog] = useState<QrScanResult[]>([]);

  const processScannedCode = useCallback(
    async (rawPayload: string, enrollIfMissing = false) => {
      const code = rawPayload.trim();
      if (!code || processingRef.current) return;

      const now = Date.now();
      const normalized = code.toUpperCase();
      if (!enrollIfMissing && lastScanTimesRef.current[normalized] && now - lastScanTimesRef.current[normalized] < 3000) {
        return;
      }

      processingRef.current = true;
      try {
        const res = await api.scanAttendanceQr(courseId, date, code, enrollIfMissing);
        lastScanTimesRef.current[res.student_code.toUpperCase()] = Date.now();
        setScanFeedback({
          type: 'success',
          message: `Marked Present · ${res.student_name} (${res.student_code})`,
        });
        setSessionLog((prev) => [
          res,
          ...prev.filter((item) => item.student_id !== res.student_id),
        ]);
        onMarkedPresent();
      } catch (err: unknown) {
        lastScanTimesRef.current[normalized] = Date.now();
        const msg = err instanceof Error ? err.message : 'Unable to mark attendance';
        const notEnrolled = msg.toLowerCase().includes('not enrolled');
        setScanFeedback({
          type: 'error',
          message: msg,
          unrecognizedOrNotEnrolledCode: code,
          canAutoEnroll: notEnrolled,
        });
      } finally {
        processingRef.current = false;
      }
    },
    [courseId, date, onMarkedPresent]
  );

  // Manage camera stream and jsQR frame scanning loop
  useEffect(() => {
    if (!open) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastDecodeAt = 0;

    async function startCamera() {
      setCameraState('starting');
      setCameraError('');
      setScanFeedback(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError('Camera access is not supported in this browser. Use the manual ID entry below.');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState('active');

        const tick = (ts: number) => {
          if (cancelled) return;
          if (ts - lastDecodeAt >= 120) {
            lastDecodeAt = ts;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (video && canvas && video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
              const w = video.videoWidth;
              const h = video.videoHeight;
              if (w > 0 && h > 0) {
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const imageData = ctx.getImageData(0, 0, w, h);
                  const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
                  if (decoded && decoded.data) {
                    processScannedCode(decoded.data);
                  }
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err: unknown) {
        if (!cancelled) {
          setCameraState('error');
          const msg = err instanceof Error ? err.message : 'Unable to access camera';
          setCameraError(
            `${msg}. Grant camera permission or enter a Student ID below.`
          );
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, processScannedCode]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processScannedCode(manualCode);
    setManualCode('');
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="QR Student ID Attendance Scanner"
      subtitle={`${courseLabel} · ${date}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Camera Viewport */}
        <div className="relative bg-slate-950 border border-slate-200 rounded-lg overflow-hidden aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraState === 'active' ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-52 h-52 border-2 border-white/80 rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="text-center text-slate-300 px-6">
              <Camera className="w-8 h-8 mx-auto mb-2 animate-pulse" />
              <p className="text-xs">Starting camera for QR code scanning...</p>
            </div>
          )}

          {cameraState === 'error' && (
            <div className="text-center text-slate-300 px-6 max-w-md">
              <CameraOff className="w-8 h-8 mx-auto mb-2 text-slate-400" />
              <p className="text-sm font-medium text-white">Camera Unavailable</p>
              <p className="mt-1 text-xs text-slate-400">{cameraError}</p>
            </div>
          )}
        </div>

        {/* Scan Confirmation / Error Banner */}
        {scanFeedback && (
          <div
            className={`px-4 py-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-medium ${
              scanFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {scanFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{scanFeedback.message}</span>
            </div>
            {scanFeedback.canAutoEnroll && scanFeedback.unrecognizedOrNotEnrolledCode && (
              <button
                type="button"
                onClick={() =>
                  processScannedCode(scanFeedback.unrecognizedOrNotEnrolledCode!, true)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#047857] hover:bg-[#065f46] rounded whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Enroll &amp; Mark Present</span>
              </button>
            )}
          </div>
        )}

        {/* Manual / USB Scanner Wedge Fallback */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Or type / USB-scan Student ID (e.g. STU-2026-001)..."
              className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
          <button
            type="submit"
            disabled={!manualCode.trim()}
            className="px-4 py-2 text-xs font-medium text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            Mark Present
          </button>
        </form>

        {/* Session Scan Log */}
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Scanned This Session</span>
            <span className="font-mono tabular-nums">{sessionLog.length} present</span>
          </div>
          {sessionLog.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500">
              Hold a printed Student ID QR badge inside the camera frame to mark attendance automatically.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-44 overflow-y-auto">
              {sessionLog.map((entry) => (
                <div
                  key={entry.student_id}
                  className="px-4 py-2 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-medium text-slate-900">{entry.student_name}</span>
                    <span className="ml-2 font-mono text-xs text-slate-500">
                      {entry.student_code}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-medium text-emerald-700">Present</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {new Date(entry.scanned_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
