import { z } from "zod";
import { DEFAULT_FEEDBACK_LANGUAGE, feedbackLanguageSchema } from "../exam/exam.schemas";

export const createCourseSchema = z.object({
  name: z.string().min(2, "course_name_min").max(255, "course_name_max"),
  description: z.string().max(1000, "course_description_max").optional(),
  code: z.string().max(50, "course_code_max").optional(),
  defaultLanguage: feedbackLanguageSchema.default(DEFAULT_FEEDBACK_LANGUAGE),
  isActive: z.boolean().default(true),
  topics: z.array(z.string().trim().min(1).max(100, "course_topic_name_max")).max(50, "course_topics_count_max").optional(),
  teacherIds: z.array(z.uuid("teacher_uuid_invalid")).optional()
});

export const updateCourseSchema = z.object({
  name: z.string().min(2, "course_name_min").max(255, "course_name_max").optional(),
  description: z.string().max(1000, "course_description_max").optional(),
  code: z.string().max(50, "course_code_max").optional(),
  defaultLanguage: feedbackLanguageSchema.optional(),
  isActive: z.boolean().optional(),
  topics: z.array(z.string().trim().min(1).max(100, "course_topic_name_max")).max(50, "course_topics_count_max").optional(),
  topicDescriptions: z.array(z.object({
    topic: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(250, "course_topic_description_max")
  })).max(50, "course_topic_descriptions_count_max").optional(),
  teacherIds: z.array(z.uuid("teacher_uuid_invalid")).optional()
});

export const transferCourseSchema = z.object({
  targetInstituteId: z.uuid("institute_uuid_invalid")
});

export type CreateCourseDto = z.infer<typeof createCourseSchema>;
export type UpdateCourseDto = z.infer<typeof updateCourseSchema>;
export type TransferCourseDto = z.infer<typeof transferCourseSchema>;
