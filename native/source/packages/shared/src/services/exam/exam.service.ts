import type { StudentDto } from "../../student";
import { IHttpClient, HttpRequestConfig } from "../../api";
import { CreateExamDto, UpdateExamDto, ExamDto, ApplyGroupedExamQuestionsDto, CreateGroupedExamDto, GroupedExamDto, GroupedExamResultRow, SetGroupedExamParticipantDto, UpdateGroupedExamDto } from "../../exam";
import { PagedResponse } from "@fullstack/shared/types";

export class ExamService {
    constructor(private readonly httpClient: IHttpClient) { }

    async Create(dto: CreateExamDto, config?: HttpRequestConfig) {
        return this.httpClient.post<ExamDto>("/exams", dto, config);
    }

    async GetAll(query?: string, config?: HttpRequestConfig) {
        return this.httpClient.get<PagedResponse<ExamDto>>(`/exams${query ? `?${query}` : ""}`, config);
    }

    async GetById(id: string, config?: HttpRequestConfig) {
        return this.httpClient.get<ExamDto>(`/exams/${id}`, config);
    }

    async Update(id: string, dto: UpdateExamDto, config?: HttpRequestConfig) {
        return this.httpClient.put<ExamDto>(`/exams/${id}`, dto, config);
    }

    async Delete(id: string, config?: HttpRequestConfig) {
        return this.httpClient.delete<void>(`/exams/${id}`, config);
    }

    async listParticipants(examId: string, query?: string) {
        return this.httpClient.get<PagedResponse<StudentDto>>(`/exams/${examId}/participants${query ? `?${query}` : ""}`);
    }

    async listGroupedExams(courseId?: string) {
        return this.httpClient.get<GroupedExamDto[]>(`/grouped-exams${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`);
    }

    async createGroupedExam(dto: CreateGroupedExamDto) {
        return this.httpClient.post<GroupedExamDto>("/grouped-exams", dto);
    }

    async getGroupedExam(id: string) {
        return this.httpClient.get<GroupedExamDto>(`/grouped-exams/${id}`);
    }

    async updateGroupedExam(id: string, dto: UpdateGroupedExamDto) {
        return this.httpClient.put<GroupedExamDto>(`/grouped-exams/${id}`, dto);
    }

    async applyGroupedExamQuestions(id: string, dto: ApplyGroupedExamQuestionsDto) {
        return this.httpClient.post<{ updatedBookletIds: string[] }>(`/grouped-exams/${id}/apply-questions`, dto);
    }

    async getGroupedExamResults(id: string) {
        return this.httpClient.get<GroupedExamResultRow[]>(`/grouped-exams/${id}/results`);
    }

    async setGroupedExamParticipant(id: string, studentId: string, dto: SetGroupedExamParticipantDto) {
        return this.httpClient.put<void>(`/grouped-exams/${id}/participants/${studentId}`, dto);
    }

    async removeGroupedExamParticipant(id: string, studentId: string) {
        return this.httpClient.delete<void>(`/grouped-exams/${id}/participants/${studentId}`);
    }

    async deleteGroupedExam(id: string) {
        return this.httpClient.delete<void>(`/grouped-exams/${id}`);
    }

    async getPageSignedUrl(pageId: string, config?: HttpRequestConfig) {
        return this.httpClient.get<{ url: string }>(`/exams/pages/${pageId}/url`, config);
    }

}
