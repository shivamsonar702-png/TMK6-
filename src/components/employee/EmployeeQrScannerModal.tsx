import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  LogIn,
  LogOut,
  QrCode,
  SwitchCamera,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  determineNextPunchAction,
  verifyAttendanceQrPayload,
  verifyAttendanceQrPin,
} from '../../lib/qrAttendance';
import { formatTime12Hr, formatWorkedDuration } from '../../lib/workforce';
import {
  AttendanceDoc,
  PortalAttendanceStatus,
  QrAttendanceConfigDoc,
} from '../../types/workforce';
import { EmployeeMascot } from '../EmployeeMascot';
import { AttendanceStatusBadge } from '../PortalBadges';

interface ScanOutcome {
  type: 'punch_in' | 'punch_out' | 'already_completed';
  timeLabel: string;
  workedMinutes?: number;
  status?: PortalAttendanceStatus;
  punchInTime?: string;
  punchOutTime?: string;
}

interface EmployeeQrScannerModalProps {
  employeeId: string;
  displayName: string;
  todayRecord: AttendanceDoc | null;
  qrConfig: QrAttendanceConfigDoc | null;
  onExecutePunchIn: () => Promise<{ time: string; alreadyPunchedIn: boolean }>;
  onExecutePunchOut: () => Promise<{
    punchInTime: string;
    punchOutTime: string;
    workedMinutes: number;
    status: PortalAttendanceStatus;
  }>;
  onClose: () => void;
}

