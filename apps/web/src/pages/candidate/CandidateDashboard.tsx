import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  LogOut,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import { AlertBanner, Button, Card, EmptyState, Skeleton, StatusBadge } from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';

interface ExamItem {
  _id: string;
  title: string;
  subject: string;
  mode: string;
  status: string;
  durationMinutes: number;
  startWindow: string;
  endWindow: string;
  totalMarks: number;
  questionIds: string[];
}

interface ResultItem {
  _id: string;
  examId: { _id: string; title: string; subject: string; totalMarks: number };
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  integrityDetermination: string;
  evaluatedAt: string;
}

interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export const CandidateDashboard: React.FC = () => {
  const { user, branding, logout } = useAuth();
  const navigate = useNavigate();

  const examsQ = useQuery({
    queryKey: ['candidate-exams'],
    queryFn: () => apiFetch<ExamItem[]>('/exams'),
  });

  const resultsQ = useQuery({
    queryKey: ['candidate-results'],
    queryFn: () => apiFetch<ResultItem[]>('/results'),
  });

  const notifsQ = useQuery({
    queryKey: ['candidate-notifs'],
    queryFn: () => apiFetch<NotificationItem[]>('/notifications'),
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-blue-600" />
            <div>
              <span className="font-bold text-slate-900 dark:text-white">{branding.appName}</span>
              <span className="ml-2 text-xs text-slate-500">Candidate Portal</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium">{user?.fullName}</p>
              <p className="text-xs text-slate-500">ID: {user?.candidateCode ?? 'N/A'}</p>
            </div>
            <Link to="/help-centre">
              <Button variant="outline" size="sm">
                Help
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 space-y-8 sm:px-6 lg:px-8">
        {user?.accommodations &&
          ((user.accommodations.extraTimePercent ?? 0) > 0 ||
            user.accommodations.gazeAccommodation ||
            user.accommodations.screenReaderMode) && (
            <AlertBanner
              tone="info"
              title="Approved Examination Accommodations Active"
              message={`Extra Time: +${user.accommodations.extraTimePercent ?? 0}% | Gaze Accommodation: ${
                user.accommodations.gazeAccommodation ? 'Enabled' : 'Standard'
              }`}
            />
          )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="flex items-center gap-3">
            <Calendar className="h-8 w-8 text-blue-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-500">Assigned Examinations</p>
              <p className="text-2xl font-bold">{examsQ.data?.length ?? 0}</p>
            </div>
          </Card>
          <Card className="flex items-center gap-3">
            <Award className="h-8 w-8 text-green-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-500">Published Results</p>
              <p className="text-2xl font-bold">{resultsQ.data?.length ?? 0}</p>
            </div>
          </Card>
          <Card className="flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-slate-700 dark:text-slate-300 shrink-0" />
            <div>
              <p className="text-xs text-slate-500">Account Verification</p>
              <StatusBadge
                tone={user?.emailVerified ? 'success' : 'warning'}
                label={user?.emailVerified ? 'Verified Candidate' : 'Pending Verification'}
              />
            </div>
          </Card>
        </div>

        <section className="space-y-4">
          <h2 className="text-lg font-bold">Assigned Examinations</h2>
          {examsQ.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : !examsQ.data?.length ? (
            <EmptyState
              title="No assigned examinations yet"
              description="When your organization assigns an assessment, it will appear here with instructions and system checks."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {examsQ.data.map((exam) => (
                <Card key={exam._id} className="flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold">{exam.title}</h3>
                        <p className="text-xs text-slate-500">
                          {exam.subject} • Mode: {exam.mode}
                        </p>
                      </div>
                      <StatusBadge
                        tone={exam.status === 'ACTIVE' ? 'success' : 'info'}
                        label={exam.status}
                      />
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {exam.durationMinutes} min
                      </span>
                      <span>Total Marks: {exam.totalMarks}</span>
                      <span>Questions: {exam.questionIds?.length ?? 0}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Window: {new Date(exam.startWindow).toLocaleString()} –{' '}
                      {new Date(exam.endWindow).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <Link to={`/candidate/exam/${exam._id}/onboarding`}>
                      <Button size="sm">
                        <PlayCircle className="h-4 w-4" />
                        Start / Resume Examination
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-3">
            <h2 className="text-lg font-bold">Published Results</h2>
            {!resultsQ.data?.length ? (
              <Card>
                <p className="text-sm text-slate-500">No published examination results available yet.</p>
              </Card>
            ) : (
              <div className="space-y-3">
                {resultsQ.data.map((r) => (
                  <Card key={r._id} className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold">{r.examId?.title ?? 'Assessment'}</p>
                      <p className="text-xs text-slate-500">
                        Score: {r.obtainedMarks} / {r.totalMarks} ({r.percentage}%) • Integrity:{' '}
                        {r.integrityDetermination}
                      </p>
                    </div>
                    <StatusBadge
                      tone={r.passed ? 'success' : 'warning'}
                      label={r.passed ? 'Passed' : 'Not Passed'}
                    />
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Bell className="h-4 w-4 text-blue-600" />
              Notifications
            </h2>
            <Card className="space-y-3">
              {!notifsQ.data?.length ? (
                <p className="text-sm text-slate-500">No notifications at this time.</p>
              ) : (
                notifsQ.data.slice(0, 6).map((n) => (
                  <div
                    key={n._id}
                    className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0 dark:border-slate-800"
                  >
                    <p className="text-sm font-medium">{n.title}</p>
                    <p className="text-xs text-slate-500">{n.message}</p>
                  </div>
                ))
              )}
            </Card>
          </section>
        </div>
      </main>
    </div>
  );
};
