import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  LayoutGrid,
  List,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
} from 'lucide-react';
import { EVENT_LABELS } from '@examguard/config';
import type { IncidentReviewStatus, ProctoringEventType } from '@examguard/types';
import {
  AlertBanner,
  Button,
  Card,
  Drawer,
  Input,
  Select,
  StatusBadge,
} from '@examguard/ui';
import { useSocket } from '../../context/SocketContext';
import { API_BASE_URL, apiFetch, getStoredTokens } from '../../lib/api';

interface CommandCentrePayload {
  stats: {
    activeExamsCount: number;
    connectedCandidates: number;
    completedSessions: number;
    disconnectedCandidates: number;
    pendingIncidentReviews: number;
    activeInvigilators: number;
    onlineDevices: number;
  };
  sessions: Array<{
    _id: string;
    status: string;
    connectionOnline: boolean;
    cameraActive: boolean;
    microphoneActive: boolean;
    lastHeartbeatAt?: string;
    candidateId: { _id: string; fullName: string; email: string; candidateCode?: string };
    examId: { _id: string; title: string; subject: string; durationMinutes: number };
    answers?: Record<string, unknown>;
  }>;
  recentEvents: Array<{
    eventId: string;
    sessionId: string;
    eventType: ProctoringEventType;
    startTimestamp: string;
    durationMs: number;
    confidence: number;
    severity: string;
    priorityScore: number;
    reviewStatus: IncidentReviewStatus;
    evidenceRefs: string[];
    reviewerNotes?: string;
    candidateId?: { fullName: string; candidateCode?: string };
    examId?: { title: string };
  }>;
}

