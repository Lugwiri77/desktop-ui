import { useState, useRef, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { QrCode, X, Check, AlertCircle, ArrowDownToLine, ArrowUpFromLine, KeyRound, IdCard } from 'lucide-react';
import { scanVisitorEntry, scanVisitorExit, verifyVisitorOtp, VisitorScanResult } from '@/lib/security-gate';
import { verifyVisitorIdAtGate } from '@/lib/visitor-manual-entry-api';
import { bookedVisitOf, type BookedVisit } from '@/lib/booked-visit';
import { gateErrorMessage } from '@/lib/gate-errors';
import BookedVisitCard from './BookedVisitCard';

interface QRScannerProps {
  onScanSuccess?: () => void;
}

export default function QRScanner({ onScanSuccess }: QRScannerProps) {
  const queryClient = useQueryClient();
  /**
   * Every entry, exit or verification changes "Expected today" (a booked visitor is now
   * In) and the gate's counts. Without this the list waited up to thirty seconds for its
   * own timer, which read as "check-in didn't update the list".
   */
  const refreshGateLists = () => {
    queryClient.invalidateQueries({ queryKey: ['expectedToday'] });
    queryClient.invalidateQueries({ queryKey: ['activeVisitors'] });
    queryClient.invalidateQueries({ queryKey: ['visitorStats'] });
  };
  const [scanMode, setScanMode] = useState<'entry' | 'exit'>('entry');
  const [qrData, setQrData] = useState('');
  const [lastScanResult, setLastScanResult] = useState<{
    success: boolean;
    message: string;
    visitorName?: string;
    time?: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  /**
   * What the person just scanned is booked for today. Their own Kastaem QR code is
   * their visitor pass: the server finds the booking from who they are. Kept until the
   * next scan rather than fading with the result, because it's what the guard reads out
   * ("Finance, second floor") while the visitor is still standing there.
   */
  const [booking, setBooking] = useState<BookedVisit | null>(null);

  // OTP verification state
  const [otpVerificationMode, setOtpVerificationMode] = useState(false);
  const [currentVisitor, setCurrentVisitor] = useState<VisitorScanResult | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const otpInputRef = useRef<HTMLInputElement>(null);

  // ID verification state (for visitors without ID on file)
  const [idVerificationMode, setIdVerificationMode] = useState(false);
  const [captureIdNumber, setCaptureIdNumber] = useState('');
  const [captureIdType, setCaptureIdType] = useState('');
  const idInputRef = useRef<HTMLInputElement>(null);

  /**
   * The pass code is never shown: it is the visitor's credential, and anyone who saw or
   * photographed it could use it. The scanner "types" it into a hidden field and presses
   * Enter. The guard sees what is happening instead: ready, reading, checking, result.
   */
  const [scannerFocused, setScannerFocused] = useState(true);
  const formRef = useRef<HTMLFormElement>(null);

  // Auto-focus input for barcode scanners
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Some scanners don't send Enter: once characters stop arriving, send what came in.
  useEffect(() => {
    if (!qrData) return;
    const t = setTimeout(() => formRef.current?.requestSubmit(), 400);
    return () => clearTimeout(t);
  }, [qrData]);

  // Handle blur - only re-focus if not clicking on another input/button
  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setScannerFocused(false);
    // Check if the new focus target is another input or interactive element
    const relatedTarget = e.relatedTarget as HTMLElement;
    if (relatedTarget && (
        relatedTarget.tagName === 'INPUT' ||
        relatedTarget.tagName === 'BUTTON' ||
        relatedTarget.tagName === 'TEXTAREA' ||
        relatedTarget.tagName === 'SELECT'
    )) {
      // Don't steal focus from other inputs
      return;
    }
    // Re-focus for barcode scanners
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  // Entry scan mutation
  const entryMutation = useMutation({
    mutationFn: scanVisitorEntry,
    onMutate: () => setBooking(null),
    onSuccess: (data) => {
      refreshGateLists();
      setBooking(bookedVisitOf(data));
      // Check if ID verification is required (visitor has no ID on file)
      if (data.idVerificationRequired) {
        setCurrentVisitor(data);
        setIdVerificationMode(true);
        setQrData('');
        setLastScanResult({
          success: true,
          message: `ID Verification Required`,
          visitorName: data.visitorFullName,
          time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
        });
        // Focus ID input
        setTimeout(() => idInputRef.current?.focus(), 100);
      }
      // Check if OTP verification is required
      else if (data.otpRequired) {
        setCurrentVisitor(data);
        setOtpVerificationMode(true);
        setQrData('');
        setLastScanResult({
          success: true,
          message: `Code sent by SMS to the visitor’s phone ending ${data.visitorPhoneNumber.slice(-3)}`,
          visitorName: data.visitorFullName,
          time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
        });
        // Focus OTP input
        setTimeout(() => otpInputRef.current?.focus(), 100);
      } else {
        // OTP not required or already verified. A cleared booking never asks for one:
        // the visit was approved in advance and the visitor is already on their way.
        const visit = bookedVisitOf(data);
        setLastScanResult({
          success: true,
          message: data.stayGuest
              // "Stay guest: staying at …": going to their own place, no one to send them to
              ? data.stayGuest.message
              : visit?.state === 'cleared'
                  ? `Booked visit — entry recorded, sent to ${visit.departmentName ?? visit.hostName ?? 'reception'}`
                  : 'Entry recorded successfully - Visitor verified',
          visitorName: data.visitorFullName,
          time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
        });
        setQrData('');
        onScanSuccess?.();

        // Auto-clear the result: a stay guest's line is longer, so it stays a little longer
        setTimeout(() => setLastScanResult(null), data.stayGuest ? 8000 : 3000);
      }
    },
    onError: (error: any) => {
      setLastScanResult({
        success: false,
        message: gateErrorMessage(error, 'Scan failed'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setQrData('');

      // Auto-clear error after 5 seconds
      setTimeout(() => setLastScanResult(null), 10000);
    },
  });

  // OTP verification mutation
  const otpVerificationMutation = useMutation({
    mutationFn: verifyVisitorOtp,
    onSuccess: (verified) => {
      if (verified) {
        refreshGateLists();
        setLastScanResult({
          success: true,
          message: 'OTP Verified - Visitor authenticated successfully',
          visitorName: currentVisitor?.visitorFullName,
          time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
        });
        setOtpVerificationMode(false);
        setCurrentVisitor(null);
        setOtpCode('');
        onScanSuccess?.();

        // Auto-clear result after 3 seconds
        setTimeout(() => setLastScanResult(null), 3000);
      } else {
        setLastScanResult({
          success: false,
          message: 'Invalid or expired OTP code - Please try again',
          time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
        });
        setOtpCode('');
        // Keep in OTP mode to retry

        // Auto-clear error after 5 seconds
        setTimeout(() => setLastScanResult(null), 10000);
      }
    },
    onError: (error: any) => {
      setLastScanResult({
        success: false,
        message: gateErrorMessage(error, 'OTP verification failed'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setOtpCode('');

      // Auto-clear error after 5 seconds
      setTimeout(() => setLastScanResult(null), 10000);
    },
  });

  // ID verification mutation (for visitors without ID on file)
  const idVerificationMutation = useMutation({
    mutationFn: async ({ visitorAccountId, idNumber, idType }: { visitorAccountId: string; idNumber: string; idType: string }) => {
      return await verifyVisitorIdAtGate(
          visitorAccountId,
          idNumber,
          idType,
          'ID verified at gate during QR scan check-in by security staff'
      );
    },
    onSuccess: () => {
      setLastScanResult({
        success: true,
        message: 'ID Verified - Visitor check-in completed successfully',
        visitorName: currentVisitor?.visitorFullName,
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setIdVerificationMode(false);
      setCurrentVisitor(null);
      setCaptureIdNumber('');
      setCaptureIdType('');
      onScanSuccess?.();

      // Auto-clear result after 3 seconds
      setTimeout(() => setLastScanResult(null), 3000);
    },
    onError: (error: any) => {
      setLastScanResult({
        success: false,
        message: gateErrorMessage(error, 'ID verification failed'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      // Keep in ID verification mode to retry

      // Auto-clear error after 5 seconds
      setTimeout(() => setLastScanResult(null), 10000);
    },
  });

  // Exit scan mutation
  const exitMutation = useMutation({
    mutationFn: scanVisitorExit,
    onMutate: () => setBooking(null),
    onSuccess: (data) => {
      refreshGateLists();
      setLastScanResult({
        success: true,
        message: 'Exit recorded successfully',
        visitorName: data.visitorFullName,
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setQrData('');
      onScanSuccess?.();

      setTimeout(() => setLastScanResult(null), 3000);
    },
    onError: (error: any) => {
      setLastScanResult({
        success: false,
        message: gateErrorMessage(error, 'Scan failed'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setQrData('');

      setTimeout(() => setLastScanResult(null), 10000);
    },
  });

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrData.trim()) return;

    if (scanMode === 'entry') {
      entryMutation.mutate({ qrData });
    } else {
      // Exit scan also uses QR code data (backend decrypts and finds active visitor)
      exitMutation.mutate({ qrData });
    }
  };

  const handleOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim() || !currentVisitor) return;

    otpVerificationMutation.mutate({
      visitorLogId: currentVisitor.id,
      otpCode: otpCode.trim(),
    });
  };

  const handleCancelOtp = () => {
    setBooking(null);
    setOtpVerificationMode(false);
    setCurrentVisitor(null);
    setOtpCode('');
    setLastScanResult(null);
    inputRef.current?.focus();
  };

  const handleIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!captureIdNumber.trim() || !captureIdType || !currentVisitor) return;

    // Need visitor account ID for verification - check if available in scan result
    if (!currentVisitor.visitorAccountId) {
      setLastScanResult({
        success: false,
        message: 'Visitor account ID not available - Cannot verify ID',
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      return;
    }

    idVerificationMutation.mutate({
      visitorAccountId: currentVisitor.visitorAccountId,
      idNumber: captureIdNumber.trim(),
      idType: captureIdType,
    });
  };

  const handleCancelId = () => {
    setBooking(null);
    setIdVerificationMode(false);
    setCurrentVisitor(null);
    setCaptureIdNumber('');
    setCaptureIdType('');
    setLastScanResult(null);
    inputRef.current?.focus();
  };

  const isPending = entryMutation.isPending || exitMutation.isPending || otpVerificationMutation.isPending || idVerificationMutation.isPending;

  return (
      <div className="space-y-6">
        {/* Mode Toggle - Hide when in OTP or ID verification mode */}
        {!otpVerificationMode && !idVerificationMode && (
            <div className="flex gap-2">
              <button
                  onClick={() => setScanMode('entry')}
                  className={`flex-1 rounded-lg border px-6 py-4 text-sm font-medium transition-all ${
                      scanMode === 'entry'
                          ? 'border-success/40 bg-success-soft text-success'
                          : 'border-line bg-canvas text-ink-muted hover:bg-line-soft hover:text-ink'
                  }`}
              >
                <div className="flex items-center justify-center gap-2">
                  <ArrowDownToLine className="h-5 w-5" />
                  <span>Entry Scan</span>
                </div>
              </button>
              <button
                  onClick={() => setScanMode('exit')}
                  className={`flex-1 rounded-lg border px-6 py-4 text-sm font-medium transition-all ${
                      scanMode === 'exit'
                          ? 'border-primary/40 bg-primary-soft text-primary'
                          : 'border-line bg-canvas text-ink-muted hover:bg-line-soft hover:text-ink'
                  }`}
              >
                <div className="flex items-center justify-center gap-2">
                  <ArrowUpFromLine className="h-5 w-5" />
                  <span>Exit Scan</span>
                </div>
              </button>
            </div>
        )}

        {/* Scan Result Notification */}
        {lastScanResult && (
            <div
                className={`rounded-lg border p-4 ${
                    lastScanResult.success
                        ? 'border-success/40 bg-success-soft'
                        : 'border-danger/40 bg-danger-soft'
                }`}
            >
              <div className="flex items-start gap-3">
                {lastScanResult.success ? (
                    <Check className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />
                ) : (
                    <AlertCircle className="h-5 w-5 text-danger flex-shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <p
                      className={`font-medium ${
                          lastScanResult.success ? 'text-success' : 'text-danger'
                      }`}
                  >
                    {lastScanResult.message}
                  </p>
                  {lastScanResult.visitorName && (
                      <p className="mt-1 text-sm text-ink">
                        Visitor: {lastScanResult.visitorName}
                      </p>
                  )}
                  {lastScanResult.time && (
                      <p className="mt-1 text-xs text-ink-muted">
                        Time: {lastScanResult.time}
                      </p>
                  )}
                </div>
                <button
                    onClick={() => setLastScanResult(null)}
                    className="text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
        )}

        {booking && <BookedVisitCard visit={booking} />}

        {/* OTP Verification Interface */}
        {otpVerificationMode && currentVisitor ? (
            <form onSubmit={handleOtpSubmit} className="space-y-4">
              <div className="rounded-xl border-2 border-dashed border-accent/40 bg-canvas p-12">
                <div className="text-center space-y-6">
                  <div className="mx-auto w-32 h-32 rounded-xl bg-accent-soft flex items-center justify-center">
                    <KeyRound className="h-16 w-16 text-accent-text" />
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-ink">
                      OTP Verification Required
                    </h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      Visitor: {currentVisitor.visitorFullName}
                    </p>
                    <p className="mt-1 text-xs text-ink-faint">
                      SMS sent to {currentVisitor.visitorPhoneNumber}
                    </p>
                  </div>

                  {/* OTP Input */}
                  <input
                      ref={otpInputRef}
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                      className="w-full rounded-lg border border-accent/40 bg-canvas px-4 py-4 text-center text-2xl font-mono tracking-widest text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                      placeholder="Enter OTP Code"
                      maxLength={8}
                      autoFocus
                      disabled={isPending}
                  />

                  {isPending && (
                      <div className="flex items-center justify-center gap-2 text-accent-text">
                        <div className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                        <span className="text-sm">Verifying...</span>
                      </div>
                  )}
                </div>
              </div>

              {/* OTP Action Buttons */}
              <div className="flex gap-3">
                <button
                    type="submit"
                    disabled={!otpCode || isPending}
                    className="flex-1 rounded-lg bg-accent hover:bg-accent-hover text-ink px-6 py-4 font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPending ? 'Verifying...' : 'Verify OTP'}
                </button>
                <button
                    type="button"
                    onClick={handleCancelOtp}
                    disabled={isPending}
                    className="rounded-lg border border-line bg-canvas hover:bg-line-soft text-ink px-6 py-4 font-medium transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </form>
        ) : idVerificationMode && currentVisitor ? (
            /* ID Verification Interface */
            <form onSubmit={handleIdSubmit} className="space-y-4">
              <div className="rounded-xl border-2 border-dashed border-accent/40 bg-canvas p-12">
                <div className="text-center space-y-6">
                  <div className="mx-auto w-32 h-32 rounded-xl bg-accent-soft flex items-center justify-center">
                    <IdCard className="h-16 w-16 text-accent-text" />
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-ink">
                      ID Verification Required
                    </h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      Visitor: {currentVisitor.visitorFullName}
                    </p>
                    <p className="mt-1 text-xs text-ink-faint">
                      Phone: {currentVisitor.visitorPhoneNumber}
                    </p>
                    <p className="mt-2 text-xs text-accent-text">
                      Please capture visitor's ID/Passport information
                    </p>
                  </div>

                  {/* ID Number Input */}
                  <div className="space-y-3 text-left">
                    <div>
                      <label className="block text-xs text-ink-muted mb-1">
                        ID/Passport Number <span className="text-danger">*</span>
                      </label>
                      <input
                          ref={idInputRef}
                          type="text"
                          value={captureIdNumber}
                          onChange={(e) => setCaptureIdNumber(e.target.value)}
                          className="w-full rounded-lg border border-accent/40 bg-canvas px-4 py-3 text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                          placeholder="Enter ID number from physical document"
                          autoFocus
                          disabled={isPending}
                      />
                    </div>

                    {/* ID Type Dropdown */}
                    <div>
                      <label className="block text-xs text-ink-muted mb-1">
                        ID Type <span className="text-danger">*</span>
                      </label>
                      <select
                          value={captureIdType}
                          onChange={(e) => setCaptureIdType(e.target.value)}
                          className="w-full rounded-lg border border-accent/40 bg-canvas px-4 py-3 text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                          disabled={isPending}
                      >
                        <option value="">Select ID Type</option>
                        <option value="national_id">National ID</option>
                        <option value="passport">Passport</option>
                        <option value="driver_license">Driver's License</option>
                        <option value="alien_card">Alien Card</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                  </div>

                  {isPending && (
                      <div className="flex items-center justify-center gap-2 text-accent-text">
                        <div className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                        <span className="text-sm">Verifying ID...</span>
                      </div>
                  )}
                </div>
              </div>

              {/* ID Verification Action Buttons */}
              <div className="flex gap-3">
                <button
                    type="submit"
                    disabled={!captureIdNumber || !captureIdType || isPending}
                    className="flex-1 rounded-lg bg-accent hover:bg-accent-hover text-ink px-6 py-4 font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPending ? 'Verifying...' : 'Verify ID & Complete Check-In'}
                </button>
                <button
                    type="button"
                    onClick={handleCancelId}
                    disabled={isPending}
                    className="rounded-lg border border-line bg-canvas hover:bg-line-soft text-ink px-6 py-4 font-medium transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </form>
        ) : (
            /* Scanner: the code is captured, never shown */
            <form ref={formRef} onSubmit={handleScan}>
              <button
                  type="button"
                  onClick={() => inputRef.current?.focus()}
                  className={`relative block w-full overflow-hidden rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
                      !scannerFocused && !isPending ? 'border-accent/60 bg-accent-soft' : 'border-line bg-canvas'
                  }`}
              >
                <div className="relative mx-auto size-36">
                  {/* Corner brackets of the scan window */}
                  {['left-0 top-0 border-l-4 border-t-4', 'right-0 top-0 border-r-4 border-t-4', 'bottom-0 left-0 border-b-4 border-l-4', 'bottom-0 right-0 border-b-4 border-r-4'].map((c) => (
                      <span key={c} className={`absolute size-8 rounded-sm ${scanMode === 'entry' ? 'border-success' : 'border-primary'} ${c}`} />
                  ))}
                  <QrCode className={`absolute inset-0 m-auto size-20 ${qrData || isPending ? 'text-ink' : 'text-ink-faint'}`} />
                  {/* The sweeping line, while ready or reading */}
                  {scannerFocused && !isPending && (
                      <span className={`absolute inset-x-2 h-0.5 animate-[scan_1.6s_ease-in-out_infinite] rounded-full ${scanMode === 'entry' ? 'bg-success' : 'bg-primary'}`} />
                  )}
                </div>

                <h3 className="mt-6 text-lg font-semibold text-ink">
                  {isPending
                      ? 'Checking pass…'
                      : qrData
                          ? 'Reading code…'
                          : !scannerFocused
                              ? 'Scanner paused: click here to resume'
                              : scanMode === 'entry'
                                  ? 'Ready to scan an arrival'
                                  : 'Ready to scan a departure'}
                </h3>
                <p className="mt-1 text-sm text-ink-muted">
                  {isPending || qrData
                      ? 'Hold on a moment.'
                      : 'Hold the visitor’s QR code up to the scanner. To type a code, use Manual entry.'}
                </p>
                {isPending && <span className="mx-auto mt-4 block size-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />}
              </button>

              {/* Receives the scanner's keystrokes; never displayed */}
              <input
                  ref={inputRef}
                  type="text"
                  value={qrData}
                  onChange={(e) => setQrData(e.target.value)}
                  onFocus={() => setScannerFocused(true)}
                  onBlur={handleBlur}
                  className="sr-only"
                  aria-label="QR code scanner input"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  autoFocus
                  readOnly={isPending}
              />
            </form>
        )}

        {/* Instructions */}
        <div className="rounded-lg border border-line bg-canvas p-4">
          <h4 className="text-sm font-medium text-ink mb-2">Instructions:</h4>
          {idVerificationMode ? (
              <ul className="text-sm text-ink-muted space-y-1">
                <li>• Check visitor's physical ID/Passport document</li>
                <li>• Enter the exact ID number from the document</li>
                <li>• Select the correct ID type from dropdown</li>
                <li>• Once verified, ID will be saved for future visits</li>
                <li>• Report any suspicious or invalid documents immediately</li>
              </ul>
          ) : otpVerificationMode ? (
              <ul className="text-sm text-ink-muted space-y-1">
                <li>• Ask visitor for the OTP code sent to their phone</li>
                <li>• Enter the exact code displayed in the SMS</li>
                <li>• OTP codes expire after the configured time (usually 10 minutes)</li>
                <li>• If code is invalid or expired, cancel and rescan visitor QR</li>
              </ul>
          ) : (
              <ul className="text-sm text-ink-muted space-y-1">
                <li>• Keep this screen in front: if it says “Scanner paused”, click it before scanning</li>
                <li>• Ensure QR code is clear and well-lit</li>
                <li>• If ID verification is required, you'll be prompted to capture it</li>
                <li>• If OTP is required, SMS will be sent automatically</li>
                <li>• A visitor with an approved booking needs no OTP: their own QR is their pass</li>
                <li>• Verify visitor ID document along with QR scan</li>
                <li>• Report any scanning issues immediately</li>
              </ul>
          )}
        </div>
      </div>
  );
}