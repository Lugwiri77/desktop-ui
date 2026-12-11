import { useQuery } from '@tanstack/react-query';
import { Clock, ArrowDownToLine, ArrowUpFromLine, User } from 'lucide-react';
import { graphql } from '@/lib/graphql';

// Types
interface VisitorActivity {
  id: string;
  visitorName: string;
  maskedPhone: string;
  purpose: string;
  gateLocation: string;
  entryTime: string;
  exitTime?: string;
  hostName?: string;
}

interface RecentActivityProps {
  gateLocation?: string;
  limit?: number;
}

// API function
async function fetchRecentActivity(gateLocation?: string, limit?: number) {
  const query = `
    query RecentVisitorActivity($gateLocation: GateLocation, $limit: Int) {
      recentVisitorActivity(gateLocation: $gateLocation, limit: $limit) {
        id
        visitorName
        maskedPhone
        purpose
        gateLocation
        entryTime
        exitTime
        hostName
      }
    }
  `;

  const data = await graphql<{ recentVisitorActivity: VisitorActivity[] }>(
    query,
    { gateLocation, limit }
  );
  return data.recentVisitorActivity;
}

export default function RecentActivity({ gateLocation, limit = 20 }: RecentActivityProps) {
  const { data: activities, isLoading, error, refetch } = useQuery({
    queryKey: ['recentActivity', gateLocation, limit],
    queryFn: () => fetchRecentActivity(gateLocation, limit),
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const isToday = date.toDateString() === today.toDateString();
    if (isToday) return 'Today';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  if (isLoading) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6">
        <div className="flex items-center gap-3 mb-4">
          <Clock className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold text-ink">Recent Activity</h3>
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse rounded-lg border border-line bg-canvas p-4">
              <div className="h-4 w-3/4 rounded bg-canvas mb-2" />
              <div className="h-3 w-1/2 rounded bg-canvas" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6">
        <div className="flex items-center gap-3 mb-4">
          <Clock className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold text-ink">Recent Activity</h3>
        </div>
        <div className="rounded-lg border border-danger/40 bg-danger-soft p-4">
          <p className="text-sm text-danger">
            {error instanceof Error ? error.message : 'Failed to load activity'}
          </p>
          <button onClick={() => refetch()} className="mt-2 text-sm text-danger-text underline hover:text-danger-text">
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line p-4">
        <div className="flex items-center gap-3">
          <Clock className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold text-ink">Recent Activity</h3>
        </div>
        <button onClick={() => refetch()} className="text-sm text-ink-muted hover:text-ink transition-colors">
          Refresh
        </button>
      </div>
      <div className="max-h-[600px] overflow-y-auto">
        {!activities || activities.length === 0 ? (
          <div className="p-8 text-center">
            <Clock className="mx-auto h-12 w-12 text-ink-faint mb-3" />
            <p className="text-ink-muted">No recent activity</p>
            <p className="text-sm text-ink-faint mt-1">Visitor entries and exits will appear here</p>
          </div>
        ) : (
          <div className="divide-y divide-line-soft">
            {activities.map((activity) => {
              const isCheckOut = !!activity.exitTime;
              return (
                <div key={activity.id} className="p-4 transition-colors hover:bg-line-soft">
                  <div className="flex items-start gap-3">
                    <div className={`rounded-lg p-2 ${isCheckOut ? 'bg-primary-soft' : 'bg-success-soft'}`}>
                      {isCheckOut ? (
                        <ArrowUpFromLine className="h-4 w-4 text-primary" />
                      ) : (
                        <ArrowDownToLine className="h-4 w-4 text-success" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-ink truncate">{activity.visitorName}</p>
                          <p className="text-sm text-ink-muted">{activity.maskedPhone}</p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-sm font-medium text-ink">
                            {formatTime(isCheckOut ? activity.exitTime! : activity.entryTime)}
                          </p>
                          <p className="text-xs text-ink-faint">
                            {formatDate(isCheckOut ? activity.exitTime! : activity.entryTime)}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-full px-2 py-1 ${isCheckOut ? 'bg-primary-soft text-primary' : 'bg-success-soft text-success'}`}>
                          {isCheckOut ? 'Check-out' : 'Check-in'}
                        </span>
                        <span className="rounded-full bg-canvas px-2 py-1 text-ink-muted">
                          {activity.gateLocation.replace('_', ' ')}
                        </span>
                        {activity.purpose && <span className="truncate text-ink-faint">{activity.purpose}</span>}
                      </div>
                      {activity.hostName && (
                        <div className="mt-2 flex items-center gap-1 text-xs text-ink-faint">
                          <User className="h-3 w-3" />
                          <span>Host: {activity.hostName}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
