import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Copy, Edit3, Eye, Plus, Save, ShieldOff, Trash2, Upload, Users } from 'lucide-react';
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
interface QuestionRow {
  _id: string;
  questionSetName?: string;
  title: string;
  subject: string;
  sectionName?: string;
  category?: string;
  type: string;
  difficulty: string;
  prompt: string;
  marks: number;
  negativeMarks: number;
  options?: Array<{ id: string; text: string; isCorrect: boolean }>;
  correctAnswer?: unknown;
  tolerance?: number;
  tags?: string[];
  explanation?: string;
  version: number;
}

export const QuestionBankPage: React.FC = () => {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [activeSet, setActiveSet] = useState<string>('ALL');
  const [activeSection, setActiveSection] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [diffFilter, setDiffFilter] = useState<string>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewQ, setPreviewQ] = useState<QuestionRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [assignBankOpen, setAssignBankOpen] = useState(false);
  const [assignExamTitle, setAssignExamTitle] = useState('');
  const [assignDuration, setAssignDuration] = useState(45);
  const [assignCandidateIds, setAssignCandidateIds] = useState<string[]>([]);

  const [title, setTitle] = useState('');
  const [questionSetName, setQuestionSetName] = useState('Default Assessment');
  const [subject, setSubject] = useState('Computer Science');
  const [sectionName, setSectionName] = useState('Core Concepts');
  const [difficulty, setDifficulty] = useState('MEDIUM');
  const [type, setType] = useState('MCQ');
  const [prompt, setPrompt] = useState('');
  const [marks, setMarks] = useState(4);
  const [assignTargetYear, setAssignTargetYear] = useState('ALL');
  const [negativeMarks, setNegativeMarks] = useState(1);
  const [explanation, setExplanation] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [numericAnswer, setNumericAnswer] = useState('');
  const [shortAnswer, setShortAnswer] = useState('');
  const [options, setOptions] = useState<Array<{ id: string; text: string; isCorrect: boolean }>>([
    { id: 'a', text: '', isCorrect: true },
    { id: 'b', text: '', isCorrect: false },
    { id: 'c', text: '', isCorrect: false },
    { id: 'd', text: '', isCorrect: false },
  ]);

  const qQuery = useQuery({
    queryKey: ['questions', search, typeFilter, diffFilter],
    queryFn: () =>
      apiFetch<{ items: QuestionRow[]; total: number }>(
        `/questions?limit=100&q=${encodeURIComponent(search)}&type=${encodeURIComponent(typeFilter)}&difficulty=${encodeURIComponent(diffFilter)}`,
      ),
  });

  const qbPoliciesQ = useQuery({
    queryKey: ['qb-policies'],
    queryFn: () => apiFetch<Array<{ _id: string; name: string }>>('/policies'),
  });

  const qbCandidatesQ = useQuery({
    queryKey: ['qb-candidates'],
    queryFn: () =>
      apiFetch<Array<{ _id: string; fullName: string; email: string; candidateCode?: string }>>(
        '/users?role=CANDIDATE',
      ),
  });

  const allItems = qQuery.data?.items ?? [];
  const setItems =
    activeSet === 'ALL'
      ? allItems
      : allItems.filter((i) => (i.questionSetName || 'Default Assessment') === activeSet);

  const sectionNames = Array.from(
    new Set(setItems.map((i) => i.sectionName || i.category || 'General')),
  );

  const visibleItems =
    activeSection === 'ALL'
      ? setItems
      : setItems.filter((i) => (i.sectionName || i.category || 'General') === activeSection);

  const totalBankMarks = allItems.reduce((sum, q) => sum + (q.marks || 0), 0);
  const sectionMarks = visibleItems.reduce((sum, q) => sum + (q.marks || 0), 0);
  const sectionWeightPct = totalBankMarks > 0 ? Math.round((sectionMarks / totalBankMarks) * 100) : 0;

  const openCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setQuestionSetName(activeSet === 'ALL' ? 'Default Assessment' : activeSet);
    setSubject('Computer Science');
    setSectionName(activeSection === 'ALL' ? 'General' : activeSection);
    setDifficulty('MEDIUM');
    setType('MCQ');
    setPrompt('');
    setMarks(4);
    setNegativeMarks(0);
    setExplanation('');
    setTagsText('');
    setNumericAnswer('');
    setShortAnswer('');
    setOptions([
      { id: 'a', text: '', isCorrect: true },
      { id: 'b', text: '', isCorrect: false },
      { id: 'c', text: '', isCorrect: false },
      { id: 'd', text: '', isCorrect: false },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (row: QuestionRow) => {
    setEditingId(row._id);
    setTitle(row.title);
    setQuestionSetName(row.questionSetName || 'Default Assessment');
    setSubject(row.subject);
    setSectionName(row.sectionName || row.category || 'General');
    setDifficulty(row.difficulty);
    setType(row.type);
    setPrompt(row.prompt);
    setMarks(row.marks);
    setNegativeMarks(row.negativeMarks ?? 0);
    setExplanation(row.explanation ?? '');
    setTagsText((row.tags ?? []).join(', '));
    setNumericAnswer(typeof row.correctAnswer === 'number' ? String(row.correctAnswer) : '');
    setShortAnswer(typeof row.correctAnswer === 'string' ? row.correctAnswer : '');
    setOptions(
      row.options && row.options.length > 0
        ? row.options
        : [
            { id: 'a', text: '', isCorrect: true },
            { id: 'b', text: '', isCorrect: false },
          ],
    );
    setModalOpen(true);
  };

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      questionSetName: questionSetName.trim() || 'Default Assessment',
      title,
      subject,
      sectionName: sectionName.trim() || 'General',
      category: sectionName.trim() || 'General',
      difficulty,
      type,
      prompt,
      marks,
      negativeMarks,
      explanation: explanation || undefined,
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      options:
        type === 'MCQ' || type === 'MSQ' || type === 'TRUE_FALSE' || type === 'IMAGE_BASED'
          ? options.filter((o) => o.text.trim())
          : [],
      correctAnswer:
        type === 'NUMERICAL'
          ? Number(numericAnswer)
          : type === 'SHORT_ANSWER'
            ? shortAnswer
            : undefined,
    };

    if (editingId) {
      await apiFetch(`/questions/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setFeedback('Question updated (version incremented).');
    } else {
      await apiFetch('/questions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setFeedback('Question added to section.');
    }
    setModalOpen(false);
    void qc.invalidateQueries({ queryKey: ['questions'] });
  };

  const duplicateQ = async (id: string) => {
    await apiFetch(`/questions/${id}/duplicate`, { method: 'POST' });
    setFeedback('Question duplicated.');
    void qc.invalidateQueries({ queryKey: ['questions'] });
  };

  const archiveQ = async (id: string) => {
    await apiFetch(`/questions/${id}`, { method: 'DELETE' });
    setFeedback('Question archived.');
    void qc.invalidateQueries({ queryKey: ['questions'] });
  };

  const runBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(importJson);
      const res = await apiFetch<{ importedCount: number }>('/questions/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ questions: Array.isArray(parsed) ? parsed : parsed.questions }),
      });
      setImportOpen(false);
      setImportJson('');
      setFeedback(`Imported ${res.importedCount} questions cleanly.`);
      void qc.invalidateQueries({ queryKey: ['questions'] });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Invalid JSON import payload');
    }
  };

  const handleExcelFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{ importedCount: number; errors: string[] }>('/questions/import-excel', {
          method: 'POST',
          body: JSON.stringify({
            fileBase64: String(reader.result ?? ''),
            questionSetName: activeSet === 'ALL' ? undefined : activeSet,
          }),
        });
        setImportOpen(false);
        setFeedback(
          `Imported ${res.importedCount} questions from Excel.${
            res.errors?.length ? ` (${res.errors.length} row warnings)` : ''
          }`,
        );
        void qc.invalidateQueries({ queryKey: ['questions'] });
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Excel import failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const downloadExcelTemplate = async () => {
    const { accessToken } = getStoredTokens();
    const res = await fetch(`${API_BASE_URL}/questions/import-template`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'examguard-questions-template.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const openAssignBankModal = (setOrSectionOverride?: string) => {
    const targetSet = setOrSectionOverride ?? activeSet;
    if (setOrSectionOverride && activeSet === 'ALL') setActiveSet(setOrSectionOverride);
    const defaultTitle =
      targetSet === 'ALL' ? 'Question Bank Assessment' : targetSet;
    setAssignExamTitle(defaultTitle);
    setAssignBankOpen(true);
  };

  const assignQuestionBankToStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    const policyId = qbPoliciesQ.data?.[0]?._id;
    if (!policyId) {
      setFeedback('Create a monitoring policy under AI Configuration first.');
      return;
    }
    const targetQuestions =
      selectedQIds.length > 0
        ? allItems.filter((q) => selectedQIds.includes(q._id))
        : visibleItems;

    if (targetQuestions.length === 0) {
      setFeedback('Add or select at least one question before publishing.');
      return;
    }

    const totalMarks = targetQuestions.reduce((sum, q) => sum + (q.marks || 0), 0);
    const created = await apiFetch<{ _id: string }>('/exams', {
      method: 'POST',
      body: JSON.stringify({
        title: assignExamTitle.trim(),
        subject: targetQuestions[0]?.subject || 'General',
        mode: 'HYBRID',
        durationMinutes: assignDuration,
        startWindow: new Date().toISOString(),
        endWindow: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
        totalMarks,
        passingMarks: Math.floor(totalMarks * 0.4),
        monitoringPolicyId: policyId,
        targetYear: assignTargetYear,
        questionIds: targetQuestions.map((q) => q._id),
        assignedCandidateIds: [],
      }),
    });

    await apiFetch(`/exams/${created._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ACTIVE' }),
    });

    setAssignBankOpen(false);
    setSelectedQIds([]);
    setFeedback(
      `Published "${assignExamTitle}" (${targetQuestions.length} questions, ${totalMarks} marks) for ${
        assignTargetYear === 'ALL' ? 'All Years' : assignTargetYear
      }.`,
    );
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {activeSet === 'ALL' ? 'Assessment Sets & Question Bank' : `Assessment Set: ${activeSet}`}
          </h1>
          <p className="text-sm text-slate-500">
            {activeSet === 'ALL'
              ? 'Each Assessment Set can contain multiple sections (e.g. Aptitude, Algorithms, DBMS). Open any set to manage its sections & questions, or publish by Academic Year.'
              : 'Manage sections and edit any question inside this assessment set.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {activeSet !== 'ALL' && (
            <Button
              variant="outline"
              onClick={() => {
                setActiveSet('ALL');
                setActiveSection('ALL');
              }}
            >
              ← Back to All Sets
            </Button>
          )}
          <Button variant="secondary" onClick={() => openAssignBankModal()}>
            <Users className="h-4 w-4" /> Publish by Year ({selectedQIds.length > 0 ? selectedQIds.length : visibleItems.length} Qs)
          </Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" /> Import Excel / JSON
          </Button>
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" /> Create Question
          </Button>
        </div>
      </div>

      {feedback && <AlertBanner tone="info" title="Question Bank" message={feedback} />}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveSection('ALL')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeSection === 'ALL'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          All Sections ({allItems.length})
        </button>
        {sectionNames.map((sec) => {
          const count = allItems.filter((i) => (i.sectionName || i.category || 'General') === sec).length;
          return (
            <button
              key={sec}
              type="button"
              onClick={() => setActiveSection(sec)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeSection === sec
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {sec} ({count})
            </button>
          );
        })}
      </div>

      {/* Section Marks & Weightage Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Questions in View</p>
          <p className="mt-1 text-2xl font-bold">{visibleItems.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Section Total Marks</p>
          <p className="mt-1 text-2xl font-bold">{sectionMarks} Marks</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Weightage Share of Bank</p>
          <p className="mt-1 text-2xl font-bold text-blue-600">{sectionWeightPct}%</p>
        </Card>
      </div>

      {/* Search & Filters */}
      <div className="grid gap-3 md:grid-cols-12 items-center">
        <div className="md:col-span-6">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search questions by title, prompt, or tag..."
          />
        </div>
        <div className="md:col-span-3">
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={[
              { value: '', label: 'All Types' },
              { value: 'MCQ', label: 'MCQ' },
              { value: 'MSQ', label: 'MSQ' },
              { value: 'TRUE_FALSE', label: 'True / False' },
              { value: 'NUMERICAL', label: 'Numerical' },
              { value: 'SHORT_ANSWER', label: 'Short Answer' },
              { value: 'DESCRIPTIVE', label: 'Descriptive' },
              { value: 'CODING', label: 'Coding' },
            ]}
          />
        </div>
        <div className="md:col-span-3">
          <Select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value)}
            options={[
              { value: '', label: 'All Difficulties' },
              { value: 'EASY', label: 'Easy' },
              { value: 'MEDIUM', label: 'Medium' },
              { value: 'HARD', label: 'Hard' },
            ]}
          />
        </div>
      </div>

      {activeSet === 'ALL' ? (
        <div className="space-y-4">
          {Object.entries(
            allItems.reduce<Record<string, typeof allItems>>((acc, item) => {
              const sName = item.questionSetName || 'Default Assessment';
              if (!acc[sName]) acc[sName] = [];
              acc[sName].push(item);
              return acc;
            }, {}),
          ).map(([sName, sItems]) => {
            const secList = Array.from(new Set(sItems.map((q) => q.sectionName || q.category || 'General')));
            const sMarks = sItems.reduce((sum, q) => sum + (q.marks || 0), 0);
            return (
              <Card key={sName} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{sName}</h2>
                      <StatusBadge tone="info" label={`${secList.length} Sections`} />
                      <StatusBadge tone="info" label={`${sItems.length} Questions`} />
                      <StatusBadge tone="success" label={`${sMarks} Marks`} />
                    </div>
                    <p className="text-xs text-slate-500">
                      Sections: {secList.join(' • ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setActiveSet(sName);
                        setActiveSection('ALL');
                      }}
                    >
                      Open Set & Sections
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openAssignBankModal(sName)}>
                      Publish by Year
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        if (!window.confirm(`Delete entire assessment set "${sName}" (${sItems.length} questions)?`)) return;
                        await apiFetch(`/questions/set/${encodeURIComponent(sName)}`, { method: 'DELETE' });
                        setFeedback(`Deleted assessment set "${sName}".`);
                        void qc.invalidateQueries({ queryKey: ['questions'] });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete Set
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
          {allItems.length === 0 && (
            <Card className="p-8 text-center text-sm text-slate-500">
              No question bank sets found. Click <strong>Create Question</strong> or <strong>Import Excel / JSON</strong> to create your first assessment set.
            </Card>
          )}
        </div>
      ) : (
        Object.entries(
          visibleItems.reduce<Record<string, typeof visibleItems>>((acc, item) => {
            const sec = item.sectionName || item.category || 'General';
            if (!acc[sec]) acc[sec] = [];
            acc[sec].push(item);
            return acc;
          }, {}),
        ).map(([secName, secItems]) => {
          const secMarks = secItems.reduce((sum, q) => sum + (q.marks || 0), 0);
          const allSecSelected = secItems.every((q) => selectedQIds.includes(q._id));
          return (
            <Card key={secName} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Section: {secName}
                  </h2>
                  <StatusBadge tone="info" label={`${secItems.length} Questions`} />
                  <StatusBadge tone="success" label={`${secMarks} Marks`} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingId(null);
                      setTitle('');
                      setQuestionSetName(activeSet);
                      setSectionName(secName);
                      setModalOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Question
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const ids = secItems.map((q) => q._id);
                      setSelectedQIds((prev) =>
                        allSecSelected
                          ? prev.filter((id) => !ids.includes(id))
                          : Array.from(new Set([...prev, ...ids])),
                      );
                    }}
                  >
                    {allSecSelected ? 'Deselect Section' : 'Select Section'}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      if (!window.confirm(`Delete all ${secItems.length} questions in section "${secName}"?`)) return;
                      await apiFetch(`/questions/section/${encodeURIComponent(secName)}`, { method: 'DELETE' });
                      if (activeSection === secName) setActiveSection('ALL');
                      setFeedback(`Deleted section "${secName}".`);
                      void qc.invalidateQueries({ queryKey: ['questions'] });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete Section
                  </Button>
                </div>
              </div>
              <DataTable
                columns={[
                {
                  key: 'select',
                  header: 'Pick',
                  render: (r) => {
                    const checked = selectedQIds.includes(r._id);
                    return (
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.title}`}
                        checked={checked}
                        onChange={() =>
                          setSelectedQIds((prev) =>
                            checked ? prev.filter((id) => id !== r._id) : [...prev, r._id],
                          )
                        }
                      />
                    );
                  },
                },
                {
                  key: 'title',
                  header: 'Question',
                  render: (r) => (
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{r.title}</p>
                      <p className="text-xs text-slate-500">
                        {r.subject} • v{r.version}
                      </p>
                    </div>
                  ),
                },
                { key: 'type', header: 'Type', render: (r) => <StatusBadge tone="info" label={r.type} /> },
                { key: 'difficulty', header: 'Difficulty', render: (r) => r.difficulty },
                {
                  key: 'weightage',
                  header: 'Marks / Weightage',
                  render: (r) => {
                    const pct = totalBankMarks > 0 ? Math.round((r.marks / totalBankMarks) * 100) : 0;
                    return (
                      <div className="text-xs">
                        <span className="font-semibold text-green-700 dark:text-green-400">+{r.marks}</span>
                        {r.negativeMarks > 0 && (
                          <span className="ml-1.5 text-red-600">(-{r.negativeMarks})</span>
                        )}
                        <span className="block text-slate-500">{pct}% weight</span>
                      </div>
                    );
                  },
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (r) => (
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" title="Preview" onClick={() => setPreviewQ(r)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Edit" onClick={() => openEditModal(r)}>
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Duplicate" onClick={() => void duplicateQ(r._id)}>
                        <Copy className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Archive" onClick={() => void archiveQ(r._id)}>
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={secItems}
              keyExtractor={(r) => r._id}
            />
            </Card>
          );
        })
      )}

      {/* Create / Edit Question Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Question & Weightage' : 'Create Question'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveQuestion} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Assessment / Set Name"
              required
              value={questionSetName}
              onChange={(e) => setQuestionSetName(e.target.value)}
              placeholder="e.g. 2nd Year Mid-Term"
            />
            <Input
              label="Section Name"
              required
              value={sectionName}
              onChange={(e) => setSectionName(e.target.value)}
              placeholder="e.g. Algorithms, Aptitude, DBMS"
            />
            <Input label="Question Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input label="Subject" required value={subject} onChange={(e) => setSubject(e.target.value)} />
            <Select
              label="Difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              options={[
                { value: 'EASY', label: 'Easy' },
                { value: 'MEDIUM', label: 'Medium' },
                { value: 'HARD', label: 'Hard' },
              ]}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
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
            <Input
              label="Marks (Weightage)"
              type="number"
              min={0}
              step="0.5"
              value={marks}
              onChange={(e) => setMarks(Number(e.target.value))}
            />
            <Input
              label="Negative Marks"
              type="number"
              min={0}
              step="0.25"
              value={negativeMarks}
              onChange={(e) => setNegativeMarks(Number(e.target.value))}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium">Question Prompt</label>
            <textarea
              required
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter full question prompt..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {(type === 'MCQ' || type === 'MSQ' || type === 'TRUE_FALSE' || type === 'IMAGE_BASED') && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Answer Options (check correct option{type === 'MSQ' ? 's' : ''})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setOptions((prev) => [
                      ...prev,
                      { id: String.fromCharCode(97 + prev.length), text: '', isCorrect: false },
                    ])
                  }
                >
                  + Add Option
                </Button>
              </div>
              {options.map((opt, idx) => (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type={type === 'MSQ' ? 'checkbox' : 'radio'}
                    name="correct-opt"
                    checked={opt.isCorrect}
                    onChange={() => {
                      setOptions((prev) =>
                        prev.map((o, i) =>
                          type === 'MSQ'
                            ? i === idx
                              ? { ...o, isCorrect: !o.isCorrect }
                              : o
                            : { ...o, isCorrect: i === idx },
                        ),
                      );
                    }}
                  />
                  <input
                    value={opt.text}
                    onChange={(e) =>
                      setOptions((prev) =>
                        prev.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)),
                      )
                    }
                    placeholder={`Option ${opt.id.toUpperCase()}`}
                    className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>
          )}

          {type === 'NUMERICAL' && (
            <Input
              label="Correct Numerical Value"
              type="number"
              step="any"
              value={numericAnswer}
              onChange={(e) => setNumericAnswer(e.target.value)}
            />
          )}

          {type === 'SHORT_ANSWER' && (
            <Input
              label="Expected Reference Answer"
              value={shortAnswer}
              onChange={(e) => setShortAnswer(e.target.value)}
            />
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Tags (comma separated)"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="algorithms, sorting"
            />
            <Input
              label="Explanation (optional)"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </div>

          <Button type="submit" className="w-full">
            {editingId ? 'Update Question' : 'Save Question'}
          </Button>
        </form>
      </Dialog>

      {/* Candidate Preview Modal */}
      <Dialog
        open={Boolean(previewQ)}
        onClose={() => setPreviewQ(null)}
        title={previewQ ? `Preview: ${previewQ.title}` : 'Preview'}
      >
        {previewQ && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="info" label={previewQ.sectionName || previewQ.category || 'General'} />
              <StatusBadge tone="success" label={`+${previewQ.marks} Marks`} />
              {previewQ.negativeMarks > 0 && (
                <StatusBadge tone="warning" label={`-${previewQ.negativeMarks} Negative`} />
              )}
            </div>
            <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300">{previewQ.prompt}</p>
            {previewQ.options && previewQ.options.length > 0 && (
              <ul className="space-y-1.5">
                {previewQ.options.map((o) => (
                  <li
                    key={o.id}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      o.isCorrect
                        ? 'border-green-500 bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-300'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {o.id.toUpperCase()}. {o.text} {o.isCorrect ? '✓' : ''}
                  </li>
                ))}
              </ul>
            )}
            {previewQ.explanation && (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <strong>Explanation:</strong> {previewQ.explanation}
              </p>
            )}
          </div>
        )}
      </Dialog>

      {/* Bulk Excel & JSON Import Modal */}
      <Dialog open={importOpen} onClose={() => setImportOpen(false)} title="Bulk Import Questions (Excel or JSON)">
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-2.5 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                Import from Excel (.xlsx)
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => void downloadExcelTemplate()}>
                Download Template (.xlsx)
              </Button>
            </div>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => void handleExcelFileUpload(e)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-700"
            />
            <p className="text-[11px] text-slate-500">
              Columns: title, subject, sectionName, type (MCQ/MSQ/TRUE_FALSE/NUMERICAL), difficulty, prompt, marks, negativeMarks, optionA–optionD, correctOption (e.g. B or A,C).
            </p>
          </div>

          <form onSubmit={runBulkImport} className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Or Paste JSON Array
            </p>
            <textarea
              rows={6}
              required
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              placeholder='[{"title":"Sample","subject":"CS","sectionName":"Core Concepts","type":"MCQ","prompt":"2+2?","marks":2,"options":[{"id":"a","text":"4","isCorrect":true},{"id":"b","text":"5","isCorrect":false}]}]'
              className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <Button type="submit" className="w-full">Validate & Import JSON Questions</Button>
          </form>
        </div>
      </Dialog>

      {/* Publish Question Bank Set by Academic Year */}
      <Dialog
        open={assignBankOpen}
        onClose={() => setAssignBankOpen(false)}
        title="Publish Question Set by Academic Year"
      >
        <form onSubmit={assignQuestionBankToStudents} className="space-y-4">
          <p className="text-xs text-slate-500">
            Publishes {selectedQIds.length > 0 ? `${selectedQIds.length} selected` : `${visibleItems.length} section`} question(s) as an active examination for all candidates in the chosen Academic Year.
          </p>
          <Input
            label="Assessment Title"
            required
            value={assignExamTitle}
            onChange={(e) => setAssignExamTitle(e.target.value)}
          />
          <Input
            label="Duration (Minutes)"
            type="number"
            min={5}
            required
            value={assignDuration}
            onChange={(e) => setAssignDuration(Number(e.target.value))}
          />
          <Select
            label="Target Academic Year"
            value={assignTargetYear}
            onChange={(e) => setAssignTargetYear(e.target.value)}
            options={[
              { value: 'ALL', label: 'All Years' },
              { value: '1st Year', label: '1st Year' },
              { value: '2nd Year', label: '2nd Year' },
              { value: '3rd Year', label: '3rd Year' },
              { value: '4th Year', label: '4th Year' },
            ]}
          />

          <Button type="submit" className="w-full">
            Publish Question Paper for Selected Year
          </Button>
        </form>
      </Dialog>
    </div>
  );
};

// --- EXAMINATIONS ---
interface AdminExamRow {
  _id: string;
  title: string;
  subject: string;
  targetYear?: string;
  mode: string;
  status: string;
  durationMinutes: number;
  totalMarks: number;
  assignedCandidateIds?: string[];
}

export const ExamsAdminPage: React.FC = () => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [questionSetName, setQuestionSetName] = useState('Default Assessment');
  const [subject, setSubject] = useState('Computer Science');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [assignExam, setAssignExam] = useState<AdminExamRow | null>(null);
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [examMsg, setExamMsg] = useState<string | null>(null);

  const examsQ = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => apiFetch<AdminExamRow[]>('/exams'),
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
    queryFn: () =>
      apiFetch<Array<{ _id: string; fullName: string; email: string; candidateCode?: string }>>(
        '/users?role=CANDIDATE',
      ),
  });

  const createExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const policyId = policiesQ.data?.[0]?._id;
    if (!policyId) {
      setExamMsg('Create a monitoring policy under AI Configuration before scheduling an exam.');
      return;
    }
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
    setExamMsg('Examination created and assigned.');
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  const togglePublish = async (id: string, status: string) => {
    await apiFetch(`/exams/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  const deleteExam = async (id: string, examTitle: string) => {
    if (!window.confirm(`Delete examination "${examTitle}" permanently?`)) return;
    await apiFetch(`/exams/${id}`, { method: 'DELETE' });
    setExamMsg(`Deleted examination "${examTitle}".`);
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  const openAssignModal = (exam: AdminExamRow) => {
    setAssignExam(exam);
    setSelectedCandidates(exam.assignedCandidateIds ?? []);
  };

  const saveAssignments = async () => {
    if (!assignExam) return;
    await apiFetch(`/exams/${assignExam._id}`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedCandidateIds: selectedCandidates }),
    });
    setExamMsg(`Updated candidate assignments (${selectedCandidates.length} candidates) for "${assignExam.title}".`);
    setAssignExam(null);
    void qc.invalidateQueries({ queryKey: ['admin-exams'] });
  };

  const [examTab, setExamTab] = useState<'sets' | 'exams'>('sets');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExamTab('sets')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              examTab === 'sets'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Question Bank Sets
          </button>
          <button
            type="button"
            onClick={() => setExamTab('exams')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              examTab === 'exams'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Published Examinations ({(examsQ.data ?? []).length})
          </button>
        </div>
        {examTab === 'exams' && (
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Create Examination
          </Button>
        )}
      </div>

      {examTab === 'sets' ? (
        <QuestionBankPage />
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold">Published Examinations & Scheduling</h1>
          </div>

      {examMsg && <AlertBanner tone="info" title="Examination Update" message={examMsg} />}

      <DataTable
        columns={[
          { key: 'title', header: 'Examination', render: (r) => <span className="font-medium">{r.title}</span> },
          { key: 'subject', header: 'Subject', render: (r) => r.subject },
          {
            key: 'year',
            header: 'Year',
            render: (r) => (
              <select
                value={r.targetYear || 'ALL'}
                onChange={async (e) => {
                  const targetYear = e.target.value;
                  await apiFetch(`/exams/${r._id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ targetYear }),
                  });
                  setExamMsg(`Updated "${r.title}" target year to ${targetYear === 'ALL' ? 'All Years' : targetYear}.`);
                  void qc.invalidateQueries({ queryKey: ['admin-exams'] });
                }}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="ALL">All Years</option>
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
              </select>
            ),
          },
          { key: 'mode', header: 'Mode', render: (r) => r.mode },
          { key: 'duration', header: 'Duration', render: (r) => `${r.durationMinutes} min` },
          {
            key: 'cands',
            header: 'Candidates',
            render: (r) => <span>{r.assignedCandidateIds?.length ?? 0} assigned</span>,
          },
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
              <div className="flex flex-nowrap items-center gap-2 whitespace-nowrap">
                <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => openAssignModal(r)}>
                  <Users className="h-3.5 w-3.5" /> Assign Candidates
                </Button>
                {r.status !== 'ACTIVE' && (
                  <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => void togglePublish(r._id, 'ACTIVE')}>
                    Activate
                  </Button>
                )}
                {r.status === 'ACTIVE' && (
                  <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => void togglePublish(r._id, 'COMPLETED')}>
                    Complete
                  </Button>
                )}
                <Button size="sm" variant="danger" className="whitespace-nowrap" onClick={() => void deleteExam(r._id, r.title)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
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

      <Dialog
        open={Boolean(assignExam)}
        onClose={() => setAssignExam(null)}
        title={assignExam ? `Assign Candidates — ${assignExam.title}` : 'Assign Candidates'}
        footer={
          <>
            <Button variant="outline" onClick={() => setAssignExam(null)}>
              Cancel
            </Button>
            <Button onClick={() => void saveAssignments()}>
              Save ({selectedCandidates.length} Selected)
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Select candidates permitted to attend this exam:</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedCandidates((candidatesQ.data ?? []).map((c) => c._id))}
                className="text-blue-600 font-medium hover:underline cursor-pointer"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedCandidates([])}
                className="text-slate-500 font-medium hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {(candidatesQ.data ?? []).map((c) => {
              const checked = selectedCandidates.includes(c._id);
              return (
                <label
                  key={c._id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm cursor-pointer hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedCandidates((prev) =>
                          checked ? prev.filter((id) => id !== c._id) : [...prev, c._id],
                        )
                      }
                    />
                    <div>
                      <p className="font-medium">{c.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {c.email} {c.candidateCode ? `• ${c.candidateCode}` : ''}
                      </p>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </Dialog>
        </div>
      )}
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
      apiFetch<
        Array<{
          _id: string;
          fullName: string;
          email: string;
          role: string;
          candidateCode?: string;
          isActive: boolean;
          latestSession?: {
            _id: string;
            examTitle: string;
            status: string;
            terminationReason?: string;
          } | null;
        }>
      >(`/users?role=${encodeURIComponent(roleFilter)}&q=${encodeURIComponent(q)}`),
  });

  const rescueSession = async (sessionId: string) => {
    await apiFetch(`/sessions/${sessionId}/rescue`, {
      method: 'POST',
      body: JSON.stringify({ extraMinutes: 10 }),
    });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

  const grantReexam = async (sessionId: string) => {
    await apiFetch(`/sessions/${sessionId}/reexam`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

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

  const removeUser = async (id: string, name: string) => {
    if (!window.confirm(`Remove ${name} permanently? This also removes their exam sessions.`)) return;
    await apiFetch(`/users/${id}`, { method: 'DELETE' });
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
            key: 'examStatus',
            header: 'Exam Session & Termination Reason',
            render: (r) => {
              const s = r.latestSession;
              if (!s) return <span className="text-xs text-slate-400">No session</span>;
              const isTerminated = s.status === 'TERMINATED' || s.status === 'TERMINATED_TECH';
              return (
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <StatusBadge
                      tone={isTerminated ? 'critical' : s.status === 'IN_PROGRESS' ? 'warning' : 'success'}
                      label={s.status}
                    />
                    <span className="text-xs text-slate-500">{s.examTitle}</span>
                  </div>
                  {s.terminationReason && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      Reason: {s.terminationReason}
                    </p>
                  )}
                </div>
              );
            },
          },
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
            render: (r) => {
              const s = r.latestSession;
              const canRescue = s && (s.status === 'TERMINATED' || s.status === 'TERMINATED_TECH' || s.status === 'PAUSED');
              return (
                <div className="flex flex-nowrap items-center gap-2 whitespace-nowrap">
                  {canRescue && (
                    <Button size="sm" variant="secondary" className="whitespace-nowrap" onClick={() => void rescueSession(s._id)}>
                      Exam Rescue (+10m)
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="whitespace-nowrap"
                    disabled={!s}
                    title={s ? 'Reset exam attempt so candidate can take the exam again' : 'No exam session to reset'}
                    onClick={() => s && void grantReexam(s._id)}
                  >
                    Re-Exam
                  </Button>
                  <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => void toggleActive(r._id, r.isActive)}>
                    {r.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button size="sm" variant="danger" className="whitespace-nowrap" onClick={() => void removeUser(r._id, r.fullName)}>
                    Remove
                  </Button>
                </div>
              );
            },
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
  const [search, setSearch] = useState('');
  const [previewItem, setPreviewItem] = useState<{
    evidenceId: string;
    eventId: string;
    sizeBytes: number;
    signedUrl: string;
    createdAt: string;
    candidateId?: { fullName: string; email?: string };
  } | null>(null);

  const evQ = useQuery({
    queryKey: ['evidence-vault'],
    queryFn: () =>
      apiFetch<Array<{ evidenceId: string; eventId: string; kind: string; sizeBytes: number; encrypted: boolean; signedUrl: string; createdAt: string; candidateId?: { fullName: string; email?: string } }>>('/evidence'),
  });

  const filtered = (evQ.data ?? []).filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.evidenceId.toLowerCase().includes(q) ||
      item.eventId.toLowerCase().includes(q) ||
      (item.candidateId?.fullName ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Encrypted Evidence Vault</h1>
          <p className="text-sm text-slate-500">
            Snapshots are encrypted at rest with AES-256-GCM and accessed exclusively via expiring signed URLs.
          </p>
        </div>
        <StatusBadge tone="info" label={`${filtered.length} Evidence Items`} />
      </div>

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Filter by candidate name, evidence ID, or event ID..."
        className="max-w-md"
      />

      {filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">No encrypted evidence snapshots match your filter.</Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.evidenceId} className="space-y-2.5">
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="block w-full overflow-hidden rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <img
                  src={`${API_BASE_URL.replace('/api/v1', '')}${item.signedUrl}`}
                  alt={`Evidence ${item.evidenceId}`}
                  className="aspect-video w-full rounded-lg bg-slate-950 object-cover transition hover:opacity-90"
                />
              </button>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{item.candidateId?.fullName ?? 'Candidate'}</span>
                <StatusBadge tone="success" label="AES-256 Encrypted" />
              </div>
              <p className="text-xs text-slate-500">
                Event: {item.eventId} • {(item.sizeBytes / 1024).toFixed(1)} KB •{' '}
                {new Date(item.createdAt).toLocaleString()}
              </p>
              <Button size="sm" variant="outline" className="w-full" onClick={() => setPreviewItem(item)}>
                <Eye className="h-3.5 w-3.5" /> Inspect Snapshot
              </Button>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={`Evidence Inspection — ${previewItem?.evidenceId ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {previewItem && (
          <div className="space-y-3 text-sm">
            <img
              src={`${API_BASE_URL.replace('/api/v1', '')}${previewItem.signedUrl}`}
              alt={`Evidence ${previewItem.evidenceId}`}
              className="w-full rounded-lg bg-slate-950 object-contain max-h-96"
            />
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
              <div><strong>Candidate:</strong> {previewItem.candidateId?.fullName ?? 'Candidate'}</div>
              <div><strong>Event ID:</strong> {previewItem.eventId}</div>
              <div><strong>Captured:</strong> {new Date(previewItem.createdAt).toLocaleString()}</div>
              <div><strong>Payload Size:</strong> {(previewItem.sizeBytes / 1024).toFixed(1)} KB</div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};

export const ResultsAdminPage: React.FC = () => {
  const [inspectSessionId, setInspectSessionId] = useState<string | null>(null);

  const resultsQ = useQuery({
    queryKey: ['admin-results'],
    queryFn: () =>
      apiFetch<Array<{ _id: string; sessionId: string; obtainedMarks: number; totalMarks: number; percentage: number; passed: boolean; published: boolean; integrityDetermination: string; candidateId?: { fullName: string; candidateCode?: string }; examId?: { title: string } }>>('/results'),
  });

  const inspectQ = useQuery({
    queryKey: ['inspect-result', inspectSessionId],
    enabled: Boolean(inspectSessionId),
    queryFn: () =>
      apiFetch<{
        sessionId: string;
        status: string;
        terminationReason?: string;
        candidate?: { fullName: string; email: string; candidateCode?: string };
        exam?: { title: string; subject: string; totalMarks: number };
        breakdown: Array<{
          questionId: string;
          title: string;
          prompt: string;
          type: string;
          section: string;
          marks: number;
          negativeMarks: number;
          candidateResponse: string;
          correctAnswer: string;
          isCorrect: boolean | null;
        }>;
      }>(`/results/${inspectSessionId}/inspect`),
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
          {
            key: 'inspect',
            header: 'Inspect',
            render: (r) => (
              <Button size="sm" variant="outline" onClick={() => setInspectSessionId(r.sessionId)}>
                <Eye className="h-3.5 w-3.5" /> Inspect Answers
              </Button>
            ),
          },
        ]}
        rows={resultsQ.data ?? []}
        keyExtractor={(r) => r._id}
      />

      <Dialog
        open={Boolean(inspectSessionId)}
        onClose={() => setInspectSessionId(null)}
        title={`Answer Inspection — ${inspectQ.data?.candidate?.fullName ?? ''}`}
        maxWidthClass="max-w-3xl"
      >
        {inspectQ.isLoading ? (
          <p className="text-sm text-slate-500">Loading candidate responses...</p>
        ) : inspectQ.data ? (
          <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <span>
                <strong>Exam:</strong> {inspectQ.data.exam?.title} ({inspectQ.data.exam?.subject})
              </span>
              <StatusBadge tone="info" label={`Session: ${inspectQ.data.status}`} />
            </div>
            {inspectQ.data.breakdown.map((q, idx) => (
              <Card key={q.questionId} className="space-y-2 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-blue-600">
                    Q{idx + 1} • {q.section} • {q.type} (+{q.marks}{q.negativeMarks > 0 ? ` / -${q.negativeMarks}` : ''})
                  </span>
                  <StatusBadge
                    tone={q.isCorrect === true ? 'success' : q.isCorrect === false ? 'critical' : 'neutral'}
                    label={q.isCorrect === true ? 'Correct' : q.isCorrect === false ? 'Incorrect' : 'Manual Review'}
                  />
                </div>
                <p className="text-sm font-medium">{q.title}</p>
                <div className="grid gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded border border-slate-200 p-2 dark:border-slate-800">
                    <span className="block text-slate-500">Candidate Selected:</span>
                    <strong className={q.isCorrect === false ? 'text-red-600' : 'text-slate-900 dark:text-slate-100'}>
                      {q.candidateResponse}
                    </strong>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50/50 p-2 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <span className="block text-emerald-700 dark:text-emerald-400">Correct Answer:</span>
                    <strong className="text-emerald-900 dark:text-emerald-200">{q.correctAnswer}</strong>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <p className="text-sm text-red-600">Unable to load session details.</p>
        )}
      </Dialog>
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

export const NotificationsAdminPage: React.FC = () => {
  const qc = useQueryClient();
  const notifsQ = useQuery({
    queryKey: ['admin-notifs'],
    queryFn: () =>
      apiFetch<Array<{ _id: string; title: string; message: string; category: string; read: boolean; createdAt: string }>>('/notifications'),
  });

  const markRead = async (id: string) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    void qc.invalidateQueries({ queryKey: ['admin-notifs'] });
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Notifications</h1>
      <DataTable
        columns={[
          { key: 'title', header: 'Title', render: (r) => <span className="font-medium">{r.title}</span> },
          { key: 'msg', header: 'Message', render: (r) => r.message },
          { key: 'cat', header: 'Category', render: (r) => <StatusBadge tone="info" label={r.category} /> },
          { key: 'st', header: 'Status', render: (r) => (r.read ? 'Read' : 'Unread') },
          {
            key: 'act',
            header: 'Action',
            render: (r) =>
              !r.read ? (
                <Button size="sm" variant="outline" onClick={() => void markRead(r._id)}>
                  Mark Read
                </Button>
              ) : null,
          },
        ]}
        rows={notifsQ.data ?? []}
        keyExtractor={(r) => r._id}
      />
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
