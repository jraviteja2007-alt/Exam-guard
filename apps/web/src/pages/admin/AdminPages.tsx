import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, Save, ShieldOff, Trash2 } from 'lucide-react';
import {
  AlertBanner,
  Button,
  Card,
  DataTable,
  Dialog,
  Input,
  SearchInput,
  Select,
  StatusBadge,
} from '@examguard/ui';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL, apiFetch, getStoredTokens } from '../../lib/api';

// --- OVERVIEW ---
export const AdminOverviewPage: React.FC = () => {
  const analyticsQ = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () =>
      apiFetch<{
        totalExams: number;
        scheduledExams: number;
        activeExams: number;
        registeredCandidates: number;
        activeInvigilators: number;
        pendingReviews: number;
        completedSessions: number;
        totalSessions: number;
        technicalFailures: number;
        eventTrends: Array<{ eventType: string; count: number }>;
      }>('/analytics/overview'),
  });

  const d = analyticsQ.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Enterprise Administration Overview</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Database-driven assessment metrics, active proctoring load, and monitoring trends.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total / Active Exams', val: `${d?.totalExams ?? 0} / ${d?.activeExams ?? 0}` },
          { label: 'Registered Candidates', val: d?.registeredCandidates ?? 0 },
          { label: 'Pending Incident Reviews', val: d?.pendingReviews ?? 0 },
          { label: 'Completed / Total Sessions', val: `${d?.completedSessions ?? 0} / ${d?.totalSessions ?? 0}` },
          { label: 'Scheduled Exams', val: d?.scheduledExams ?? 0 },
          { label: 'Active Invigilators', val: d?.activeInvigilators ?? 0 },
          { label: 'Technical Failures Logged', val: d?.technicalFailures ?? 0 },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-4">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p className="mt-1 text-2xl font-bold">{kpi.val}</p>
          </Card>
        ))}
      </div>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Monitoring Event Trends</h2>
        <div className="h-72 w-full">
          {d?.eventTrends?.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.eventTrends}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="eventType" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              No monitoring events recorded yet. Events from live sessions and AI Lab appear here.
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

// --- QUESTION BANK ---
export const QuestionBankPage: React.FC = () => {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Computer Science');
  const [type, setType] = useState('MCQ');
  const [prompt, setPrompt] = useState('');
  const [marks, setMarks] = useState(4);
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');

  const qQuery = useQuery({
    queryKey: ['questions', search],
    queryFn: () =>
      apiFetch<{ items: Array<{ _id: string; title: string; subject: string; type: string; difficulty: string; marks: number; version: number }> }>(
        `/questions?q=${encodeURIComponent(search)}`,
      ),
  });

  const createQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/questions', {
      method: 'POST',
      body: JSON.stringify({
        title,
        subject,
        category: 'General',
        difficulty: 'MEDIUM',
        type,
        prompt,
        marks,
        options:
          type === 'MCQ' || type === 'TRUE_FALSE'
            ? [
                { id: 'a', text: optA || 'Option A', isCorrect: true },
                { id: 'b', text: optB || 'Option B', isCorrect: false },
              ]
            : [],
      }),
    });
    setModalOpen(false);
    setTitle('');
    setPrompt('');
    void qc.invalidateQueries({ queryKey: ['questions'] });
  };

  const archiveQ = async (id: string) => {
    await apiFetch(`/questions/${id}`, { method: 'DELETE' });
    void qc.invalidateQueries({ queryKey: ['questions'] });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Question Bank</h1>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> Create Question
        </Button>
      </div>

      <SearchInput value={search} onChange={setSearch} placeholder="Search questions by title, prompt, or tag..." className="max-w-md" />

      <DataTable
        columns={[
          { key: 'title', header: 'Title', render: (r) => <span className="font-medium">{r.title}</span> },
          { key: 'subject', header: 'Subject', render: (r) => r.subject },
          { key: 'type', header: 'Type', render: (r) => <StatusBadge tone="info" label={r.type} /> },
          { key: 'difficulty', header: 'Difficulty', render: (r) => r.difficulty },
          { key: 'marks', header: 'Marks', render: (r) => r.marks },
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <Button size="sm" variant="ghost" onClick={() => void archiveQ(r._id)}>
                <Trash2 className="h-4 w-4 text-red-600" />
              </Button>
            ),
          },
        ]}
        rows={qQuery.data?.items ?? []}
        keyExtractor={(r) => r._id}
      />

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Create Question">
        <form onSubmit={createQuestion} className="space-y-3">
          <Input label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="Subject" required value={subject} onChange={(e) => setSubject(e.target.value)} />
          <Select
            label="Question Type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            options={[
              { value: 'MCQ', label: 'Multiple Choice (MCQ)' },
              { value: 'MSQ', label: 'Multiple Select (MSQ)' },
              { value: 'TRUE_FALSE', label: 'True / False' },
              { value: 'NUMERICAL', label: 'Numerical' },
              { value: 'SHORT_ANSWER', label: 'Short Answer' },
              { value: 'DESCRIPTIVE', label: 'Descriptive' },
              { value: 'CODING', label: 'Coding' },
            ]}
          />
          <textarea
            required
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Question prompt..."
            className="w-full rounded-lg border border-slate-200 p-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          {(type === 'MCQ' || type === 'TRUE_FALSE') && (
            <div className="grid grid-cols-2 gap-2">
              <Input label="Correct Option" value={optA} onChange={(e) => setOptA(e.target.value)} />
              <Input label="Distractor Option" value={optB} onChange={(e) => setOptB(e.target.value)} />
            </div>
          )}
          <Input label="Marks" type="number" value={marks} onChange={(e) => setMarks(Number(e.target.value))} />
          <Button type="submit" className="w-full">Save Question</Button>
        </form>
      </Dialog>
    </div>
  );
};

