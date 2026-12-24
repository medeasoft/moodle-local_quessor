export interface AdminStatsDto {
  totalInstitutes: number;
  totalUsers: number;
  totalExams: number;
  totalStudents: number;
  monthlyGrowth: {
    institutes: number;
    users: number;
  };
  recentInstitutes: RecentInstituteDto[];
  activityChart: ChartDataPoint[];
}

export const QUEUE_MONITOR_STATES = ["active", "waiting", "delayed", "failed", "completed"] as const;
export type QueueMonitorState = (typeof QUEUE_MONITOR_STATES)[number];

export interface QueueMonitorSnapshotDto {
  checkedAt: number;
  redis: { ok: boolean; latencyMs: number | null };
  queues: QueueMonitorQueueDto[];
  jobs: QueueMonitorJobDto[];
}

export interface QueueMonitorQueueDto {
  name: string;
  workers: number | null;
  counts: Record<QueueMonitorState, number> | null;
}

export interface QueueMonitorJobDto {
  id: string;
  queue: string;
  name: string;
  fileType: "QUESTION" | "ANSWER_KEY" | null;
  actorName: string | null;
  source: "moodle" | null;
  instituteName: string | null;
  examId: string | null;
  examTitle: string | null;
  time: number;
  failure: QueueMonitorFailureDto | null;
}

export type QueueMonitorFailureReason =
  | "invalidJob"
  | "invalidResponse"
  | "providerRejected"
  | "providerBilling"
  | "rateLimited"
  | "timeout"
  | "stalled"
  | "creditReservation"
  | "document"
  | "recipient"
  | "unknown";

export interface QueueMonitorFailureDto {
  reason: QueueMonitorFailureReason;
  code: string | null;
  attemptsMade: number;
  maxAttempts: number;
  startedAt: number | null;
  finishedAt: number | null;
  page: number | null;
}

export interface InstituteStatsDto {
  totalCourses: number;
  totalExams: number;
  totalStudents: number;
  totalTeachers: number;
  pendingGradings: number;
  completedGradings: number;
  averageScore: number;
  recentExams: RecentExamDto[];
  performanceChart: PerformanceChartDataPoint[];
}

export interface MemberStatsDto {
  assignedCourses: number;
  courses: MemberCourseDto[];
  totalExams: number;
  pendingGradings: number;
  completedGradings: number;
  latestExamId?: string;
  recentGradings: RecentGradingDto[];
  activityChart: ChartDataPoint[];
}

export interface MemberCourseDto {
  id: string;
  name: string;
  examCount: number;
  pendingCount: number;
}

export interface RecentInstituteDto {
  id: string;
  name: string;
  createdAt: number;
}

export interface RecentExamDto {
  id: string;
  title: string;
  courseName?: string;
  createdAt: number;
}

export interface RecentGradingDto {
  id: string;
  examTitle?: string;
  studentName: string;
  score: number | null;
  gradedAt: number;
}

export interface ChartDataPoint {
  date: string;
  count: number;
  [key: string]: any;
}

export interface PerformanceChartDataPoint {
  date: string;
  avgScore: number;
  count: number;
  [key: string]: any;
}
