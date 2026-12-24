import { z } from "zod";

export const FEEDBACK_LANGUAGE_CODES = ["tr", "en", "bg", "ka", "ro"] as const;
export type FeedbackLanguageCode = (typeof FEEDBACK_LANGUAGE_CODES)[number];
export const DEFAULT_FEEDBACK_LANGUAGE: FeedbackLanguageCode = "tr";
export const DEFAULT_EXAM_MAX_SCORE = 100;
export const DEFAULT_SCORE_INCREMENT = 0.5;
export const feedbackLanguageSchema = z.enum(FEEDBACK_LANGUAGE_CODES);

export const EXAM_TARGET_LEVELS = [
  "general",
  "primary",
  "middle",
  "high_school",
  "undergraduate",
  "graduate",
  "professional"
] as const;
export type ExamTargetLevel = (typeof EXAM_TARGET_LEVELS)[number];

export function parseFeedbackLanguage(value: string | null | undefined): FeedbackLanguageCode {
  const normalized = value?.trim().toLowerCase();
  if (normalized && (FEEDBACK_LANGUAGE_CODES as readonly string[]).includes(normalized)) {
    return normalized as FeedbackLanguageCode;
  }
  return DEFAULT_FEEDBACK_LANGUAGE;
}

/** Browser autofill has stored the page address as an exam title. */
export const isWebAddressTitle = (value: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(value.trim());

const examTitle = z
  .string()
  .min(2, "exam_title_min")
  .max(255, "exam_title_max")
  .refine((value) => !isWebAddressTitle(value), "exam_title_url");

export const createExamSchema = z.object({
  title: examTitle,
  maxScore: z.coerce.number().int().min(0, "exam_max_score_min").default(DEFAULT_EXAM_MAX_SCORE),
  targetLevel: z.string().optional().nullable(),
  topics: z.array(z.string().trim().min(1).max(100, "course_topic_name_max")).max(50, "course_topics_count_max").optional(),
  examGradingInstructions: z.string().optional().nullable(),
  feedbackLanguage: feedbackLanguageSchema.optional(),
  scoreIncrement: z.coerce.number().positive().default(DEFAULT_SCORE_INCREMENT),
  courseId: z.string({ error: "course_required" }).min(1, "course_required").uuid("course_uuid_invalid")
});

export const updateExamSchema = z.object({
  title: examTitle.optional(),
  maxScore: z.coerce.number().int().min(0, "exam_max_score_min").optional(),
  targetLevel: z.string().optional().nullable(),
  topics: z.array(z.string().trim().min(1).max(100, "course_topic_name_max")).max(50, "course_topics_count_max").optional(),
  sections: z.array(z.object({
    id: z.uuid(),
    title: z.string().trim().min(1).max(120),
    instructions: z.string().trim().max(2000).optional()
  })).max(50).refine(sections => new Set(sections.map(section => section.id)).size === sections.length).optional(),
  examGradingInstructions: z.string().optional().nullable(),
  feedbackLanguage: feedbackLanguageSchema.optional(),
  scoreIncrement: z.coerce.number().positive().optional()
});

export type CreateExamDto = z.infer<typeof createExamSchema>;
export type UpdateExamDto = z.infer<typeof updateExamSchema>;