// --- EXAMINATIONS ---
export const ExamsAdminPage: React.FC = () => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Computer Science');
  const [durationMinutes, setDurationMinutes] = useState(60);

  const examsQ = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () =>
      apiFetch<Array<{ _id: string; title: string; subject: string; mode: string; status: string; durationMinutes: number; totalMarks: number }>>('/exams'),
  });
  const policiesQ = useQuery({
    queryKey: ['policies'],
    queryFn: () => apiFetch<Array<{ _id: string; name: string }>>('/policies'),
  });
  const questionsQ = useQuery({
    queryKey: ['questions-all'],
    queryFn: () => apiFetch<{ items: Array<{ _id: string; marks: number }> }>('/questions?limit=50'),
  });
  const candidatesQ = useQuery({
    queryKey: ['candidates-all'],
    queryFn: () => apiFetch<Array<{ _id: string }>>('/users?role=CANDIDATE'),
  });

  const createExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const policyId = policiesQ.data?.[0]?._id;
    if (!policyId) return;
    const qIds = (questionsQ.data?.items ?? []).map((q) => q._id);
    const totalMarks = (questionsQ.data?.items ?? []).reduce((acc, q) => acc + q.marks, 0) || 10;

    await apiFetch('/exams', {
      method: 'POST',
      body: JSON.stringify({
        title,
        subject,
        mode: 'HYBRID',
        durationMinutes,
        startWindow: new Date().toISOString(),
        endWindow: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
        totalMarks,
        passingMarks: Math.floor(totalMarks * 0.4),
        monitoringPolicyId: policyId,
        questionIds: qIds,
        assignedCandidateIds: (candidatesQ.data ?? []).map((c) => c._id),
      }),
    });
    setOpen(false);
    setTitle('');
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  const togglePublish = async (id: string, status: string) => {
    await apiFetch(`/exams/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Examinations & Scheduling</h1>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Create Examination
        </Button>
      </div>

      <DataTable
        columns={[
          { key: 'title', header: 'Examination', render: (r) => <span className="font-medium">{r.title}</span> },
          { key: 'subject', header: 'Subject', render: (r) => r.subject },
          { key: 'mode', header: 'Mode', render: (r) => r.mode },
          { key: 'duration', header: 'Duration', render: (r) => `${r.durationMinutes} min` },
          {
            key: 'status',
            header: 'Status',
            render: (r) => (
              <StatusBadge tone={r.status === 'ACTIVE' ? 'success' : 'info'} label={r.status} />
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex gap-2">
                {r.status !== 'ACTIVE' && (
                  <Button size="sm" variant="outline" onClick={() => void togglePublish(r._id, 'ACTIVE')}>
                    Activate
                  </Button>
                )}
                {r.status === 'ACTIVE' && (
                  <Button size="sm" variant="outline" onClick={() => void togglePublish(r._id, 'COMPLETED')}>
                    Complete
                  </Button>
                )}
              </div>
            ),
          },
        ]}
        rows={examsQ.data ?? []}
        keyExtractor={(r) => r._id}
      />

      <Dialog open={open} onClose={() => setOpen(false)} title="Schedule New Examination">
        <form onSubmit={createExam} className="space-y-3">
          <Input label="Examination Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="Subject" required value={subject} onChange={(e) => setSubject(e.target.value)} />
          <Input
            label="Duration (Minutes)"
            type="number"
            required
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
          />
          <Button type="submit" className="w-full">Create & Assign Bank Questions</Button>
        </form>
      </Dialog>
    </div>
  );
};

// --- USERS MANAGEMENT ---
export const UsersAdminPage: React.FC = () => {
  const [params] = useSearchParams();
  const roleFilter = params.get('role') || '';
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(roleFilter || 'CANDIDATE');

  const usersQ = useQuery({
    queryKey: ['users', roleFilter, q],
    queryFn: () =>
      apiFetch<Array<{ _id: string; fullName: string; email: string; role: string; candidateCode?: string; isActive: boolean }>>(
        `/users?role=${encodeURIComponent(roleFilter)}&q=${encodeURIComponent(q)}`,
      ),
  });

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/users', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, role }),
    });
    setOpen(false);
    setFullName('');
    setEmail('');
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

  const toggleActive = async (id: string, current: boolean) => {
    await apiFetch(`/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !current, reason: 'Status toggled by administrator' }),
    });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{roleFilter ? `${roleFilter} Directory` : 'Users Management'}</h1>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add User
        </Button>
      </div>

      <SearchInput value={q} onChange={setQ} placeholder="Search by name, email, or candidate ID..." className="max-w-md" />

      <DataTable
        columns={[
          { key: 'name', header: 'Name', render: (r) => <span className="font-medium">{r.fullName}</span> },
          { key: 'email', header: 'Email', render: (r) => r.email },
          { key: 'role', header: 'Role', render: (r) => <StatusBadge tone="info" label={r.role} /> },
          { key: 'code', header: 'Candidate ID', render: (r) => r.candidateCode ?? '—' },
          {
            key: 'active',
            header: 'Account',
            render: (r) => (
              <StatusBadge tone={r.isActive ? 'success' : 'critical'} label={r.isActive ? 'Active' : 'Deactivated'} />
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <Button size="sm" variant="outline" onClick={() => void toggleActive(r._id, r.isActive)}>
                {r.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            ),
          },
        ]}
        rows={usersQ.data ?? []}
        keyExtractor={(r) => r._id}
      />

      <Dialog open={open} onClose={() => setOpen(false)} title="Create Staff or Candidate Account">
        <form onSubmit={createUser} className="space-y-3">
          <Input label="Full Name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Select
            label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            options={[
              { value: 'CANDIDATE', label: 'Candidate' },
              { value: 'EXAMINER', label: 'Examiner' },
              { value: 'INVIGILATOR', label: 'Invigilator' },
              { value: 'ORG_ADMIN', label: 'Organization Admin' },
              { value: 'TECH_SUPPORT', label: 'Technical Support' },
            ]}
          />
          <Button type="submit" className="w-full">Create Account</Button>
        </form>
      </Dialog>
    </div>
  );
};

