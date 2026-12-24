import { z } from "zod";
import type { ExamDto } from "./exam.model";
import { createExamSchema, isWebAddressTitle } from "./exam.schemas";

const groupedExamTitle = z
  .string()
  .trim()
  .min(2)
  .max(200)
  .refine((value) => !isWebAddressTitle(value));
const bookletCode = z.string().trim().min(1).max(20);
const bookletMaxScore = createExamSchema.shape.maxScore.pipe(z.int32());
export const groupedExamQuestionModeSchema = z.enum(["same_order", "shuffled", "different"]);
export type GroupedExamQuestionMode = z.infer<typeof groupedExamQuestionModeSchema>;

export const createGroupedExamSchema = z.object({
  courseId: z.uuid(),
  title: groupedExamTitle,
  maxScore: bookletMaxScore,
  questionMode: groupedExamQuestionModeSchema.default("different"),
  booklets: z.array(z.object({
    code: bookletCode,
    sections: z.array(z.string().trim().min(1).max(100).nullable()).default([])
  })).min(1)
});

export const updateGroupedExamSchema = z.object({
  title: groupedExamTitle,
  questionMode: groupedExamQuestionModeSchema.optional(),
  newBooklets: z.array(z.object({ code: bookletCode, maxScore: bookletMaxScore })).default([])
});

export const applyGroupedExamQuestionsSchema = z.object({ sourceExamId: z.uuid() });
export type ApplyGroupedExamQuestionsDto = z.infer<typeof applyGroupedExamQuestionsSchema>;

export const setGroupedExamParticipantSchema = z.object({
  examId: z.uuid(),
  refreshSection: z.boolean().optional()
});

export type CreateGroupedExamDto = z.infer<typeof createGroupedExamSchema>;
export type UpdateGroupedExamDto = z.infer<typeof updateGroupedExamSchema>;
export type SetGroupedExamParticipantDto = z.infer<typeof setGroupedExamParticipantSchema>;

export interface GroupedExamDto {
  id: string;
  courseId: string;
  courseName: string;
  instituteId?: string;
  instituteName?: string;
  title: string;
  questionMode: GroupedExamQuestionMode;
  booklets: Array<Pick<ExamDto, "id" | "title" | "bookletCode" | "maxScore"> & {
    questionCount?: number;
    canReceiveQuestions?: boolean;
  }>;
  canDelete?: boolean;
}

export interface GroupedExamResultRow {
  studentId: string;
  primaryId: string;
  name: string;
  section: string | null;
  examId: string;
  bookletCode: string;
  score: number | null;
  maxScore: number;
  percentage: number | null;
  status: "pending" | "completed";
  assignmentLocked: boolean;
}
