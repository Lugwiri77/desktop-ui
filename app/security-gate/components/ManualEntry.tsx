import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  UserPlus,
  Search,
  Check,
  AlertCircle,
  X,
  ArrowDownToLine,
  ArrowUpFromLine,
  Loader2,
  Car,
  Shield,
  IdCard,
} from 'lucide-react';
import {
  lookupVisitorByIdOrPhone,
  registerWalkInVisitor,
  checkInReturningVisitor,
  checkOutVisitor,
  verifyVisitorIdAtGate,
  type VisitorProfile,
  type VehicleInfo,
  type GateLocation,
} from '@/lib/visitor-manual-entry-api';
import { normalizePhoneNumber, formatPhoneForDisplay } from '@/lib/phone-utils';
import { bookedVisitOf, type BookedVisit } from '@/lib/booked-visit';
import { gateErrorMessage } from '@/lib/gate-errors';
import BookedVisitCard from './BookedVisitCard';

interface ManualEntryProps {
  onEntrySuccess?: () => void;
}

// TODO: Make this configurable based on organization/gate location
// For now, default to Kenya as the primary deployment region
const DEFAULT_COUNTRY_CODE = 'KE';

interface VisitorData {
  id?: string;
  firstName: string;
  lastName: string;
  idNumber: string;
  idType?: string; // NEW: ID type
  phoneNumber: string;
  email?: string;
  company?: string;
  purposeOfVisit?: string;
  personToVisit?: string;
  visitType?: 'personal' | 'official'; // NEW: Visit type for org staff
  visitorAccountId?: string; // NEW: Personal account ID for ID verification
  hasVehicle?: boolean;
  vehicleRegistration?: string;
  vehicleMake?: string;
  vehicleModel?: string;
  vehicleColor?: string;
  parkingSlot?: string;
  /** Today's booking, when the lookup found one */
  bookedVisit?: BookedVisit | null;
  /** Never been here before: found only through somebody booking them in */
  firstVisit?: boolean;
}

