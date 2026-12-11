import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { X, AlertTriangle, Check } from 'lucide-react';

// Types
type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

interface ReportIncidentInput {
  incidentType: string;
  severity: IncidentSeverity;
  description: string;
  location: string;
  incidentTime?: string;
}

interface ReportIncidentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

// API function
async function reportIncident(input: ReportIncidentInput) {
  const mutation = `
    mutation ReportIncident($input: ReportIncidentInput!) {
      reportIncident(input: $input) {
        id
        incidentType
        severity
        description
        location
        reportedByStaffId
        incidentTime
        alertSent
        createdAt
      }
    }
  `;

  const { graphql } = await import('@/lib/graphql');

  // Convert severity to uppercase for GraphQL enum
  const apiInput = {
    ...input,
    severity: input.severity.toUpperCase(),
  };

  const data = await graphql<{ reportIncident: any }>(mutation, { input: apiInput });
  return data.reportIncident;
}

export default function ReportIncidentModal({
  isOpen,
  onClose,
  onSuccess,
}: ReportIncidentModalProps) {
  const [incidentType, setIncidentType] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('medium');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);

  const reportMutation = useMutation({
    mutationFn: reportIncident,
    onSuccess: (data) => {
      setShowSuccess(true);
      setTimeout(() => {
        setShowSuccess(false);
        onClose();
        onSuccess?.();
        // Reset form
        setIncidentType('');
        setSeverity('medium');
        setDescription('');
        setLocation('');
      }, 2000);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    reportMutation.mutate({
      incidentType,
      severity,
      description,
      location,
    });
  };

  if (!isOpen) return null;

  const severityColors = {
    low: 'bg-primary-soft border-primary/40 text-primary',
    medium: 'bg-accent-soft border-accent/40 text-accent-text',
    high: 'bg-accent-soft border-accent/40 text-accent-text',
    critical: 'bg-danger-soft border-danger/40 text-danger',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-xl border border-line bg-surface p-6 shadow-2xl">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-danger-soft p-2">
              <AlertTriangle className="h-6 w-6 text-danger" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-ink">Report Security Incident</h2>
              <p className="text-sm text-ink-muted">Document security concerns or incidents</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-line-soft hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Success Message */}
        {showSuccess && (
          <div className="mb-4 rounded-lg border border-success/40 bg-success-soft p-4">
            <div className="flex items-center gap-3">
              <Check className="h-5 w-5 text-success" />
              <div>
                <p className="font-medium text-success">Incident Reported Successfully</p>
                <p className="text-sm text-success">
                  {severity === 'critical' && 'Security managers have been alerted.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Error Message */}
        {reportMutation.error && (
          <div className="mb-4 rounded-lg border border-danger/40 bg-danger-soft p-4">
            <p className="text-sm text-danger">
              {reportMutation.error instanceof Error
                ? reportMutation.error.message
                : 'Failed to report incident'}
            </p>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Incident Type */}
          <div>
            <label className="mb-2 block text-sm font-medium text-ink">
              Incident Type <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              value={incidentType}
              onChange={(e) => setIncidentType(e.target.value)}
              placeholder="e.g., Suspicious Activity, Unauthorized Entry, Safety Hazard"
              className="w-full rounded-lg border border-line bg-canvas px-4 py-3 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              required
            />
          </div>

          {/* Severity */}
          <div>
            <label className="mb-2 block text-sm font-medium text-ink">
              Severity <span className="text-danger">*</span>
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['low', 'medium', 'high', 'critical'] as IncidentSeverity[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSeverity(level)}
                  className={`rounded-lg border px-4 py-3 text-sm font-medium transition-all ${
                    severity === level
                      ? severityColors[level]
                      : 'border-line bg-canvas text-ink-muted hover:bg-line-soft'
                  }`}
                >
                  {level.charAt(0).toUpperCase() + level.slice(1)}
                </button>
              ))}
            </div>
            {severity === 'critical' && (
              <p className="mt-2 text-xs text-danger">
                Critical incidents will automatically alert security managers
              </p>
            )}
          </div>

          {/* Location */}
          <div>
            <label className="mb-2 block text-sm font-medium text-ink">
              Location <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Main Gate, Parking Area, Building A"
              className="w-full rounded-lg border border-line bg-canvas px-4 py-3 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="mb-2 block text-sm font-medium text-ink">
              Description <span className="text-danger">*</span>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide detailed information about the incident..."
              rows={4}
              className="w-full rounded-lg border border-line bg-canvas px-4 py-3 text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              required
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-line bg-canvas px-6 py-3 font-medium text-ink transition-colors hover:bg-line-soft"
              disabled={reportMutation.isPending}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reportMutation.isPending || !incidentType || !description || !location}
              className="flex-1 rounded-lg bg-danger px-6 py-3 font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {reportMutation.isPending ? 'Reporting...' : 'Report Incident'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
