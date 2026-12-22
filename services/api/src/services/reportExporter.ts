import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export interface FinalIntegrityReportData {
  generatedAt: string;
  organizationName: string;
  examTitle: string;
  subject: string;
  candidateName: string;
  candidateCode: string;
  sessionStatus: string;
  startedAt?: string;
  submittedAt?: string;
  durationMinutes: number;
  scoreSummary?: {
    obtainedMarks: number;
    totalMarks: number;
    percentage: number;
    passed: boolean;
  };
  integrityDetermination: string;
  eventSummary: {
    totalAlerts: number;
    confirmedViolations: number;
    dismissedEvents: number;
    pendingReviews: number;
    technicalInterruptions: number;
  };
  incidents: Array<{
    eventId: string;
    eventType: string;
    timestamp: string;
    durationSeconds: number;
    confidence: number;
    severity: string;
    reviewStatus: string;
    reviewerNotes?: string;
  }>;
}

export async function generatePdfReport(report: FinalIntegrityReportData): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    doc.fontSize(18).fillColor('#0F172A').text('ExamGuard AI — Examination Integrity Report');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#64748B')
      .text(`Organization: ${report.organizationName} | Generated: ${report.generatedAt}`);
    doc.moveDown(1);

    doc.fontSize(12).fillColor('#0F172A').text('Assessment & Candidate Summary', { underline: true });
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(`Examination: ${report.examTitle} (${report.subject})`);
    doc.text(`Candidate: ${report.candidateName} (${report.candidateCode})`);
    doc.text(`Session Status: ${report.sessionStatus} | Duration: ${report.durationMinutes} min`);
    if (report.scoreSummary) {
      doc.text(
        `Result: ${report.scoreSummary.obtainedMarks}/${report.scoreSummary.totalMarks} (${report.scoreSummary.percentage}%) — ${report.scoreSummary.passed ? 'PASSED' : 'NOT PASSED'}`,
      );
    }
    doc.text(`Final Human-Reviewed Determination: ${report.integrityDetermination}`);
    doc.moveDown(0.8);

    doc.fontSize(12).fillColor('#0F172A').text('Monitoring Event Summary', { underline: true });
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(
      `Total Alerts: ${report.eventSummary.totalAlerts} | Confirmed Rule Violations: ${report.eventSummary.confirmedViolations} | Dismissed: ${report.eventSummary.dismissedEvents} | Pending Review: ${report.eventSummary.pendingReviews} | Technical Interruptions: ${report.eventSummary.technicalInterruptions}`,
    );
    doc.moveDown(0.4);
    doc
      .fontSize(9)
      .fillColor('#475569')
      .text('Note: AI-generated signals require human review and do not automatically establish malpractice.');
    doc.moveDown(0.8);

    doc.fontSize(12).fillColor('#0F172A').text('Incident Timeline', { underline: true });
    doc.moveDown(0.4);
    if (report.incidents.length === 0) {
      doc.fontSize(10).fillColor('#475569').text('No monitoring incidents recorded for this session.');
    } else {
      for (const inc of report.incidents) {
        doc
          .fontSize(9.5)
          .fillColor('#0F172A')
          .text(
            `• [${inc.timestamp}] ${inc.eventType} (${inc.durationSeconds}s, conf ${Math.round(inc.confidence * 100)}%) — Severity: ${inc.severity} — Review: ${inc.reviewStatus}`,
          );
        if (inc.reviewerNotes) {
          doc.fontSize(9).fillColor('#475569').text(`   Reviewer Note: ${inc.reviewerNotes}`);
        }
      }
    }

    doc.end();
  });
}

export function generateCsvReport(report: FinalIntegrityReportData): string {
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Event ID',
    'Exam',
    'Candidate Code',
    'Event Type',
    'Timestamp',
    'Duration (s)',
    'Confidence',
    'Severity',
    'Review Status',
    'Reviewer Notes',
  ];
  const rows = report.incidents.map((inc) =>
    [
      inc.eventId,
      report.examTitle,
      report.candidateCode,
      inc.eventType,
      inc.timestamp,
      inc.durationSeconds,
      inc.confidence,
      inc.severity,
      inc.reviewStatus,
      inc.reviewerNotes ?? '',
    ]
      .map(escape)
      .join(','),
  );
  return [headers.map(escape).join(','), ...rows].join('\n');
}

export async function generateExcelReport(report: FinalIntegrityReportData): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const summary = workbook.addWorksheet('Summary');
  summary.addRows([
    ['ExamGuard AI — Integrity Report'],
    ['Organization', report.organizationName],
    ['Examination', report.examTitle],
    ['Candidate', `${report.candidateName} (${report.candidateCode})`],
    ['Session Status', report.sessionStatus],
    ['Integrity Determination', report.integrityDetermination],
    ['Total Alerts', report.eventSummary.totalAlerts],
    ['Confirmed Violations', report.eventSummary.confirmedViolations],
    ['Dismissed Events', report.eventSummary.dismissedEvents],
    ['Technical Interruptions', report.eventSummary.technicalInterruptions],
  ]);

  const sheet = workbook.addWorksheet('Incidents');
  sheet.columns = [
    { header: 'Event ID', key: 'eventId', width: 24 },
    { header: 'Event Type', key: 'eventType', width: 24 },
    { header: 'Timestamp', key: 'timestamp', width: 26 },
    { header: 'Duration (s)', key: 'durationSeconds', width: 14 },
    { header: 'Confidence', key: 'confidence', width: 12 },
    { header: 'Severity', key: 'severity', width: 18 },
    { header: 'Review Status', key: 'reviewStatus', width: 20 },
    { header: 'Reviewer Notes', key: 'reviewerNotes', width: 36 },
  ];
  sheet.addRows(report.incidents);

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}