export const CommandCentrePage: React.FC = () => {
  const socket = useSocket();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [warnText, setWarnText] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const ccQ = useQuery({
    queryKey: ['command-centre'],
    queryFn: () => apiFetch<CommandCentrePayload>('/monitoring/command-centre'),
    refetchInterval: 10000,
  });

  useEffect(() => {
    if (!socket) return;
    const onAlert = () => {
      void queryClient.invalidateQueries({ queryKey: ['command-centre'] });
    };
    socket.on('monitoring:alert', onAlert);
    return () => {
      socket.off('monitoring:alert', onAlert);
    };
  }, [socket, queryClient]);

  const filteredEvents = (ccQ.data?.recentEvents ?? []).filter((ev) =>
    statusFilter ? ev.reviewStatus === statusFilter : true,
  );

  const selectedSession = ccQ.data?.sessions.find((s) => s._id === selectedSessionId) ?? null;
  const selectedSessionEvents = (ccQ.data?.recentEvents ?? []).filter(
    (e) => e.sessionId === selectedSessionId,
  );

  const sendMessage = async (kind: 'WARNING' | 'TECH_CHECK') => {
    if (!selectedSessionId || !warnText.trim()) return;
    await apiFetch(`/monitoring/sessions/${selectedSessionId}/message`, {
      method: 'POST',
      body: JSON.stringify({ kind, message: warnText.trim() }),
    });
    setActionMsg(`${kind === 'WARNING' ? 'Calm warning' : 'Technical check'} sent to candidate.`);
    setWarnText('');
  };

  const controlSession = async (action: 'PAUSE' | 'RESUME' | 'ADD_TIME', extraMinutes?: number) => {
    if (!selectedSessionId) return;
    await apiFetch(`/sessions/${selectedSessionId}/control`, {
      method: 'POST',
      body: JSON.stringify({
        action,
        extraMinutes,
        reason: `Invigilator triggered ${action} from Command Centre`,
      }),
    });
    setActionMsg(`Session action ${action} executed and audit-logged.`);
    void queryClient.invalidateQueries({ queryKey: ['command-centre'] });
  };

  const reviewIncident = async (eventId: string, reviewStatus: IncidentReviewStatus) => {
    await apiFetch(`/monitoring/events/${eventId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({
        reviewStatus,
        notes: reviewNotes || `Marked as ${reviewStatus}`,
        reason: 'Human review via Command Centre',
      }),
    });
    setActionMsg(`Incident ${eventId} marked ${reviewStatus}.`);
    setReviewNotes('');
    void queryClient.invalidateQueries({ queryKey: ['command-centre'] });
  };

  const downloadReport = (format: 'pdf' | 'csv' | 'xlsx') => {
    if (!selectedSessionId) return;
    const { accessToken } = getStoredTokens();
    fetch(`${API_BASE_URL}/reports/session/${selectedSessionId}?format=${format}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `examguard-report-${selectedSessionId}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => {});
  };

  const stats = ccQ.data?.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Live Invigilator Command Centre</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Real-time candidate monitoring, priority-ranked incident review, and audited interventions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={viewMode === 'grid' ? 'primary' : 'outline'}
            onClick={() => setViewMode('grid')}
          >
            <LayoutGrid className="h-4 w-4" /> Grid
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'list' ? 'primary' : 'outline'}
            onClick={() => setViewMode('list')}
          >
            <List className="h-4 w-4" /> List
          </Button>
        </div>
      </div>

      {actionMsg && <AlertBanner tone="success" title="Action Recorded" message={actionMsg} />}

      {/* KPI Bar */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Active Exams</p>
          <p className="mt-1 text-2xl font-bold">{stats?.activeExamsCount ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Connected Candidates</p>
          <p className="mt-1 text-2xl font-bold text-green-600">{stats?.connectedCandidates ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Disconnected</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats?.disconnectedCandidates ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Completed Sessions</p>
          <p className="mt-1 text-2xl font-bold">{stats?.completedSessions ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Pending Reviews</p>
          <p className="mt-1 text-2xl font-bold text-red-600">{stats?.pendingIncidentReviews ?? 0}</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Candidate Sessions Grid / List */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-base font-semibold">Candidate Sessions ({ccQ.data?.sessions.length ?? 0})</h2>
          {viewMode === 'grid' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {(ccQ.data?.sessions ?? []).map((s) => {
                const pendingCount = (ccQ.data?.recentEvents ?? []).filter(
                  (e) => e.sessionId === s._id && e.reviewStatus === 'PENDING_REVIEW',
                ).length;
                return (
                  <Card key={s._id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{s.candidateId?.fullName}</p>
                        <p className="text-xs text-slate-500">{s.candidateId?.candidateCode ?? s.candidateId?.email}</p>
                      </div>
                      <StatusBadge
                        tone={s.status === 'IN_PROGRESS' ? 'success' : s.status === 'PAUSED' ? 'warning' : 'neutral'}
                        label={s.status}
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{s.examId?.title}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StatusBadge
                        tone={s.cameraActive ? 'success' : 'warning'}
                        label={s.cameraActive ? 'Cam OK' : 'Cam Off'}
                      />
                      {pendingCount > 0 && <StatusBadge tone="critical" label={`${pendingCount} Pending`} />}
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800">
                      <span className="text-slate-500">
                        Last beat: {s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).toLocaleTimeString() : '—'}
                      </span>
                      <Button size="sm" variant="outline" onClick={() => setSelectedSessionId(s._id)}>
                        <Eye className="h-3.5 w-3.5" /> Inspect
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="p-0 overflow-hidden">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Candidate</th>
                    <th className="px-4 py-2.5 text-left">Exam</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(ccQ.data?.sessions ?? []).map((s) => (
                    <tr key={s._id}>
                      <td className="px-4 py-2.5 font-medium">{s.candidateId?.fullName}</td>
                      <td className="px-4 py-2.5">{s.examId?.title}</td>
                      <td className="px-4 py-2.5">{s.status}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => setSelectedSessionId(s._id)}>
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        {/* Real-Time Alert Queue */}
        <Card className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold text-sm">
              <ShieldAlert className="h-4 w-4 text-red-600" />
              Real-Time Alert Queue
            </span>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: 'All Review Statuses' },
                { value: 'PENDING_REVIEW', label: 'Pending Review' },
                { value: 'CONFIRMED_VIOLATION', label: 'Confirmed Violation' },
                { value: 'DISMISSED', label: 'Dismissed' },
                { value: 'ESCALATED', label: 'Escalated' },
              ]}
              className="h-8 text-xs w-44"
            />
          </div>

          <div className="max-h-[34rem] space-y-2.5 overflow-y-auto pr-1">
            {filteredEvents.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No monitoring alerts match the current filter.
              </p>
            ) : (
              filteredEvents.map((ev) => (
                <div
                  key={ev.eventId}
                  className="rounded-lg border border-slate-200 p-3 text-xs space-y-2 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {EVENT_LABELS[ev.eventType] ?? ev.eventType}
                    </span>
                    <StatusBadge
                      tone={
                        ev.severity === 'HIGH' || ev.severity === 'CRITICAL_TECHNICAL'
                          ? 'critical'
                          : ev.severity === 'MEDIUM'
                            ? 'warning'
                            : 'info'
                      }
                      label={`P${ev.priorityScore} • ${ev.severity}`}
                    />
                  </div>
                  <div className="text-slate-500 flex flex-wrap justify-between gap-1">
                    <span>{ev.candidateId?.fullName ?? 'Candidate'}</span>
                    <span>Conf {Math.round(ev.confidence * 100)}%</span>
                    <span>{new Date(ev.startTimestamp).toLocaleTimeString()}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <StatusBadge tone="neutral" label={ev.reviewStatus} />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedSessionId(ev.sessionId)}
                    >
                      Review Session
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Candidate Detail & Human Review Drawer */}
      <Drawer
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSessionId(null)}
        title={
          selectedSession
            ? `Session Detail — ${selectedSession.candidateId?.fullName}`
            : 'Session Detail'
        }
      >
        {selectedSession && (
          <div className="space-y-6">
            <div className="rounded-lg border border-slate-200 p-3.5 text-xs space-y-1.5 dark:border-slate-800">
              <p><strong>Exam:</strong> {selectedSession.examId?.title}</p>
              <p><strong>Candidate ID:</strong> {selectedSession.candidateId?.candidateCode ?? selectedSession.candidateId?.email}</p>
              <p><strong>Status:</strong> {selectedSession.status}</p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={() => void controlSession('PAUSE')}>
                  <PauseCircle className="h-3.5 w-3.5" /> Pause
                </Button>
                <Button size="sm" variant="outline" onClick={() => void controlSession('RESUME')}>
                  <PlayCircle className="h-3.5 w-3.5" /> Resume
                </Button>
                <Button size="sm" variant="outline" onClick={() => void controlSession('ADD_TIME', 5)}>
                  <Clock className="h-3.5 w-3.5" /> +5 Min
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Send Calm Candidate Guidance / Tech Check
              </p>
              <div className="flex gap-2">
                <Input
                  value={warnText}
                  onChange={(e) => setWarnText(e.target.value)}
                  placeholder="e.g. Please adjust lighting or center your face."
                />
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void sendMessage('WARNING')}>
                  <MessageSquare className="h-3.5 w-3.5" /> Send Warning
                </Button>
                <Button size="sm" variant="outline" onClick={() => void sendMessage('TECH_CHECK')}>
                  <Camera className="h-3.5 w-3.5" /> Request Tech Check
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Export Integrity Report
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => downloadReport('pdf')}>
                  <Download className="h-3.5 w-3.5" /> PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => downloadReport('csv')}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button size="sm" variant="outline" onClick={() => downloadReport('xlsx')}>
                  <Download className="h-3.5 w-3.5" /> Excel
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Incident Timeline & Human Review ({selectedSessionEvents.length})
              </p>
              <Input
                label="Reviewer Notes"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Document observation before dismissing or confirming..."
              />
              {selectedSessionEvents.map((ev) => (
                <Card key={ev.eventId} className="p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{EVENT_LABELS[ev.eventType] ?? ev.eventType}</span>
                    <StatusBadge tone="neutral" label={ev.reviewStatus} />
                  </div>
                  <p className="text-slate-500">
                    {new Date(ev.startTimestamp).toLocaleString()} • Conf {Math.round(ev.confidence * 100)}% •{' '}
                    Duration {Math.round(ev.durationMs / 1000)}s
                  </p>
                  {ev.reviewerNotes && <p className="italic text-slate-600">Note: {ev.reviewerNotes}</p>}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void reviewIncident(ev.eventId, 'DISMISSED')}
                    >
                      <CheckCircle2 className="h-3 w-3 text-green-600" /> Dismiss
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void reviewIncident(ev.eventId, 'CONFIRMED_VIOLATION')}
                    >
                      <AlertTriangle className="h-3 w-3" /> Confirm Violation
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void reviewIncident(ev.eventId, 'ESCALATED')}
                    >
                      <Activity className="h-3 w-3" /> Escalate
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