export default function ManualEntry({ onEntrySuccess }: ManualEntryProps) {
  const queryClient = useQueryClient();
  // An entry or exit changes "Expected today" and the gate's counts straight away
  const refreshGateLists = () => {
    queryClient.invalidateQueries({ queryKey: ['expectedToday'] });
    queryClient.invalidateQueries({ queryKey: ['activeVisitors'] });
    queryClient.invalidateQueries({ queryKey: ['visitorStats'] });
  };
  const [mode, setMode] = useState<'entry' | 'exit'>('entry');
  const [lookupQuery, setLookupQuery] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [foundVisitor, setFoundVisitor] = useState<VisitorData | null>(null);
  const [showForm, setShowForm] = useState(false);

  // NEW: ID capture state for found visitors without ID
  const [captureIdNumber, setCaptureIdNumber] = useState('');
  const [captureIdType, setCaptureIdType] = useState<string>('');

  // Form state
  const [formData, setFormData] = useState<VisitorData>({
    firstName: '',
    lastName: '',
    idNumber: '',
    idType: 'national_id',
    phoneNumber: '',
    email: '',
    company: '',
    purposeOfVisit: '',
    personToVisit: '',
    visitType: 'personal',
    hasVehicle: false,
    vehicleRegistration: '',
    vehicleMake: '',
    vehicleModel: '',
    vehicleColor: '',
    parkingSlot: '',
  });

  const [lastResult, setLastResult] = useState<{
    success: boolean;
    message: string;
    visitorName?: string;
    time?: string;
  } | null>(null);

  // Quick lookup for returning visitors
  const handleQuickLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;

    setIsLookingUp(true);

    // Normalize phone number if it looks like a phone number (starts with +, 0, or is all digits)
    let searchQuery = lookupQuery.trim();
    if (/^[\d\s\-().\+]+$/.test(lookupQuery)) {
      // Looks like a phone number - normalize it
      try {
        searchQuery = normalizePhoneNumber(lookupQuery.trim(), DEFAULT_COUNTRY_CODE);
      } catch {
        // Not a phone number we can normalise (e.g. a name or ID); search as typed
      }
    }

    try {
      const profile = await lookupVisitorByIdOrPhone(searchQuery);


      if (profile) {
        // Visitor found - parse name and populate data
        const nameParts = profile.visitorFullName.split(' ');
        const firstName = nameParts[0] || '';
        const lastName = nameParts.slice(1).join(' ') || '';

        setFoundVisitor({
          id: profile.currentVisitorLogId,
          firstName,
          lastName,
          idNumber: profile.visitorIdNumber || '',
          phoneNumber: profile.visitorPhoneNumber,
          email: profile.visitorEmail,
          company: profile.visitorOrganization,
          purposeOfVisit: profile.lastPurpose,
          personToVisit: '',
          visitType: profile.visitorOrganization ? undefined : 'personal', // If org exists, ask
          visitorAccountId: profile.visitorAccountId, // Store visitor account ID for ID verification
          bookedVisit: bookedVisitOf(profile),
          firstVisit: !profile.currentVisitorLogId && (profile as { totalVisits?: number }).totalVisits === 0,
        });

        // Reset ID capture fields
        setCaptureIdNumber('');
        setCaptureIdType('');

        setShowForm(false);
      } else {
        // No visitor found, show new registration form
        setFoundVisitor(null);
        setShowForm(true);
        setFormData(prev => ({
          ...prev,
          idNumber: lookupQuery.length > 5 ? lookupQuery : '',
          phoneNumber: lookupQuery.startsWith('+') || lookupQuery.startsWith('0') ? lookupQuery : '',
        }));
      }
    } catch (error: any) {
      // On error, show new registration form
      setFoundVisitor(null);
      setShowForm(true);
      setFormData(prev => ({
        ...prev,
        idNumber: lookupQuery.length > 5 ? lookupQuery : '',
        phoneNumber: lookupQuery.startsWith('+') || lookupQuery.startsWith('0') ? lookupQuery : '',
      }));

      setLastResult({
        success: false,
        message: gateErrorMessage(error, 'Failed to lookup visitor'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 5000);
    } finally {
      setIsLookingUp(false);
    }
  };

  // Process entry/exit for found visitor
  const handleQuickProcess = async () => {
    if (!foundVisitor) return;
    // The booking the check-in was admitted under, to say where they were sent
    let admittedTo: BookedVisit | null = null;
    let idNotSaved = false;

    // Validate ID if visitor doesn't have one on file
    if (!foundVisitor.idNumber && mode === 'entry') {
      if (!captureIdNumber || !captureIdType) {
        setLastResult({
          success: false,
          message: 'Please enter ID number and select ID type before checking in',
          time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
        });
        setTimeout(() => setLastResult(null), 3000);
        return;
      }
    }

    // Validate visit type if organization staff
    if (foundVisitor.company && !foundVisitor.visitType && mode === 'entry') {
      setLastResult({
        success: false,
        message: 'Please select visit type (Personal or Official)',
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 3000);
      return;
    }

    try {
      if (mode === 'entry') {
        // Check in returning visitor
        const vehicleInfo: VehicleInfo | undefined = foundVisitor.hasVehicle && foundVisitor.vehicleRegistration
            ? {
              vehicleRegistration: foundVisitor.vehicleRegistration,
              vehicleMake: foundVisitor.vehicleMake,
              vehicleModel: foundVisitor.vehicleModel,
              vehicleColor: foundVisitor.vehicleColor,
              parkingSlot: foundVisitor.parkingSlot,
            }
            : undefined;

        const checkedIn: unknown = await checkInReturningVisitor({
          visitorIdentifier: foundVisitor.idNumber || foundVisitor.phoneNumber,
          purposeOfVisit: foundVisitor.purposeOfVisit,
          personToVisit: foundVisitor.personToVisit,
          vehicleInfo,
        });
        admittedTo = bookedVisitOf(checkedIn);

        // If visitor doesn't have ID on file and security staff captured it, verify and save it
        if (captureIdNumber && captureIdType && foundVisitor.visitorAccountId) {
          try {
            await verifyVisitorIdAtGate(
                foundVisitor.visitorAccountId,
                captureIdNumber,
                captureIdType,
                `ID verified at gate during check-in by security staff`
            );
          } catch {
            // The visitor is already in, so check-in stands; but the guard is told the ID
            // wasn't saved, rather than believing it was.
            idNotSaved = true;
          }
        }
      } else {
        // Check out visitor - need visitor log ID
        if (!foundVisitor.id) {
          throw new Error('Visitor log ID is required for check-out');
        }
        await checkOutVisitor({
          visitorLogId: foundVisitor.id,
        });
      }

      setLastResult({
        success: true,
        message:
            mode === 'exit'
                ? 'Exit recorded successfully'
                : admittedTo?.state === 'cleared'
                    ? `Booked visit — entry recorded, sent to ${admittedTo.departmentName ?? admittedTo.hostName ?? 'reception'}`
                    : 'Entry recorded successfully',
        ...(idNotSaved ? { message: 'Entry recorded, but the ID number wasn’t saved. Ask the visitor for it again next time.' } : {}),
        visitorName: `${foundVisitor.firstName} ${foundVisitor.lastName}`,
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });

      // Reset
      setFoundVisitor(null);
      setLookupQuery('');
      setCaptureIdNumber('');
      setCaptureIdType('');
      refreshGateLists();
      onEntrySuccess?.();

      setTimeout(() => setLastResult(null), 3000);
    } catch (error: any) {
      setLastResult({
        success: false,
        message: gateErrorMessage(error, 'Operation failed'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 5000);
    }
  };

  // Submit new visitor registration
  const handleNewVisitorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate required fields
    if (!formData.firstName || !formData.lastName || !formData.idNumber || !formData.phoneNumber) {
      setLastResult({
        success: false,
        message: 'Please fill in all required fields',
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 3000);
      return;
    }

    // Validate vehicle info if has vehicle
    if (formData.hasVehicle && !formData.vehicleRegistration) {
      setLastResult({
        success: false,
        message: 'Vehicle registration is required when vehicle checkbox is selected',
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 3000);
      return;
    }

    // Normalize phone number before submission
    let normalizedPhone = formData.phoneNumber;
    try {
      normalizedPhone = normalizePhoneNumber(formData.phoneNumber, DEFAULT_COUNTRY_CODE);
    } catch (error: any) {
      setLastResult({
        success: false,
        message: `Invalid phone number: ${error.message}`,
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 3000);
      return;
    }

    try {
      const vehicleInfo: VehicleInfo | undefined = formData.hasVehicle && formData.vehicleRegistration
          ? {
            vehicleRegistration: formData.vehicleRegistration,
            vehicleMake: formData.vehicleMake,
            vehicleModel: formData.vehicleModel,
            vehicleColor: formData.vehicleColor,
            parkingSlot: formData.parkingSlot,
          }
          : undefined;

      const registered: unknown = await registerWalkInVisitor({
        firstName: formData.firstName,
        lastName: formData.lastName,
        idNumber: formData.idNumber,
        phoneNumber: normalizedPhone, // Use normalized phone number
        email: formData.email,
        company: formData.company,
        purposeOfVisit: formData.purposeOfVisit,
        personToVisit: formData.personToVisit,
        vehicleInfo,
      });

      // A guest somebody booked in, arriving for the first time
      const booked = bookedVisitOf(registered);
      setLastResult({
        success: true,
        message:
            booked?.state === 'cleared'
                ? `Booked guest registered — sent to ${booked.departmentName ?? booked.hostName ?? 'reception'}`
                : 'Visitor registered and checked in successfully',
        visitorName: `${formData.firstName} ${formData.lastName}`,
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });

      // Reset form
      setFormData({
        firstName: '',
        lastName: '',
        idNumber: '',
        idType: 'national_id',
        phoneNumber: '',
        email: '',
        company: '',
        purposeOfVisit: '',
        personToVisit: '',
        visitType: 'personal',
        hasVehicle: false,
        vehicleRegistration: '',
        vehicleMake: '',
        vehicleModel: '',
        vehicleColor: '',
        parkingSlot: '',
      });
      setShowForm(false);
      setLookupQuery('');
      refreshGateLists();
      onEntrySuccess?.();

      setTimeout(() => setLastResult(null), 3000);
    } catch (error: any) {
      setLastResult({
        success: false,
        message: gateErrorMessage(error, 'Registration failed'),
        time: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      });
      setTimeout(() => setLastResult(null), 5000);
    }
  };

  return (
      <div className="space-y-6">
        {/* Mode Toggle */}
        <div className="flex gap-2">
          <button
              onClick={() => {
                setMode('entry');
                setFoundVisitor(null);
                setShowForm(false);
              }}
              className={`flex-1 rounded-lg border px-6 py-4 text-sm font-medium transition-all ${
                  mode === 'entry'
                      ? 'border-success/40 bg-success-soft text-success'
                      : 'border-line bg-canvas text-ink-muted hover:bg-line-soft hover:text-ink'
              }`}
          >
            <div className="flex items-center justify-center gap-2">
              <ArrowDownToLine className="h-5 w-5" />
              <span>Entry</span>
            </div>
          </button>
          <button
              onClick={() => {
                setMode('exit');
                setFoundVisitor(null);
                setShowForm(false);
              }}
              className={`flex-1 rounded-lg border px-6 py-4 text-sm font-medium transition-all ${
                  mode === 'exit'
                      ? 'border-primary/40 bg-primary-soft text-primary'
                      : 'border-line bg-canvas text-ink-muted hover:bg-line-soft hover:text-ink'
              }`}
          >
            <div className="flex items-center justify-center gap-2">
              <ArrowUpFromLine className="h-5 w-5" />
              <span>Exit</span>
            </div>
          </button>
        </div>

        {/* Result Notification */}
        {lastResult && (
            <div
                className={`rounded-lg border p-4 ${
                    lastResult.success
                        ? 'border-success/40 bg-success-soft'
                        : 'border-danger/40 bg-danger-soft'
                }`}
            >
              <div className="flex items-start gap-3">
                {lastResult.success ? (
                    <Check className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />
                ) : (
                    <AlertCircle className="h-5 w-5 text-danger flex-shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <p
                      className={`font-medium ${
                          lastResult.success ? 'text-success' : 'text-danger'
                      }`}
                  >
                    {lastResult.message}
                  </p>
                  {lastResult.visitorName && (
                      <p className="mt-1 text-sm text-ink">
                        Visitor: {lastResult.visitorName}
                      </p>
                  )}
                  {lastResult.time && (
                      <p className="mt-1 text-xs text-ink-muted">Time: {lastResult.time}</p>
                  )}
                </div>
                <button
                    onClick={() => setLastResult(null)}
                    className="text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
        )}

        {/* Quick Lookup Form */}
        {!foundVisitor && !showForm && (
            <form onSubmit={handleQuickLookup} className="space-y-4">
              <div className="rounded-xl border border-line bg-canvas p-6">
                <div className="text-center space-y-4">
                  <div className="mx-auto w-20 h-20 rounded-xl bg-primary-soft flex items-center justify-center">
                    <Search className="h-10 w-10 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-ink">
                      {mode === 'entry' ? 'Check In Visitor' : 'Check Out Visitor'}
                    </h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      Enter ID number or phone number to lookup visitor
                    </p>
                  </div>

                  <input
                      type="text"
                      value={lookupQuery}
                      onChange={(e) => setLookupQuery(e.target.value)}
                      className="w-full rounded-lg border border-line bg-canvas px-4 py-3 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="ID Number or Phone Number..."
                      disabled={isLookingUp}
                      autoFocus
                  />

                  {isLookingUp && (
                      <div className="flex items-center justify-center gap-2 text-primary">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span className="text-sm">Searching...</span>
                      </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                    type="submit"
                    disabled={!lookupQuery || isLookingUp}
                    className="rounded-lg bg-primary hover:bg-primary-hover px-6 py-3 font-medium text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center justify-center gap-2">
                    <Search className="h-4 w-4" />
                    <span>Search</span>
                  </div>
                </button>
                <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="rounded-lg border border-line bg-canvas hover:bg-line-soft px-6 py-3 font-medium text-ink transition-all"
                >
                  <div className="flex items-center justify-center gap-2">
                    <UserPlus className="h-4 w-4" />
                    <span>New Visitor</span>
                  </div>
                </button>
              </div>
            </form>
        )}

        {/* Found Visitor Details */}
        {foundVisitor && !showForm && (
            <div className="space-y-4">
              <div className="rounded-xl border border-success/40 bg-canvas p-6">
                <div className="text-center space-y-4">
                  <div className="mx-auto w-20 h-20 rounded-full bg-success-soft flex items-center justify-center">
                    <Check className="h-10 w-10 text-success" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-ink">
                      {foundVisitor.firstVisit ? 'Booked guest — first visit' : 'Visitor Found'}
                    </h3>
                    <p className="text-xl font-bold text-success mt-2">
                      {foundVisitor.firstName} {foundVisitor.lastName}
                    </p>
                  </div>

                  {mode === 'entry' && foundVisitor.bookedVisit && (
                      <div className="text-left">
                        <BookedVisitCard visit={foundVisitor.bookedVisit} />
                      </div>
                  )}

                  {/* Visitor Details Grid */}
                  <div className="grid grid-cols-2 gap-3 text-left mt-4">
                    {/* ID Number - Show or Capture */}
                    {foundVisitor.idNumber ? (
                        <div className="col-span-2 rounded-lg border border-success/40 bg-success-soft p-3">
                          <div className="flex items-center gap-2 mb-1">
                            <Shield className="h-4 w-4 text-success" />
                            <p className="text-xs text-success">ID Verified</p>
                          </div>
                          <p className="text-sm text-ink font-medium">
                            ****{foundVisitor.idNumber.slice(-4)}
                          </p>
                        </div>
                    ) : mode === 'entry' && (
                        <div className="col-span-2 rounded-lg border border-accent/40 bg-accent-soft p-4">
                          <div className="flex items-center gap-2 mb-3">
                            <IdCard className="h-4 w-4 text-accent-text" />
                            <p className="text-xs text-accent-text font-medium">ID Verification Required</p>
                          </div>
                          <div className="space-y-3">
                            <div>
                              <label className="block text-xs text-ink-muted mb-1">
                                ID/Passport Number <span className="text-danger">*</span>
                              </label>
                              <input
                                  type="text"
                                  value={captureIdNumber}
                                  onChange={(e) => setCaptureIdNumber(e.target.value)}
                                  className="w-full rounded-lg border border-accent/40 bg-canvas px-3 py-2 text-ink text-sm placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                                  placeholder="Enter ID number from physical document"
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-ink-muted mb-1">
                                ID Type <span className="text-danger">*</span>
                              </label>
                              <select
                                  value={captureIdType}
                                  onChange={(e) => setCaptureIdType(e.target.value)}
                                  className="w-full rounded-lg border border-accent/40 bg-canvas px-3 py-2 text-ink text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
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
                        </div>
                    )}

                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-xs text-ink-muted">Phone</p>
                      <p className="text-sm text-ink font-medium mt-1">
                        {formatPhoneForDisplay(foundVisitor.phoneNumber, DEFAULT_COUNTRY_CODE, true)}
                      </p>
                    </div>

                    {foundVisitor.email && (
                        <div className="rounded-lg border border-line bg-canvas p-3">
                          <p className="text-xs text-ink-muted">Email</p>
                          <p className="text-sm text-ink font-medium mt-1">{foundVisitor.email}</p>
                        </div>
                    )}

                    {/* Organization Staff - Visit Type Selector */}
                    {foundVisitor.company && mode === 'entry' && (
                        <div className="col-span-2 rounded-lg border border-primary/40 bg-primary-soft p-4">
                          <div className="flex items-center gap-2 mb-3">
                            <Shield className="h-4 w-4 text-primary" />
                            <div>
                              <p className="text-xs text-primary font-medium">Organization Staff</p>
                              <p className="text-xs text-ink-muted">{foundVisitor.company}</p>
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs text-ink-muted mb-2">
                              Visit Type <span className="text-danger">*</span>
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                  type="button"
                                  onClick={() => setFoundVisitor({ ...foundVisitor, visitType: 'official' })}
                                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-all ${
                                      foundVisitor.visitType === 'official'
                                          ? 'border-primary bg-primary-soft text-primary'
                                          : 'border-line bg-canvas text-ink-muted hover:bg-line-soft'
                                  }`}
                              >
                                Official
                              </button>
                              <button
                                  type="button"
                                  onClick={() => setFoundVisitor({ ...foundVisitor, visitType: 'personal' })}
                                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-all ${
                                      foundVisitor.visitType === 'personal'
                                          ? 'border-success bg-success-soft text-success'
                                          : 'border-line bg-canvas text-ink-muted hover:bg-line-soft'
                                  }`}
                              >
                                Personal
                              </button>
                            </div>
                            <p className="text-xs text-ink-faint mt-2">
                              {foundVisitor.visitType === 'official'
                                  ? '📋 Official: Pre-authorized visit on behalf of organization'
                                  : '🏠 Personal: Private visit, not representing organization'}
                            </p>
                          </div>
                        </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-3">
                <button
                    onClick={handleQuickProcess}
                    className={`rounded-lg px-6 py-4 font-medium text-ink transition-all ${
                        mode === 'entry'
                            ? 'bg-success hover:opacity-90'
                            : 'bg-primary hover:bg-primary-hover'
                    }`}
                >
                  {mode === 'entry' ? 'Check In' : 'Check Out'}
                </button>
                <button
                    onClick={() => {
                      setFoundVisitor(null);
                      setLookupQuery('');
                      setCaptureIdNumber('');
                      setCaptureIdType('');
                    }}
                    className="rounded-lg border border-line bg-canvas hover:bg-line-soft px-6 py-4 font-medium text-ink transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
        )}

        {/* New Visitor Registration Form - SAME AS BEFORE (lines 493-732) */}
        {showForm && (
            <form onSubmit={handleNewVisitorSubmit} className="space-y-4">
              <div className="rounded-xl border border-line bg-canvas p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-ink">New Visitor Registration</h3>
                  <button
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        setFormData({
                          firstName: '',
                          lastName: '',
                          idNumber: '',
                          idType: 'national_id',
                          phoneNumber: '',
                          email: '',
                          company: '',
                          purposeOfVisit: '',
                          personToVisit: '',
                          visitType: 'personal',
                          hasVehicle: false,
                          vehicleRegistration: '',
                          vehicleMake: '',
                          vehicleModel: '',
                          vehicleColor: '',
                          parkingSlot: '',
                        });
                      }}
                      className="text-ink-muted hover:text-ink"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* First Name */}
                  <div>
                    <label className="block text-sm text-ink-muted mb-2">
                      First Name <span className="text-danger">*</span>
                    </label>
                    <input
                        type="text"
                        value={formData.firstName}
                        onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="John"
                        required
                    />
                  </div>

                  {/* Last Name */}
                  <div>
                    <label className="block text-sm text-ink-muted mb-2">
                      Last Name <span className="text-danger">*</span>
                    </label>
                    <input
                        type="text"
                        value={formData.lastName}
                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="Doe"
                        required
                    />
                  </div>

                  {/* ID Number */}
                  <div>
                    <label className="block text-sm text-ink-muted mb-2">
                      ID Number <span className="text-danger">*</span>
                    </label>
                    <input
                        type="text"
                        value={formData.idNumber}
                        onChange={(e) => setFormData({ ...formData, idNumber: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="12345678"
                        required
                    />
                  </div>

                  {/* Phone Number */}
                  <div>
                    <label className="block text-sm text-ink-muted mb-2">
                      Phone Number <span className="text-danger">*</span>
                    </label>
                    <input
                        type="tel"
                        value={formData.phoneNumber}
                        onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="+254712345678"
                        required
                    />
                  </div>

                  {/* Email */}
                  <div className="col-span-2">
                    <label className="block text-sm text-ink-muted mb-2">Email</label>
                    <input
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="john.doe@example.com"
                    />
                  </div>

                  {/* Company */}
                  <div className="col-span-2">
                    <label className="block text-sm text-ink-muted mb-2">Company/Organization</label>
                    <input
                        type="text"
                        value={formData.company}
                        onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="Tech Corp"
                    />
                  </div>

                  {/* Purpose of Visit */}
                  <div className="col-span-2">
                    <label className="block text-sm text-ink-muted mb-2">Purpose of Visit</label>
                    <input
                        type="text"
                        value={formData.purposeOfVisit}
                        onChange={(e) => setFormData({ ...formData, purposeOfVisit: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="Meeting, Interview, Delivery, etc."
                    />
                  </div>

                  {/* Person to Visit */}
                  <div className="col-span-2">
                    <label className="block text-sm text-ink-muted mb-2">Person to Visit</label>
                    <input
                        type="text"
                        value={formData.personToVisit}
                        onChange={(e) => setFormData({ ...formData, personToVisit: e.target.value })}
                        className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                        placeholder="Jane Smith, HR Department"
                    />
                  </div>
                </div>
              </div>

              {/* Vehicle Information Section */}
              <div className="rounded-xl border border-line bg-canvas p-6">
                <div className="flex items-center gap-3 mb-4">
                  <Car className="h-5 w-5 text-primary" />
                  <h4 className="text-sm font-semibold text-ink">Vehicle Information</h4>
                </div>

                {/* Has Vehicle Checkbox */}
                <div className="mb-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={formData.hasVehicle}
                        onChange={(e) => setFormData({ ...formData, hasVehicle: e.target.checked })}
                        className="w-4 h-4 rounded border-line bg-canvas text-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <span className="text-sm text-ink">Visitor arrived with a vehicle</span>
                  </label>
                </div>

                {formData.hasVehicle && (
                    <div className="grid grid-cols-2 gap-4 mt-4">
                      {/* Vehicle Registration */}
                      <div className="col-span-2">
                        <label className="block text-sm text-ink-muted mb-2">
                          Vehicle Registration <span className="text-danger">*</span>
                        </label>
                        <input
                            type="text"
                            value={formData.vehicleRegistration}
                            onChange={(e) => setFormData({ ...formData, vehicleRegistration: e.target.value })}
                            className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                            placeholder="KXX 123Y"
                            required={formData.hasVehicle}
                        />
                      </div>

                      {/* Vehicle Make */}
                      <div>
                        <label className="block text-sm text-ink-muted mb-2">Make</label>
                        <input
                            type="text"
                            value={formData.vehicleMake}
                            onChange={(e) => setFormData({ ...formData, vehicleMake: e.target.value })}
                            className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                            placeholder="Toyota"
                        />
                      </div>

                      {/* Vehicle Model */}
                      <div>
                        <label className="block text-sm text-ink-muted mb-2">Model</label>
                        <input
                            type="text"
                            value={formData.vehicleModel}
                            onChange={(e) => setFormData({ ...formData, vehicleModel: e.target.value })}
                            className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                            placeholder="Camry"
                        />
                      </div>

                      {/* Vehicle Color */}
                      <div>
                        <label className="block text-sm text-ink-muted mb-2">Color</label>
                        <input
                            type="text"
                            value={formData.vehicleColor}
                            onChange={(e) => setFormData({ ...formData, vehicleColor: e.target.value })}
                            className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                            placeholder="Silver"
                        />
                      </div>

                      {/* Parking Slot */}
                      <div>
                        <label className="block text-sm text-ink-muted mb-2">Parking Slot</label>
                        <input
                            type="text"
                            value={formData.parkingSlot}
                            onChange={(e) => setFormData({ ...formData, parkingSlot: e.target.value })}
                            className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
                            placeholder="A12"
                        />
                      </div>
                    </div>
                )}
              </div>

              <button
                  type="submit"
                  className="w-full rounded-lg bg-success hover:opacity-90 px-6 py-4 font-medium text-white transition-all"
              >
                Register & Check In
              </button>
            </form>
        )}

        {/* Instructions */}
        <div className="rounded-lg border border-line bg-canvas p-4">
          <h4 className="text-sm font-medium text-ink mb-2">Instructions:</h4>
          <ul className="text-sm text-ink-muted space-y-1">
            <li>• Search by ID or phone for returning visitors, and for guests somebody booked in</li>
            <li>• If visitor has no ID on file, capture it during check-in</li>
            <li>• Organization staff: Select "Official" for work visits, "Personal" for private visits</li>
            <li>• Register new visitors with complete details</li>
            <li>• Include vehicle information if visitor arrives with car</li>
            <li>• Verify physical ID document before check-in</li>
          </ul>
        </div>
      </div>
  );
}