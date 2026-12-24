import { IHttpClient, HttpRequestConfig } from "../../api";
import {
  CreateQuestionDto,
  UpdateQuestionDto,
  QuestionDto,
  GenerateQuestionAssessmentDto,
  GeneratedQuestionAssessmentDto,
  SuggestQuestionTopicsDto,
  ApplyQuestionTopicsDto,
  QuestionTopicSuggestionDto
} from "../../question";
import { PagedResponse } from "@fullstack/shared/types";

export interface ExtractQuestionsSyncResult {
  success: boolean;
  examPaperId: string;
  pageCount: number;
  pagesProcessed: number;
  questionsCount: number;
  answersCount: number;
  errors: string[];
}

export type ExtractQuestionsResult =
  | { success: boolean; jobCount: number; flowJobId: string; examPaperId: string }
  | ExtractQuestionsSyncResult;

export class QuestionService {
  async resolveAnswerKeyReview(examId: string, examPaperId: string, itemId: string, decision: "bound" | "irrelevant", questionId?: string) {
    return this.httpClient.post(`/exams/${examId}/ai/extract-questions/review/${examPaperId}/${itemId}`, { decision, questionId });
  }
  constructor(private readonly httpClient: IHttpClient) {}

  async Create(dto: CreateQuestionDto, config?: HttpRequestConfig) {
    return this.httpClient.post<QuestionDto>("/questions", dto, config);
  }

  async GetAll(query?: string, config?: HttpRequestConfig) {
    return this.httpClient.get<PagedResponse<QuestionDto>>(`/questions${query ? `?${query}` : ""}`, config);
  }

  async GetById(id: string, config?: HttpRequestConfig) {
    return this.httpClient.get<QuestionDto>(`/questions/${id}`, config);
  }

  async Update(id: string, dto: UpdateQuestionDto, config?: HttpRequestConfig) {
    return this.httpClient.put<QuestionDto>(`/questions/${id}`, dto, config);
  }

  async generateAssessment(dto: GenerateQuestionAssessmentDto, config?: HttpRequestConfig) {
    return this.httpClient.post<GeneratedQuestionAssessmentDto>("/questions/ai/generate-assessment", dto, config);
  }

  async suggestTopics(examId: string, dto: SuggestQuestionTopicsDto, config?: HttpRequestConfig) {
    return this.httpClient.post<{ suggestions: QuestionTopicSuggestionDto[] }>(
      `/questions/exam/${examId}/ai/suggest-topics`,
      dto,
      config
    );
  }

  async applyTopics(examId: string, dto: ApplyQuestionTopicsDto, config?: HttpRequestConfig) {
    return this.httpClient.put<void>(`/questions/exam/${examId}/topics`, dto, config);
  }

  async deleteAllForExam(examId: string, config?: HttpRequestConfig) {
    return this.httpClient.delete<{ deletedCount: number }>(`/questions/exam/${examId}`, config);
  }

  async Delete(id: string, config?: HttpRequestConfig) {
    return this.httpClient.delete<void>(`/questions/${id}`, config);
  }

  async extractQuestions(
    examId: string,
    questionFile: File,
    answerKeyFile?: File,
    config?: HttpRequestConfig & { sync?: boolean; acknowledgeGradedImpact?: boolean }
  ) {
    const formData = new FormData();
    formData.append("questionFile", questionFile);
    if (answerKeyFile) {
      formData.append("answerKeyFile", answerKeyFile);
    }
    if (config?.sync) {
      formData.append("sync", "true");
    }
    if (config?.acknowledgeGradedImpact) {
      formData.append("acknowledgeGradedImpact", "true");
    }
    return this.httpClient.post<ExtractQuestionsResult>(`/exams/${examId}/ai/extract-questions`, formData, {
      ...config,
      headers: {
        ...config?.headers,
        "Content-Type": "multipart/form-data"
      }
    });
  }

  async getExtractionStatus(examId: string, examPaperId: string, config?: HttpRequestConfig) {
    return this.httpClient.get<{
      status: "pending" | "processing" | "completed" | "partial" | "failed" | "canceled";
      progress: number;
      totalPages: number;
      progressAvailable: boolean;
      questionsCount?: number;
      answersCount?: number;
      lastError?: string;
      progressDetail?: { currentPage: number; totalPages: number; stage: string };
      meta?: any;
      files: Array<{ type: string; name?: string; pages: number }>;
      pageSummary?: { questions: { total: number; succeeded: number; failed: number; skipped: number }; answerKey: { total: number; succeeded: number; failed: number; skipped: number } };
    }>(`/exams/${examId}/ai/extract-questions/status/${examPaperId}`, config);
  }

  async getActiveExtraction(examId: string, config?: HttpRequestConfig) {
    return this.httpClient.get<{
      examPaperId: string;
      status: "pending" | "processing" | "completed" | "partial" | "failed" | "canceled";
      progress: number;
      totalPages: number;
      failedPages: number;
      questionsCount: number;
      answersCount: number;
      progressAvailable: boolean;
      currentPhase: string;
      lastError?: string;
      questionsReady: boolean;
      files: Array<{ type: string; name?: string; pages: number }>;
      pageSummary?: { questions: { total: number; succeeded: number; failed: number; skipped: number }; answerKey: { total: number; succeeded: number; failed: number; skipped: number } };
    } | null>(`/exams/${examId}/ai/extract-questions/active`, config);
  }

  async cancelExtraction(examId: string, examPaperId: string) {
    return this.httpClient.post(`/exams/${examId}/ai/extract-questions/cancel/${examPaperId}`, {});
  }

  async retryFailedExtractionPages(examId: string, examPaperId: string, acknowledgeGradedImpact = false) {
    return this.httpClient.post(`/exams/${examId}/ai/extract-questions/retry/${examPaperId}`, {
      acknowledgeGradedImpact
    });
  }

  async extractSingleQuestion(examId: string, file: File, pageNumber?: number, config?: HttpRequestConfig) {
    const formData = new FormData();
    formData.append("file", file);
    if (pageNumber !== undefined) {
      formData.append("pageNumber", String(pageNumber));
    }
    return this.httpClient.post<{
      text: string;
      questionGradingInstructions: string | null;
      type: string;
      point: number;
      correctAnswer: string | null;
      name: string;
    }>(`/exams/${examId}/ai/extract-questions/single`, formData, {
      ...config,
      headers: {
        ...config?.headers,
        "Content-Type": "multipart/form-data"
      }
    });
  }
}