export function EmployeeQrScannerModal({
  employeeId,
  displayName,
  todayRecord,
  qrConfig,
  onExecutePunchIn,
  onExecutePunchOut,
  onClose,
}: EmployeeQrScannerModalProps) {
  const nextAction = determineNextPunchAction(todayRecord);
  const [mode, setMode] = useState<'camera' | 'pin'>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanLockedRef = useRef(false);
  const lastFrameTimeRef = useRef(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const performVerifiedPunch = useCallback(async () => {
    if (nextAction === 'already_completed') {
      stopCamera();
      setOutcome({
        type: 'already_completed',
        timeLabel: formatTime12Hr(todayRecord?.punchOutTime),
        punchInTime: todayRecord?.punchInTime,
        punchOutTime: todayRecord?.punchOutTime,
        workedMinutes: todayRecord?.workedMinutes,
        status: todayRecord?.status,
      });
      return;
    }

    if (nextAction === 'punch_in') {
      const res = await onExecutePunchIn();
      stopCamera();
      setOutcome({
        type: res.alreadyPunchedIn ? 'already_completed' : 'punch_in',
        timeLabel: formatTime12Hr(res.time),
      });
      return;
    }

    const res = await onExecutePunchOut();
    stopCamera();
    setOutcome({
      type: 'punch_out',
      timeLabel: formatTime12Hr(res.punchOutTime),
      punchInTime: res.punchInTime,
      punchOutTime: res.punchOutTime,
      workedMinutes: res.workedMinutes,
      status: res.status,
    });
  }, [nextAction, onExecutePunchIn, onExecutePunchOut, stopCamera, todayRecord]);

  const handleDecodedQr = useCallback(
    async (raw: string) => {
      if (scanLockedRef.current || outcome) return;
      scanLockedRef.current = true;
      setProcessing(true);
      setScanError(null);

      try {
        if (!qrConfig || !qrConfig.active || !qrConfig.secret) {
          setScanError('QR Punch Desk is currently paused by TMK6 Admin. Please ask Admin to activate it.');
          window.setTimeout(() => {
            scanLockedRef.current = false;
          }, 1500);
          return;
        }

        const verify = await verifyAttendanceQrPayload({
          raw,
          secret: qrConfig.secret,
          active: qrConfig.active,
        });

        if (!verify.valid) {
          const msg =
            verify.reason === 'expired'
              ? 'This QR code expired (rotates every 10s). Point at the live screen again.'
              : verify.reason === 'inactive'
                ? 'QR Punch Desk is paused by TMK6 Admin.'
                : verify.reason === 'invalid_format'
                  ? 'Not a valid TMK6 Attendance QR code.'
                  : 'Invalid QR code — make sure you scan the live TMK6 screen.';
          setScanError(msg);
          window.setTimeout(() => {
            scanLockedRef.current = false;
          }, 1400);
          return;
        }

        await performVerifiedPunch();
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Failed to record attendance.');
        window.setTimeout(() => {
          scanLockedRef.current = false;
        }, 1500);
      } finally {
        setProcessing(false);
      }
    },
    [outcome, performVerifiedPunch, qrConfig],
  );

  // Camera lifecycle
  useEffect(() => {
    if (mode !== 'camera' || outcome || nextAction === 'already_completed') {
      stopCamera();
      return;
    }

    let cancelled = false;

    const start = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available in this browser. Use Upload QR Image or Backup Code.');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } },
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
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }

        const tick = (ts: number) => {
          if (cancelled) return;
          if (ts - lastFrameTimeRef.current >= 90 && !scanLockedRef.current) {
            lastFrameTimeRef.current = ts;
            const v = videoRef.current;
            const c = canvasRef.current;
            if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
              c.width = v.videoWidth;
              c.height = v.videoHeight;
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, c.width, c.height);
                const imgData = ctx.getImageData(0, 0, c.width, c.height);
                const code = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (code?.data) {
                  void handleDecodedQr(code.data);
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera permission was denied or unavailable. Tap "Allow Camera", upload a QR photo, or enter the 6-digit Backup Code.',
          );
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, facingMode, outcome, nextAction, stopCamera, handleDecodedQr]);

  const handleUploadQrImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    setProcessing(true);

    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not read the selected image.'));
        img.src = bitmapUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas not supported.');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(bitmapUrl);

      const code = jsQR(imgData.data, imgData.width, imgData.height);
      if (!code?.data) {
        setScanError('No QR code found in that image. Try scanning the live screen directly.');
        setProcessing(false);
        return;
      }
      scanLockedRef.current = false;
      await handleDecodedQr(code.data);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to scan image.');
      setProcessing(false);
    }
  };

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setScanError(null);
    setProcessing(true);

    try {
      if (!qrConfig || !qrConfig.active || !qrConfig.secret) {
        setScanError('QR Punch Desk is currently paused by TMK6 Admin.');
        return;
      }
      const verify = await verifyAttendanceQrPin({
        pin: pinInput,
        secret: qrConfig.secret,
        active: qrConfig.active,
      });
      if (!verify.valid) {
        setScanError(
          verify.reason === 'invalid_format'
            ? 'Enter the 6-digit Backup Code shown below the Admin QR.'
            : 'Code expired or incorrect. Codes refresh every 10 seconds.',
        );
        return;
      }
      await performVerifiedPunch();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to verify code.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR for Attendance"
    >
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#131921] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF9900] text-[#131921] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold leading-none truncate">
                Scan QR Attendance
              </h2>
              <p className="text-[11px] text-slate-300 mt-1 truncate">
                {nextAction === 'punch_in'
                  ? 'Ready to Punch In'
                  : nextAction === 'punch_out'
                    ? 'Ready to Punch Out'
                    : "Today's shift already completed"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close QR scanner"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Already Completed State */}
          {!outcome && nextAction === 'already_completed' && (
            <div className="text-center space-y-4 py-4">
              <EmployeeMascot employeeId={employeeId} size="lg" className="mx-auto" />
              <div className="space-y-1">
                <p className="text-lg font-extrabold text-[#131921]">
                  Shift Already Completed Today
                </p>
                <p className="text-sm text-slate-600">
                  In: <strong>{formatTime12Hr(todayRecord?.punchInTime)}</strong> · Out:{' '}
                  <strong>{formatTime12Hr(todayRecord?.punchOutTime)}</strong>
                </p>
                <div className="pt-2 flex items-center justify-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Worked {formatWorkedDuration(todayRecord?.workedMinutes ?? 0)}
                  </span>
                  <AttendanceStatusBadge status={todayRecord?.status ?? 'Absent'} />
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[46px] rounded-xl bg-[#131921] text-white font-bold text-sm cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          {/* Success Outcome Screen */}
          {outcome && (
            <div className="text-center space-y-4 py-4">
              <div className="flex items-center justify-center gap-3">
                <EmployeeMascot employeeId={employeeId} size="lg" />
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                    outcome.type === 'punch_in'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {outcome.type === 'punch_in' ? (
                    <LogIn className="w-7 h-7" />
                  ) : outcome.type === 'punch_out' ? (
                    <LogOut className="w-7 h-7" />
                  ) : (
                    <CheckCircle2 className="w-7 h-7" />
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  QR Verified · {displayName}
                </p>
                <h3 className="text-2xl font-extrabold text-[#131921]">
                  {outcome.type === 'punch_in'
                    ? 'Punched In!'
                    : outcome.type === 'punch_out'
                      ? 'Punched Out!'
                      : 'Already Punched'}
                </h3>
                <p className="font-mono text-lg font-bold text-slate-700">
                  {outcome.timeLabel}
                </p>
                {outcome.type === 'punch_out' && outcome.status && (
                  <div className="pt-2 flex flex-col items-center gap-2">
                    <p className="text-xs text-slate-600">
                      Total Worked:{' '}
                      <strong>{formatWorkedDuration(outcome.workedMinutes ?? 0)}</strong>
                    </p>
                    <AttendanceStatusBadge status={outcome.status} />
                  </div>
                )}
                {outcome.type === 'punch_in' && (
                  <p className="text-xs text-slate-500 pt-1">
                    Scan the QR again when your shift ends to Punch Out.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
              >
                Back to Home
              </button>
            </div>
          )}

          {/* Active Scanner */}
          {!outcome && nextAction !== 'already_completed' && (
            <>
              {/* Action Badge */}
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
                  nextAction === 'punch_in'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border border-amber-200 text-amber-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {nextAction === 'punch_in' ? (
                    <LogIn className="w-4 h-4" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  {nextAction === 'punch_in'
                    ? 'Scanning will PUNCH IN now'
                    : `Scanning will PUNCH OUT (In: ${formatTime12Hr(todayRecord?.punchInTime)})`}
                </span>
                <span className="text-[11px] font-mono">10s QR</span>
              </div>

              {/* Mode Switch */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setScanError(null);
                    setMode('camera');
                  }}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    mode === 'camera'
                      ? 'bg-white text-[#131921] shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  Camera Scan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScanError(null);
                    setMode('pin');
                  }}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    mode === 'pin'
                      ? 'bg-white text-[#131921] shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  6-Digit Code
                </button>
              </div>

              {/* Live Error */}
              {scanError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-800 flex items-start gap-2"
                >
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{scanError}</span>
                </div>
              )}

              {mode === 'camera' ? (
                <div className="space-y-3">
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-300">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <canvas ref={canvasRef} className="hidden" />

                    {/* Viewfinder Overlay */}
                    {!cameraError && (
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-56 h-56 relative">
                          <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-[#FF9900] rounded-tl-xl" />
                          <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-[#FF9900] rounded-tr-xl" />
                          <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-[#FF9900] rounded-bl-xl" />
                          <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-[#FF9900] rounded-br-xl" />
                        </div>
                      </div>
                    )}

                    {processing && (
                      <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center text-white text-sm font-bold">
                        Verifying QR code...
                      </div>
                    )}

                    {cameraError && (
                      <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center gap-3 text-white bg-slate-900">
                        <Camera className="w-8 h-8 text-[#FF9900]" />
                        <p className="text-xs leading-relaxed text-slate-200">
                          {cameraError}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                      }
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      <SwitchCamera className="w-4 h-4" />
                      Flip Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Upload QR Photo
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadQrImage(e)}
                    />
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="qr-backup-pin"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Enter 6-Digit Backup Code from Admin QR Screen
                    </label>
                    <input
                      id="qr-backup-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full min-h-[52px] rounded-xl border border-slate-300 text-center font-mono text-2xl font-extrabold tracking-[0.28em] text-[#131921] focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    />
                    <p className="text-[11px] text-slate-500">
                      This backup code also changes every 10 seconds in sync with the QR code.
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={processing || pinInput.length !== 6}
                    className="w-full min-h-[48px] rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-50 text-[#131921] font-extrabold text-sm cursor-pointer"
                  >
                    {processing
                      ? 'Verifying Code...'
                      : nextAction === 'punch_in'
                        ? 'Verify & Punch In'
                        : 'Verify & Punch Out'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