// --- ORGANIZATIONS, CENTRES, INCIDENTS, EVIDENCE, RESULTS, REPORTS, DEVICES, AI CONFIG, AUDIT LOGS, SETTINGS ---
export const OrganizationsPage: React.FC = () => {
  const orgsQ = useQuery({
    queryKey: ['orgs'],
    queryFn: () => apiFetch<Array<{ _id: string; name: string; slug: string; type: string; retentionDays: number }>>('/organizations'),
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Organizations & Multi-Tenant Isolation</h1>
      <DataTable
        columns={[
          { key: 'name', header: 'Name', render: (r) => <span className="font-medium">{r.name}</span> },
          { key: 'slug', header: 'Slug', render: (r) => r.slug },
          { key: 'type', header: 'Sector', render: (r) => r.type },
          { key: 'ret', header: 'Retention', render: (r) => `${r.retentionDays} days` },
        ]}
        rows={orgsQ.data ?? []}
        keyExtractor={(r) => r._id}
      />
    </div>
  );
};

export const CentresPage: React.FC = () => {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const centresQ = useQuery({
    queryKey: ['centres'],
    queryFn: () => apiFetch<Array<{ _id: string; name: string; code: string; city: string; capacity: number }>>('/centres'),
  });
  const addCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/centres', { method: 'POST', body: JSON.stringify({ name, code, city }) });
    setName(''); setCode(''); setCity('');
    void qc.invalidateQueries({ queryKey: ['centres'] });
  };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Examination Centres</h1>
      <Card>
        <form onSubmit={addCentre} className="grid gap-3 sm:grid-cols-4 items-end">
          <Input label="Centre Name" required value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Code" required value={code} onChange={(e) => setCode(e.target.value)} />
          <Input label="City" required value={city} onChange={(e) => setCity(e.target.value)} />
          <Button type="submit">Add Centre</Button>
        </form>
      </Card>
      <DataTable
        columns={[
          { key: 'code', header: 'Code', render: (r) => r.code },
          { key: 'name', header: 'Name', render: (r) => r.name },
          { key: 'city', header: 'City', render: (r) => r.city },
          { key: 'cap', header: 'Capacity', render: (r) => r.capacity },
        ]}
        rows={centresQ.data ?? []}
        keyExtractor={(r) => r._id}
      />
    </div>
  );
};

