import { InstituteDto } from "../institute/institute.model";
import { ExamDto } from "../exam/exam.model";
import { StudentDto } from "../student/student.model";
import { UserDto } from "../account";

export interface CourseTopicDescriptionDto {
  topic: string;
  description: string;
}

export interface CourseDto {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
  defaultLanguage: string;
  isActive: boolean;
  topics?: string[];
  topicDescriptions?: CourseTopicDescriptionDto[];

  instituteId: string;
  institute?: InstituteDto;

  exams?: ExamDto[];
  students?: StudentDto[];
  teachers?: UserDto[];

  deletionTime?: number | null;
  deleterUserId?: string | null;
  creationTime?: number | null;
  creatorUserId?: string | null;
  lastModificationTime?: number | null;
  lastModifierUserId?: string | null;
}
