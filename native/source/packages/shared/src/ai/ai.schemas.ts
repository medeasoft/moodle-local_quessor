import { z } from "zod";

export const runEvaluationSchema = z
  .object({
    studentIds: z.array(z.string().trim().min(1).max(100)).max(1000).optional(),
    bypassCache: z.boolean().optional(),
    reviewFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    approveAutoPoints: z.boolean().optional(),
    acknowledgeMissingAssessment: z.boolean().optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.studentIds && new Set(value.studentIds).size !== value.studentIds.length) {
      context.addIssue({ code: "custom", message: "studentIds must be unique", path: ["studentIds"] });
    }
  });

export type RunEvaluationDto = z.infer<typeof runEvaluationSchema>;

export type GradingPreflightIssueCode =
  | "parent_points_mismatch" | "unresolved_answer_key" | "missing_objective_answer"
  | "missing_source_page" | "target_points_mismatch" | "unmatched_student_pages"
  | "missing_open_assessment";

export interface GradingPreflightIssue {
  code: GradingPreflightIssueCode;
  severity: "blocker" | "warning";
  questionIds: string[];
  detail: string;
}

export interface GradingPreflightDto {
  examPaperId: string | null;
  fingerprint: string;
  autoPointsApproved: boolean;
  requiresAutoPointApproval: boolean;
  requiresMissingAssessmentAcknowledgement: boolean;
  gradeablePoints: number;
  targetPoints: number;
  issues: GradingPreflightIssue[];
  reviewItems: import("../question/question.model").AnswerKeyReviewItem[];
}