export const IncidentsPage: React.FC = () => {
  const eventsQ = useQuery({
    queryKey: ['all-incidents'],
    queryFn: () =>
      apiFetch<Array<{ eventId: string; eventType: string; severity: string; confidence: number; priorityScore: number; reviewStatus: string; startTimestamp: string; candidateId?: { fullName: string } }>>('/monitoring/events'),
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Incidents & Human Review Queue</h1>
      <DataTable
        columns={[
          { key: 'cand', header: 'Candidate', render: (r) => r.candidateId?.fullName ?? 'Candidate' },
          { key: 'type', header: 'Signal Type', render: (r) => r.eventType },
          { key: 'sev', header: 'Severity', render: (r) => <StatusBadge tone={r.severity === 'HIGH' ? 'critical' : 'warning'} label={r.severity} /> },
          { key: 'prio', header: 'Priority', render: (r) => r.priorityScore },
          { key: 'status', header: 'Review Status', render: (r) => r.reviewStatus },
          { key: 'time', header: 'Timestamp', render: (r) => new Date(r.startTimestamp).toLocaleString() },
        ]}
        rows={eventsQ.data ?? []}
        keyExtractor={(r) => r.eventId}
      />
    </div>
  );
};

export const EvidenceVaultPage: React.FC = () => {
  const evQ = useQuery({
    queryKey: ['evidence-vault'],
    queryFn: () =>
      apiFetch<Array<{ evidenceId: string; eventId: string; kind: string; sizeBytes: number; encrypted: boolean; signedUrl: string; createdAt: string; candidateId?: { fullName: string } }>>('/evidence'),
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Encrypted Evidence Vault</h1>
      <p className="text-sm text-slate-500">
        Snapshots are encrypted at rest with AES-256-GCM and accessed exclusively via expiring signed URLs.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(evQ.data ?? []).map((item) => (
          <Card key={item.evidenceId} className="space-y-2.5">
            <img
              src={`${API_BASE_URL.replace('/api/v1', '')}${item.signedUrl}`}
              alt={`Evidence ${item.evidenceId}`}
              className="aspect-video w-full rounded-lg bg-slate-950 object-cover"
            />
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">{item.candidateId?.fullName ?? 'Candidate'}</span>
              <StatusBadge tone="success" label="AES-256 Encrypted" />
            </div>
            <p className="text-xs text-slate-500">
              Event: {item.eventId} • {new Date(item.createdAt).toLocaleString()}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const ResultsAdminPage: React.FC = () => {
  const resultsQ = useQuery({
    queryKey: ['admin-results'],
    queryFn: () =>
      apiFetch<Array<{ _id: string; obtainedMarks: number; totalMarks: number; percentage: number; passed: boolean; published: boolean; integrityDetermination: string; candidateId?: { fullName: string; candidateCode?: string }; examId?: { title: string } }>>('/results'),
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Examination Results & Determinations</h1>
      <DataTable
        columns={[
          { key: 'cand', header: 'Candidate', render: (r) => `${r.candidateId?.fullName ?? ''} (${r.candidateId?.candidateCode ?? ''})` },
          { key: 'exam', header: 'Examination', render: (r) => r.examId?.title ?? '—' },
          { key: 'score', header: 'Score', render: (r) => `${r.obtainedMarks}/${r.totalMarks} (${r.percentage}%)` },
          { key: 'det', header: 'Integrity', render: (r) => <StatusBadge tone={r.integrityDetermination === 'CLEARED' ? 'success' : 'warning'} label={r.integrityDetermination} /> },
          { key: 'pub', header: 'Published', render: (r) => (r.published ? 'Yes' : 'Held') },
        ]}
        rows={resultsQ.data ?? []}
        keyExtractor={(r) => r._id}
      />
    </div>
  );
};

export const DevicesAdminPage: React.FC = () => {
  const qc = useQueryClient();
  const devicesQ = useQuery({
    queryKey: ['devices'],
    queryFn: () =>
      apiFetch<Array<{ deviceId: string; hostname: string; platform: string; appVersion: string; status: string; lastSyncAt?: string }>>('/devices'),
  });
  const revokeDevice = async (deviceId: string) => {
    await apiFetch(`/devices/${deviceId}/revoke`, {
      method: 'PATCH',
      body: JSON.stringify({ reason: 'Revoked via admin device panel' }),
    });
    void qc.invalidateQueries({ queryKey: ['devices'] });
  };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Registered Examination Devices</h1>
      <DataTable
        columns={[
          { key: 'id', header: 'Device ID', render: (r) => <span className="font-mono text-xs">{r.deviceId}</span> },
          { key: 'host', header: 'Hostname', render: (r) => r.hostname },
          { key: 'os', header: 'Platform / Version', render: (r) => `${r.platform} • v${r.appVersion}` },
          { key: 'st', header: 'Status', render: (r) => <StatusBadge tone={r.status === 'ONLINE' ? 'success' : r.status === 'REVOKED' ? 'critical' : 'neutral'} label={r.status} /> },
          {
            key: 'act',
            header: 'Actions',
            render: (r) =>
              r.status !== 'REVOKED' ? (
                <Button size="sm" variant="danger" onClick={() => void revokeDevice(r.deviceId)}>
                  <ShieldOff className="h-3.5 w-3.5" /> Revoke
                </Button>
              ) : null,
          },
        ]}
        rows={devicesQ.data ?? []}
        keyExtractor={(r) => r.deviceId}
      />
    </div>
  );
};

export const AIConfigPage: React.FC = () => {
  const qc = useQueryClient();
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const policiesQ = useQuery({
    queryKey: ['ai-policies'],
    queryFn: () => apiFetch<Array<{ _id: string; name: string; version: number; webcamRequired: boolean; microphoneRequired: boolean; fullscreenRequired: boolean; evidenceCaptureMode: string; rules: Record<string, { enabled: boolean; minConfidence: number; minDurationMs: number }> }>>('/policies'),
  });

  const policy = policiesQ.data?.[0];

  const bumpVersion = async () => {
    if (!policy) return;
    await apiFetch(`/policies/${policy._id}`, {
      method: 'PUT',
      body: JSON.stringify({ note: 'Policy configuration verified and versioned' }),
    });
    setSavedMsg(`Policy "${policy.name}" saved as version ${policy.version + 1}.`);
    void qc.invalidateQueries({ queryKey: ['ai-policies'] });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">AI Monitoring Policies & Thresholds</h1>
        {policy && (
          <Button onClick={bumpVersion}>
            <Save className="h-4 w-4" /> Save Policy Version (Current v{policy.version})
          </Button>
        )}
      </div>
      {savedMsg && <AlertBanner tone="success" title="Policy Saved" message={savedMsg} />}
      {policy && (
        <Card className="space-y-3">
          <p className="text-sm font-semibold">{policy.name} — Active Threshold Matrix</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {Object.entries(policy.rules ?? {}).map(([key, rule]) => (
              <div key={key} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between font-semibold">
                  <span>{key}</span>
                  <StatusBadge tone={rule.enabled ? 'success' : 'neutral'} label={rule.enabled ? 'Enabled' : 'Disabled'} />
                </div>
                <p className="mt-1 text-slate-500">
                  Min Confidence: {Math.round(rule.minConfidence * 100)}% • Duration: {rule.minDurationMs / 1000}s
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

export const AuditLogsPage: React.FC = () => {
  const logsQ = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () =>
      apiFetch<Array<{ _id: string; action: string; targetType: string; targetId?: string; reason?: string; actorRole?: string; createdAt: string; actorId?: { fullName: string } }>>('/audit-logs'),
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Security & Governance Audit Logs</h1>
      <DataTable
        columns={[
          { key: 'act', header: 'Action', render: (r) => <span className="font-mono text-xs font-semibold">{r.action}</span> },
          { key: 'actor', header: 'Actor', render: (r) => `${r.actorId?.fullName ?? 'System'} (${r.actorRole ?? ''})` },
          { key: 'target', header: 'Target', render: (r) => `${r.targetType} ${r.targetId ?? ''}` },
          { key: 'reason', header: 'Reason', render: (r) => r.reason ?? '—' },
          { key: 'at', header: 'Timestamp', render: (r) => new Date(r.createdAt).toLocaleString() },
        ]}
        rows={logsQ.data ?? []}
        keyExtractor={(r) => r._id}
      />
    </div>
  );
};

export const BrandingSettingsPage: React.FC = () => {
  const { organization, branding, refreshProfile } = useAuth();
  const [appName, setAppName] = useState(branding.appName);
  const [tagline, setTagline] = useState(branding.tagline);
  const [supportEmail, setSupportEmail] = useState(branding.supportEmail);
  const [saved, setSaved] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);

  const saveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization) return;
    await apiFetch(`/organizations/${organization.id}/branding`, {
      method: 'PATCH',
      body: JSON.stringify({ ...branding, appName, tagline, supportEmail }),
    });
    await refreshProfile();
    setSaved(true);
  };

  const rotateKey = async () => {
    if (!organization) return;
    const res = await apiFetch<{ apiKey: string }>(`/organizations/${organization.id}/integration-key`, {
      method: 'POST',
    });
    setGeneratedKey(res.apiKey);
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-bold">Platform Branding & SDK Settings</h1>
      {saved && <AlertBanner tone="success" title="Branding Updated" message="Changes are active across the platform." />}
      <Card>
        <form onSubmit={saveBranding} className="space-y-4">
          <Input label="Application Name" value={appName} onChange={(e) => setAppName(e.target.value)} />
          <Input label="Application Tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} />
          <Input label="Support Email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
          <Button type="submit">Save Branding Configuration</Button>
        </form>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Module B — Third-Party SDK Integration Key</h2>
        <p className="text-xs text-slate-500">
          Generate an organization-scoped API key for @examguard/sdk integration.
        </p>
        <Button variant="outline" onClick={rotateKey}>
          Generate New Integration Key
        </Button>
        {generatedKey && (
          <div className="rounded-lg bg-slate-950 p-3 font-mono text-xs text-green-400 break-all">
            {generatedKey}
          </div>
        )}
      </Card>
    </div>
  );
};

export const ReportsAdminPage: React.FC = () => {
  const ccQ = useQuery({
    queryKey: ['sessions-for-reports'],
    queryFn: () =>
      apiFetch<{ sessions: Array<{ _id: string; status: string; candidateId: { fullName: string; candidateCode?: string }; examId: { title: string } }> }>(
        '/monitoring/command-centre',
      ),
  });

  const download = (sessionId: string, format: 'pdf' | 'csv' | 'xlsx') => {
    const { accessToken } = getStoredTokens();
    fetch(`${API_BASE_URL}/reports/session/${sessionId}?format=${format}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `examguard-report-${sessionId}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Human-Reviewed Examination Reports</h1>
      <DataTable
        columns={[
          { key: 'cand', header: 'Candidate', render: (r) => r.candidateId?.fullName },
          { key: 'exam', header: 'Examination', render: (r) => r.examId?.title },
          { key: 'st', header: 'Status', render: (r) => r.status },
          {
            key: 'exp',
            header: 'Export',
            render: (r) => (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => download(r._id, 'pdf')}>PDF</Button>
                <Button size="sm" variant="outline" onClick={() => download(r._id, 'csv')}>CSV</Button>
                <Button size="sm" variant="outline" onClick={() => download(r._id, 'xlsx')}>Excel</Button>
              </div>
            ),
          },
        ]}
        rows={ccQ.data?.sessions ?? []}
        keyExtractor={(r) => r._id}
      />
    </div>
  );
};
