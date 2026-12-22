import bcrypt from 'bcryptjs';
import { DEFAULT_BRANDING, DEFAULT_MONITORING_RULES } from '@examguard/config';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { ExamModel } from './models/Exam.js';
import { MonitoringPolicyModel } from './models/MonitoringPolicy.js';
import { ExamCentreModel, NotificationModel, RegisteredDeviceModel } from './models/Operations.js';
import { OrganizationModel } from './models/Organization.js';
import { QuestionModel } from './models/Question.js';
import { UserModel } from './models/User.js';

export async function runSeed(): Promise<void> {
  await connectDatabase();

  let org = await OrganizationModel.findOne({ slug: 'demo-university' });
  if (!org) {
    org = await OrganizationModel.create({
      name: 'National Institute of Digital Assessments',
      slug: 'demo-university',
      type: 'UNIVERSITY',
      branding: {
        ...DEFAULT_BRANDING,
        organizationLegalName: 'National Institute of Digital Assessments',
      },
      departments: ['Computer Science', 'Engineering', 'Certifications'],
      retentionDays: 90,
      isActive: true,
    });
  }

  const passwordHash = await bcrypt.hash('ExamGuard@2026', 10);

  const seedUsers = [
    {
      email: 'superadmin@examguard.local',
      fullName: 'Aarav Mehta (Super Admin)',
      role: 'SUPER_ADMIN',
      department: 'Platform Governance',
    },
    {
      email: 'admin@examguard.local',
      fullName: 'Priya Nair (Org Admin)',
      role: 'ORG_ADMIN',
      department: 'Examination Cell',
    },
    {
      email: 'examiner@examguard.local',
      fullName: 'Dr. Vikram Rao (Examiner)',
      role: 'EXAMINER',
      department: 'Computer Science',
    },
    {
      email: 'invigilator@examguard.local',
      fullName: 'Neha Kulkarni (Invigilator)',
      role: 'INVIGILATOR',
      department: 'Proctoring Ops',
    },
    {
      email: 'candidate@examguard.local',
      fullName: 'Rohan Sharma (Candidate)',
      role: 'CANDIDATE',
      candidateCode: 'EG-2026-0101',
      department: 'Computer Science',
    },
    {
      email: 'candidate2@examguard.local',
      fullName: 'Ananya Verma (Candidate)',
      role: 'CANDIDATE',
      candidateCode: 'EG-2026-0102',
      department: 'Computer Science',
    },
    {
      email: 'support@examguard.local',
      fullName: 'Karthik Iyer (Tech Support)',
      role: 'TECH_SUPPORT',
      department: 'Infrastructure Support',
    },
  ] as const;

  const userMap = new Map<string, string>();
  for (const u of seedUsers) {
    let doc = await UserModel.findOne({ email: u.email });
    if (!doc) {
      doc = await UserModel.create({
        organizationId: org._id,
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        role: u.role,
        candidateCode: 'candidateCode' in u ? u.candidateCode : undefined,
        department: u.department,
        emailVerified: true,
        isActive: true,
      });
    }
    userMap.set(u.role === 'CANDIDATE' && u.email === 'candidate2@examguard.local' ? 'CANDIDATE_2' : u.role, doc._id.toString());
  }

  let centre = await ExamCentreModel.findOne({ organizationId: org._id, code: 'BLR-01' });
  if (!centre) {
    centre = await ExamCentreModel.create({
      organizationId: org._id,
      name: 'Bengaluru Assessment Centre A',
      code: 'BLR-01',
      city: 'Bengaluru',
      address: 'Tech Park Phase II, Electronic City',
      capacity: 120,
    });
  }

  let policy = await MonitoringPolicyModel.findOne({ organizationId: org._id, name: 'Standard Remote Proctoring Policy' });
  if (!policy) {
    policy = await MonitoringPolicyModel.create({
      organizationId: org._id,
      name: 'Standard Remote Proctoring Policy',
      version: 1,
      webcamRequired: true,
      microphoneRequired: true,
      fullscreenRequired: true,
      tabSwitchLimitWarning: 3,
      allowApprovedBreaks: true,
      maxBreakMinutes: 5,
      evidenceCaptureMode: 'EVENT_SNAPSHOT',
      continuousRecording: false,
      rules: DEFAULT_MONITORING_RULES,
      history: [{ version: 1, updatedBy: 'admin@examguard.local', note: 'Seeded default policy' }],
    });
  }

  const existingQuestions = await QuestionModel.find({ organizationId: org._id });
  let questionIds = existingQuestions.map((q) => q._id);

  if (existingQuestions.length === 0) {
    const examinerId = userMap.get('EXAMINER')!;
    const createdQuestions = await QuestionModel.insertMany([
      {
        organizationId: org._id,
        subject: 'Computer Science',
        category: 'Algorithms',
        difficulty: 'EASY',
        type: 'MCQ',
        title: 'Binary Search Time Complexity',
        prompt: 'What is the worst-case time complexity of binary search on a sorted array of n elements?',
        options: [
          { id: 'a', text: 'O(n)', isCorrect: false },
          { id: 'b', text: 'O(log n)', isCorrect: true },
          { id: 'c', text: 'O(n log n)', isCorrect: false },
          { id: 'd', text: 'O(1)', isCorrect: false },
        ],
        marks: 4,
        negativeMarks: 1,
        tags: ['algorithms', 'searching'],
        explanation: 'Binary search halves the search interval in each comparison step.',
        createdBy: examinerId,
      },
      {
        organizationId: org._id,
        subject: 'Computer Science',
        category: 'Operating Systems',
        difficulty: 'MEDIUM',
        type: 'MSQ',
        title: 'Deadlock Coffman Conditions',
        prompt: 'Select ALL necessary conditions for a deadlock to occur in a resource allocation system.',
        options: [
          { id: 'a', text: 'Mutual Exclusion', isCorrect: true },
          { id: 'b', text: 'Hold and Wait', isCorrect: true },
          { id: 'c', text: 'Preemption Allowed', isCorrect: false },
          { id: 'd', text: 'Circular Wait', isCorrect: true },
        ],
        marks: 6,
        negativeMarks: 0,
        tags: ['os', 'concurrency'],
        explanation: 'The four Coffman conditions are mutual exclusion, hold and wait, no preemption, and circular wait.',
        createdBy: examinerId,
      },
      {
        organizationId: org._id,
        subject: 'Computer Science',
        category: 'Security',
        difficulty: 'EASY',
        type: 'TRUE_FALSE',
        title: 'HTTPS Transport Encryption',
        prompt: 'True or False: TLS encrypts HTTP payloads in transit between client and server.',
        options: [
          { id: 'true', text: 'True', isCorrect: true },
          { id: 'false', text: 'False', isCorrect: false },
        ],
        marks: 2,
        negativeMarks: 0,
        tags: ['security', 'networking'],
        createdBy: examinerId,
      },
      {
        organizationId: org._id,
        subject: 'Computer Science',
        category: 'Networking',
        difficulty: 'MEDIUM',
        type: 'NUMERICAL',
        title: 'IPv4 Subnet Hosts',
        prompt: 'How many usable host IPv4 addresses are available in a /26 subnet?',
        correctAnswer: 62,
        tolerance: 0,
        marks: 4,
        negativeMarks: 0,
        tags: ['networking', 'cidr'],
        createdBy: examinerId,
      },
      {
        organizationId: org._id,
        subject: 'Computer Science',
        category: 'Programming',
        difficulty: 'MEDIUM',
        type: 'CODING',
        title: 'Sum of Even Numbers',
        prompt:
          'Write a program that reads space-separated integers from standard input and prints the sum of all even integers.',
        codingConfig: {
          allowedLanguages: ['javascript', 'python'],
          starterCode: {
            javascript:
              "const fs = require('fs');\nconst nums = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(nums.filter(n => n % 2 === 0).reduce((a, b) => a + b, 0));\n",
            python:
              "nums = [int(x) for x in input().split()]\nprint(sum(x for x in nums if x % 2 == 0))\n",
          },
          timeLimitMs: 2000,
          memoryLimitMb: 128,
          testCases: [
            { id: 'tc1', input: '1 2 3 4 5 6', expectedOutput: '12', isHidden: false, weight: 1 },
            { id: 'tc2', input: '11 13 15', expectedOutput: '0', isHidden: false, weight: 1 },
            { id: 'tc3', input: '10 20 33 40', expectedOutput: '70', isHidden: true, weight: 1 },
          ],
        },
        marks: 10,
        negativeMarks: 0,
        tags: ['coding', 'basics'],
        createdBy: examinerId,
      },
    ]);
    questionIds = createdQuestions.map((q) => q._id);
  }

  const existingExam = await ExamModel.findOne({ organizationId: org._id, title: 'CS-301 Mid-Term Secure Assessment' });
  if (!existingExam) {
    const now = Date.now();
    await ExamModel.create({
      organizationId: org._id,
      title: 'CS-301 Mid-Term Secure Assessment',
      description: 'Proctored technical assessment covering algorithms, OS, networking, security, and coding.',
      subject: 'Computer Science',
      mode: 'HYBRID',
      status: 'ACTIVE',
      durationMinutes: 45,
      startWindow: new Date(now - 3600 * 1000),
      endWindow: new Date(now + 7 * 86400 * 1000),
      totalMarks: 26,
      passingMarks: 12,
      negativeMarkingEnabled: true,
      randomizeQuestions: false,
      monitoringPolicyId: policy._id,
      monitoringPolicyVersion: policy.version,
      publishResultsImmediately: true,
      questionIds,
      centreIds: [centre._id],
      assignedCandidateIds: [userMap.get('CANDIDATE')!, userMap.get('CANDIDATE_2')!],
      assignedInvigilatorIds: [userMap.get('INVIGILATOR')!],
      createdBy: userMap.get('EXAMINER')!,
    });

    await NotificationModel.create({
      organizationId: org._id,
      userId: userMap.get('CANDIDATE')!,
      title: 'Assessment Assigned: CS-301 Mid-Term Secure Assessment',
      message: 'Complete your system compatibility check and calibration before starting.',
      category: 'EXAM_INVITE',
    });
  }

  await RegisteredDeviceModel.findOneAndUpdate(
    { deviceId: 'DESK-BLR01-WS04' },
    {
      $setOnInsert: {
        deviceId: 'DESK-BLR01-WS04',
        organizationId: org._id,
        centreId: centre._id,
        hostname: 'BLR01-STATION-04',
        platform: 'Windows 11',
        appVersion: '1.0.0',
        status: 'ONLINE',
        lastSyncAt: new Date(),
      },
    },
    { upsert: true },
  );

  console.log('[ExamGuard Seed] Development organization, users, question bank, policy, and exam seeded.');
}

if (process.argv[1]?.includes('seed')) {
  runSeed()
    .then(() => disconnectDatabase())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
