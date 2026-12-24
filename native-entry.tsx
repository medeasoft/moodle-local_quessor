/* This file is part of Moodle - http://moodle.org/.
 *
 * Moodle is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * @copyright 2026 Medeasoft
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_FEEDBACK_LANGUAGE,
  QuestionType,
  parseFeedbackLanguage,
  type AnswerDto,
  type ExamPdfWithFlowLayer,
  type FeedbackLanguageCode,
  type QuestionDto
} from "@fullstack/shared";
import {
  SharedEvaluationWizardProvider,
  createEvaluationServices,
  useSharedEvaluationData,
  useSharedEvaluationWizard,
  type EvaluationServices,
  type EvaluationWizardStep
} from "@quessor/evaluation-ui";
import {
  bootstrapMoodleEvaluation,
  createMoodleHttpClient,
  refreshMoodleGrades,
  publishMoodleGrades,
  startMoodleEvaluation,
  syncMoodleSubmission,
  type MoodleHttpClientOptions,
  type MoodleSubmissionSummary
} from "./moodle-http-client";
import { Check, ChevronRight, LoaderCircle, Minus, X } from "lucide-react";

interface NativeConfig extends MoodleHttpClientOptions {
  labels: Record<string, string>;
  questionSourceAttached?: boolean;
}

const MOODLE_EVALUATION_STEPS: EvaluationWizardStep[] = ["questions", "evaluation-criteria", "preview"];
const SUBMISSION_IMPORT_CONCURRENCY = 8;

declare global {
  interface Window {
    QuessorEvaluation?: { mount: (selector: string) => void };
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15_000, refetchOnWindowFocus: false }
  }
});

function mount(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element || element.dataset.qevMounted === "1" || !element.dataset.config) return;
  const config = JSON.parse(element.dataset.config) as NativeConfig;
  element.dataset.qevMounted = "1";
  createRoot(element).render(
    <QueryClientProvider client={queryClient}>
      <MoodleEvaluationBootstrap config={config} />
    </QueryClientProvider>
  );
}

function MoodleEvaluationBootstrap({ config }: { config: NativeConfig }) {
  const [bootstrap, setBootstrap] = useState<Awaited<ReturnType<typeof bootstrapMoodleEvaluation>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);
  const requestedStep = window.location.hash.replace(/^#/, "") as EvaluationWizardStep;
  const initialStep = requestedStep === "result" ? "preview" : requestedStep;
  const [currentStep, setCurrentStep] = useState<EvaluationWizardStep>(
    MOODLE_EVALUATION_STEPS.includes(initialStep) ? initialStep : "questions"
  );
  const client = useMemo(() => createMoodleHttpClient(config), [config]);
  const services = useMemo(() => createEvaluationServices(client), [client]);
  const refreshGrades = useCallback(async () => {
    const result = await refreshMoodleGrades(config);
    setBootstrap((current) => (current ? { ...current, submissions: result.submissions } : current));
    return result;
  }, [config]);
  const publishGrades = useCallback(
    async (ids: string[], includeFeedback: boolean) => {
      const result = await publishMoodleGrades(config, ids, includeFeedback);
      setBootstrap((current) => (current ? { ...current, submissions: result.submissions } : current));
      return result;
    },
    [config]
  );

  useEffect(() => {
    let active = true;
    const loadAndPrepare = async () => {
      let current = await bootstrapMoodleEvaluation(config);
      if (!active) return;
      setBootstrap(current);
      let completed = Math.max(0, current.expectedReadySubmissions - current.remainingReadySubmissions);
      setImportProgress({ current: completed, total: current.expectedReadySubmissions });

      for (let round = 0; round < 120; round += 1) {
        if (!active) return;
        const pendingIds = current.pendingSubmissionUserIds;
        if (pendingIds.length > 0) {
          let cursor = 0;
          let importedThisRound = 0;
          const importErrors: unknown[] = [];
          const workers = Array.from(
            { length: Math.min(SUBMISSION_IMPORT_CONCURRENCY, pendingIds.length) },
            async () => {
              while (active) {
                const index = cursor++;
                if (index >= pendingIds.length) return;
                try {
                  await syncMoodleSubmission(config, pendingIds[index]);
                  importedThisRound += 1;
                  setImportProgress({
                    current: Math.min(current.expectedReadySubmissions, completed + importedThisRound),
                    total: current.expectedReadySubmissions,
                  });
                } catch (reason) {
                  importErrors.push(reason);
                }
              }
            },
          );
          await Promise.all(workers);
          if (!active) return;
          if (importErrors.length > 0) throw importErrors[0];
        } else if (current.pendingConversions > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
          if (!active) return;
        } else {
          setImportProgress(null);
          return;
        }

        current = await bootstrapMoodleEvaluation(config);
        if (!active) return;
        setBootstrap(current);
        completed = Math.max(0, current.expectedReadySubmissions - current.remainingReadySubmissions);
        setImportProgress({ current: completed, total: current.expectedReadySubmissions });
        if (pendingIds.length > 0 && current.pendingSubmissionUserIds.length >= pendingIds.length) {
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
        }
      }
      if (active) {
        setError(config.labels.submissionImportFailed);
      }
    };
    loadAndPrepare().catch((reason) => active && setError(readErrorMessage(reason, config.labels.loadError)));
    return () => {
      active = false;
    };
  }, [config]);

  if (error) return <NativeState kind="error" message={`${config.labels.loadError}: ${error}`} />;
  if (!bootstrap) return <NativeState kind="loading" message={config.labels.loading} />;
  if (bootstrap.pendingSubmissionUserIds.length > 0 || bootstrap.pendingConversions > 0) {
    const progress = importProgress ?? {
      current: Math.max(0, bootstrap.expectedReadySubmissions - bootstrap.remainingReadySubmissions),
      total: bootstrap.expectedReadySubmissions,
    };
    return (
      <SubmissionImportState
        title={config.labels.submissionImportTitle}
        progress={config.labels.submissionImportProgress
          .replace("{current}", String(progress.current))
          .replace("{expected}", String(progress.total))}
        current={progress.current}
        total={progress.total}
        pendingConversions={bootstrap.pendingConversions}
        conversionMessage={config.labels.submissionConversionPending}
      />
    );
  }

  const navigate = (step: EvaluationWizardStep) => {
    setCurrentStep(step);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${step}`);
  };
  return (
    <SharedEvaluationWizardProvider
      examId={bootstrap.examId}
      currentStep={currentStep}
      onNavigate={navigate}
      services={services}
      steps={MOODLE_EVALUATION_STEPS}
      includeStudentPages={false}
      onBlockedStep={() => setNotice(config.labels.stepUnavailable)}
      onDataError={(reason) => setError(readErrorMessage(reason, config.labels.loadError))}
    >
      {notice && (
        <div className="qev-native-notice" role="status">
          <span>{notice}</span>
          <button type="button" aria-label={config.labels.cancel} onClick={() => setNotice(null)}>
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      )}
      <MoodleEvaluationWizard
        services={services}
        courseName={bootstrap.courseName}
        activityName={bootstrap.activityName}
        submissions={bootstrap.submissions}
        importsPending={false}
        startEvaluation={() => startMoodleEvaluation(config)}
        refreshGrades={refreshGrades}
        publishGrades={publishGrades}
        labels={config.labels}
        questionSourceAttached={config.questionSourceAttached === true}
        questionExtractionPaperId={bootstrap.questionExtractionPaperId}
        sesskey={config.sesskey}
      />
    </SharedEvaluationWizardProvider>
  );
}

function SubmissionImportState({
  title,
  progress,
  current,
  total,
  pendingConversions,
  conversionMessage,
}: {
  title: string;
  progress: string;
  current: number;
  total: number;
  pendingConversions: number;
  conversionMessage: string;
}) {
  return (
    <div className="qev-native-import-state" role="status" aria-live="polite">
      <span className="qev-native-import-state__icon">
        <LoaderCircle size={42} className="qev-progress-spinner" aria-hidden="true" />
      </span>
      <h2>{title}</h2>
      <p>{progress}</p>
      <progress value={current} max={Math.max(total, 1)} aria-valuetext={progress} />
      {pendingConversions > 0 && <p className="qev-native-import-state__detail">
        {conversionMessage.replace("{count}", String(pendingConversions))}
      </p>}
    </div>
  );
}

function NativeState({ kind, message }: { kind: "loading" | "error"; message: string }) {
  return (
    <div className={`qev-native-state qev-native-state-${kind}`}>
      {kind === "loading" && <span className="qev-native-spinner" />}
      <span>{message}</span>
    </div>
  );
}

function MoodleEvaluationWizard({
  services,
  courseName,
  activityName,
  submissions,
  importsPending,
  startEvaluation,
  refreshGrades,
  publishGrades,
  labels,
  questionSourceAttached,
  questionExtractionPaperId,
  sesskey
}: {
  services: EvaluationServices;
  courseName: string;
  activityName: string;
  submissions: MoodleSubmissionSummary;
  importsPending: boolean;
  startEvaluation: () => Promise<{ state: "evaluating"; queuedSubmissionCount: number }>;
  refreshGrades: () => Promise<unknown>;
  publishGrades: (ids: string[], includeFeedback: boolean) => Promise<unknown>;
  labels: Record<string, string>;
  questionSourceAttached: boolean;
  questionExtractionPaperId: string | null;
  sesskey: string;
}) {
  const data = useSharedEvaluationData();
  return (
    <section className="qev-native-wizard qev-native-one-page">
      <header className="qev-native-header">
        <div>
          <span className="qev-native-course-name">{courseName}</span>
          <h2>{activityName}</h2>
          <p>{labels.subtitle}</p>
        </div>
        <div className="qev-native-overview" aria-label={labels.steps}>
          <div>
            <strong>{data.questions.length}</strong>
            <span>{labels.questions}</span>
          </div>
          <div>
            <strong>{submissions.total}</strong>
            <span>{labels.students}</span>
          </div>
        </div>
      </header>
      <main className="qev-native-one-page-content">
        <section className="qev-native-one-page-configuration" aria-label={labels.steps}>
          <details className="qev-native-one-page-panel" open={data.questions.length === 0}>
            <summary>
              <span>1</span>
              <div>
                <strong>{labels.questions}</strong>
                <small>
                  {data.questions.length} {labels.questions}
                </small>
              </div>
              <span className="qev-native-panel-toggle">{labels.openPanel}</span>
              <ChevronRight size={17} aria-hidden="true" />
            </summary>
            <div className="qev-native-one-page-panel-body">
              <QuestionsStep
                services={services}
                labels={labels}
                questionSourceAttached={questionSourceAttached}
                questionExtractionPaperId={questionExtractionPaperId}
                sesskey={sesskey}
              />
            </div>
          </details>
          <details className="qev-native-one-page-panel">
            <summary>
              <span>2</span>
              <div>
                <strong>{labels.criteria}</strong>
                <small>{labels.criteriaDescription}</small>
              </div>
              <span className="qev-native-panel-toggle">{labels.openPanel}</span>
              <ChevronRight size={17} aria-hidden="true" />
            </summary>
            <div className="qev-native-one-page-panel-body">
              <CriteriaStep services={services} labels={labels} />
            </div>
          </details>
        </section>
        <section className="qev-native-one-page-evaluation" aria-label={labels.preview}>
          <div className="qev-native-one-page-section-title">
            <span>3</span>
            <div>
              <strong>{labels.preview}</strong>
              <small>{labels.combinedEvaluationDescription}</small>
            </div>
          </div>
          <PreviewStep
            services={services}
            submissions={submissions}
            importsPending={importsPending}
            startEvaluation={startEvaluation}
            refreshGrades={refreshGrades}
            publishGrades={publishGrades}
            labels={labels}
          />
        </section>
      </main>
    </section>
  );
}

type QuestionDraft = {
  name: string;
  text: string;
  order: string;
  point: string;
  type: QuestionType;
  correctAnswer: string;
  criteria: string;
  contextText: string;
};

function draftOrderValue(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const order = Number(value);
  return order >= 1 ? order : null;
}

function draftPointValue(value: string): number | null {
  if (!/^\d+(\.\d+)?$/.test(value.trim())) return null;
  const point = Number(value);
  return Number.isFinite(point) && point >= 0 ? point : null;
}

function mutationErrorMessage(error: unknown, fallback: string): string {
  return readErrorMessage(error, fallback);
}

function readErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error.trim();
  if (!error || typeof error !== "object") return fallback;

  const value = error as Record<string, unknown>;
  const response = value.response && typeof value.response === "object"
    ? value.response as Record<string, unknown>
    : null;
  const responseData = response?.data && typeof response.data === "object"
    ? response.data as Record<string, unknown>
    : null;
  const exception = value.exception && typeof value.exception === "object"
    ? value.exception as Record<string, unknown>
    : null;
  const responseException = responseData?.exception && typeof responseData.exception === "object"
    ? responseData.exception as Record<string, unknown>
    : null;
  const errorData = value.error && typeof value.error === "object"
    ? value.error as Record<string, unknown>
    : responseData?.error && typeof responseData.error === "object"
      ? responseData.error as Record<string, unknown>
      : null;
  const errors = errorData?.errors;
  const candidates = [
    value.message,
    responseData?.message,
    value.error,
    responseData?.error,
    Array.isArray(errors) ? errors[0] : null,
    errorData?.message,
    exception?.error,
    exception?.message,
    responseException?.error,
    responseException?.message,
    value.errorcode,
  ];
  const message = candidates.find((candidate): candidate is string =>
    typeof candidate === "string" && candidate.trim() !== ""
  );
  if (message) return message.trim();

  try {
    const serialized = JSON.stringify(error);
    return serialized && serialized !== "{}" ? serialized.slice(0, 500) : fallback;
  } catch {
    return fallback;
  }
}

function safeNativeLabel(labels: Record<string, string>, key: string, fallback: string): string {
  const value = labels[key];
  return value && !/^\[\[.+\]\]$/.test(value) ? value : fallback;
}

function QuestionsStep({
  services,
  labels,
  questionSourceAttached,
  questionExtractionPaperId,
  sesskey
}: {
  services: EvaluationServices;
  labels: Record<string, string>;
  questionSourceAttached: boolean;
  questionExtractionPaperId: string | null;
  sesskey: string;
}) {
  const wizard = useSharedEvaluationWizard();
  const data = useSharedEvaluationData();
  const client = useQueryClient();
  const [editing, setEditing] = useState<QuestionDto | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [rubricUploadOpen, setRubricUploadOpen] = useState(false);
  const [openContexts, setOpenContexts] = useState<Set<string>>(new Set());
  const [rubricFile, setRubricFile] = useState<File | null>(null);
  const [rubricPage, setRubricPage] = useState("1");
  const [draft, setDraft] = useState<QuestionDraft>({
    name: "",
    text: "",
    order: "1",
    point: "0",
    type: QuestionType.ESSAY,
    correctAnswer: "",
    criteria: "",
    contextText: ""
  });
  const sharedContextLabel = safeNativeLabel(labels, "sharedContext", "Ortak metin");
  const showSharedContextLabel = safeNativeLabel(labels, "showSharedContext", "Ortak metni göster");
  const hideSharedContextLabel = safeNativeLabel(labels, "hideSharedContext", "Ortak metni gizle");
  const sharedContexts = useMemo(() => {
    const contexts = new Map<string, { id: string; text: string; questionCount: number }>();
    for (const question of data.questions) {
      const id = question.context?.id;
      const text = question.context?.text?.trim();
      if (!id || !text) continue;
      const context = contexts.get(id);
      if (context) context.questionCount += 1;
      else contexts.set(id, { id, text, questionCount: 1 });
    }
    return Array.from(contexts.values());
  }, [data.questions]);
  const gradableQuestionCount = data.questions.filter((question) => !question.isGroup).length;
  const groupInstructionCount = data.questions.length - gradableQuestionCount;
  const extractionStatusQuery = useQuery({
    queryKey: ["question-extraction-status", wizard.examId, questionExtractionPaperId],
    queryFn: async () => {
      const response = await services.questionService.getExtractionStatus(wizard.examId, questionExtractionPaperId!);
      return response.data;
    },
    enabled: Boolean(questionExtractionPaperId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "completed" || status === "partial" || status === "failed" ? false : 2000;
    }
  });
  const extractionStatus = extractionStatusQuery.data?.status;
  // A legacy attempt may have persisted its source hash before an ExamPaper
  // could be created. With no paper id there is nothing to poll, so show the
  // actionable no-questions/retry state instead of an endless spinner.
  const extractionFinished =
    !questionExtractionPaperId || extractionStatus === "completed" || extractionStatus === "partial" || extractionStatus === "failed";
  useEffect(() => {
    if (data.questions.length > 0 || extractionFinished) return;
    const timer = window.setInterval(() => {
      void client.invalidateQueries({ queryKey: ["questions", wizard.examId] });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [client, data.questions.length, extractionFinished, wizard.examId]);

  useEffect(() => {
    if (extractionStatus === "completed" || extractionStatus === "partial") {
      void client.invalidateQueries({ queryKey: ["questions", wizard.examId] });
    }
    if (extractionStatus === "partial") {
      const summary = extractionStatusQuery.data?.pageSummary;
      const title = safeNativeLabel(labels, "extractionPartial", "Question extraction completed partially");
      const summaryTemplate = safeNativeLabel(
        labels,
        "extractionPartialSummary",
        "Question pages: {questionSucceeded}/{questionTotal} succeeded; answer-key pages: {answerSucceeded}/{answerTotal} succeeded."
      );
      const message = summary
        ? `${title}. ${summaryTemplate
            .replace("{questionSucceeded}", String(summary.questions.succeeded))
            .replace("{questionTotal}", String(summary.questions.total))
            .replace("{answerSucceeded}", String(summary.answerKey.succeeded))
            .replace("{answerTotal}", String(summary.answerKey.total))}`
        : title;
      setNotice({ kind: "error", text: message });
    }
  }, [client, extractionStatus, extractionStatusQuery.data, wizard.examId]);

  const update = useMutation({
    mutationFn: async () => {
      const order = draftOrderValue(draft.order);
      const point = draftPointValue(draft.point);
      if (order == null || point == null) throw new Error(labels.questionSaveFailed);
      const response = await services.questionService.Update(editing!.id, {
        name: draft.name.trim(),
        text: draft.text.trim(),
        order,
        point,
        type: draft.type,
        correctAnswer: draft.correctAnswer.trim() || null,
        questionGradingInstructions: draft.criteria.trim() || null
      });
      if (response.error) throw new Error(response.error.errors?.[0] ?? labels.questionSaveFailed);
      if (editing?.context?.id && draft.contextText.trim() !== (editing.context.text ?? "").trim()) {
        const contextResponse = await services.contextService.Update(editing.context.id, {
          text: draft.contextText.trim()
        });
        if (contextResponse.error) throw new Error(contextResponse.error.errors?.[0] ?? labels.questionSaveFailed);
      }
      return response;
    },
    onSuccess: async () => {
      setEditing(null);
      setNotice({ kind: "success", text: labels.questionSaved });
      await client.invalidateQueries({ queryKey: ["questions", wizard.examId] });
    },
    onError: (error) => setNotice({ kind: "error", text: mutationErrorMessage(error, labels.questionSaveFailed) })
  });

  const generateAnswer = useMutation({
    mutationFn: async () => {
      const point = draftPointValue(draft.point);
      if (point == null) throw new Error(labels.aiAnswerFailed);
      const response = await services.questionService.generateAssessment({
        text: draft.text.trim(),
        type: draft.type,
        point,
        contextText: editing?.context?.text ?? null,
        generateCorrectAnswer: true,
        generateRubric: false,
        rubricDetail: "detailed",
        language: parseFeedbackLanguage(wizard.exam?.feedbackLanguage),
        additionalInstructions: null,
        examId: wizard.examId
      });
      if (response.error) throw new Error(response.error.errors?.[0] ?? labels.aiAnswerFailed);
      const answer = response.data?.correctAnswer?.trim();
      if (!answer) throw new Error(labels.aiAnswerFailed);
      return answer;
    },
    onSuccess: (answer) => {
      setDraft((current) => ({ ...current, correctAnswer: answer }));
      setNotice({ kind: "success", text: labels.aiAnswerGenerated });
    },
    onError: (error) => setNotice({ kind: "error", text: mutationErrorMessage(error, labels.aiAnswerFailed) })
  });

  const extractRubric = useMutation({
    mutationFn: async () => {
      if (!rubricFile) throw new Error(labels.rubricFileRequired);
      const supportedTypes = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"];
      const supportedExtension = /\.(pdf|png|jpe?g|gif|webp)$/i.test(rubricFile.name);
      if ((!supportedTypes.includes(rubricFile.type) && !supportedExtension) || rubricFile.size > 15 * 1024 * 1024) {
        throw new Error(labels.rubricFileInvalid);
      }
      const isPdf = rubricFile.type === "application/pdf" || rubricFile.name.toLocaleLowerCase().endsWith(".pdf");
      const response = await services.questionService.extractSingleQuestion(
        wizard.examId,
        rubricFile,
        isPdf ? Math.max(1, Math.floor(Number(rubricPage)) || 1) : undefined
      );
      if (response.error) throw new Error(response.error.errors?.[0] ?? labels.rubricExtractFailed);
      const rubric = response.data?.questionGradingInstructions?.trim();
      if (!rubric) throw new Error(labels.rubricNotFound);
      return rubric;
    },
    onSuccess: (rubric) => {
      setDraft((current) => ({ ...current, criteria: rubric }));
      setRubricUploadOpen(false);
      setRubricFile(null);
      setRubricPage("1");
      setNotice({ kind: "success", text: labels.rubricExtracted });
    },
    onError: (error) => setNotice({ kind: "error", text: mutationErrorMessage(error, labels.rubricExtractFailed) })
  });

  const openEdit = (question: QuestionDto) => {
    setNotice(null);
    setRubricUploadOpen(false);
    setRubricFile(null);
    setRubricPage("1");
    setEditing(question);
    setDraft({
      name: question.name,
      text: question.text,
      order: String(question.order ?? ""),
      point: String(question.point ?? ""),
      type: question.type,
      correctAnswer: question.correctAnswer ?? "",
      criteria: question.questionGradingInstructions ?? "",
      contextText: question.context?.text ?? ""
    });
  };

  const toggleContext = (contextId: string) => {
    setOpenContexts((current) => {
      const next = new Set(current);
      if (next.has(contextId)) next.delete(contextId);
      else next.add(contextId);
      return next;
    });
  };

  return (
    <div className="qev-native-stack">
      <div className="qev-native-section-heading">
        <div>
          <h3>{labels.questions}</h3>
          <p>{labels.questionsDescription}</p>
        </div>
        <div className="qev-native-heading-actions">
          <span>
            {gradableQuestionCount} {labels.gradableQuestions}
            {groupInstructionCount > 0 && ` · ${groupInstructionCount} ${labels.groupInstructions}`}
          </span>
          {questionSourceAttached && (
            <form
              method="post"
              action={`${window.location.pathname}${window.location.search}`}
              className="qev-native-reextract-form"
            >
              <input type="hidden" name="sesskey" value={sesskey} />
              <input type="hidden" name="action" value="retry_question_extraction" />
              <button type="submit" className="qev-button qev-button-secondary">
                {labels.retryQuestionExtraction}
              </button>
            </form>
          )}
        </div>
      </div>
      {notice && (
        <div className={`qev-native-message is-${notice.kind}`} role="status">
          {notice.text}
        </div>
      )}
      {data.questions.length === 0 && !extractionFinished ? (
        <div className="qev-native-question-preparing" role="status">
          <span className="qev-native-spinner" />
          <div>
            <strong>{labels.preparingQuestions}</strong>
            <p>{labels.preparingQuestionsHelp}</p>
          </div>
        </div>
      ) : data.questions.length === 0 ? (
        <div className="qev-native-message is-warning" role="status">
          <strong>{labels.noQuestions}</strong>
          <p>{labels.noQuestionsHelp}</p>
        </div>
      ) : (
        <>
          {sharedContexts.length > 0 && (
            <section className="qev-native-shared-contexts" aria-label={sharedContextLabel}>
              {sharedContexts.map((context) => {
                const isOpen = openContexts.has(context.id);
                const usageLabel = safeNativeLabel(
                  labels,
                  "sharedContextUsage",
                  "Bu metin {$a} soruda kullanılıyor"
                ).replace("{$a}", String(context.questionCount));
                return (
                  <div className="qev-native-shared-context" key={context.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      className="qev-native-context-toggle"
                      onClick={() => toggleContext(context.id)}
                    >
                      <ChevronRight className={isOpen ? "is-expanded" : ""} size={15} aria-hidden="true" />
                      <strong>{sharedContextLabel}</strong>
                      <span>{usageLabel}</span>
                      <small>{isOpen ? hideSharedContextLabel : showSharedContextLabel}</small>
                    </button>
                    {isOpen && (
                      <div className="qev-native-context-panel">
                        <p>{context.text}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
          <div className="qev-table-wrap qev-native-question-table">
            <table className="qev-table">
            <thead>
              <tr>
                <th>{labels.order}</th>
                <th>{labels.questionName}</th>
                <th>{labels.questionText}</th>
                <th>{labels.points}</th>
                <th>{labels.questionType}</th>
                <th>{labels.correctAnswer}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.questions.map((question) => (
                  <tr
                    key={question.id}
                    className={question.isGroup ? "is-group-row" : question.parentId ? "is-child-row" : ""}
                  >
                    <td>{question.order}</td>
                    <td>
                      <strong className={question.parentId && !question.isGroup ? "is-child" : ""}>
                        {question.name || <Minus size={14} aria-label={labels.noResults} />}
                      </strong>
                      {question.isGroup && <small className="qev-native-group-label">{labels.groupQuestion}</small>}
                    </td>
                    <td>
                      <span className="qev-native-question-text" title={question.text}>
                        {question.text}
                      </span>
                    </td>
                    <td>{question.isGroup ? <span className="qev-native-group-points">—</span> : question.point}</td>
                    <td>
                      <span className="qev-native-type-badge">
                        {question.isGroup ? labels.groupQuestion : labels[`type_${question.type}`] ?? question.type}
                      </span>
                    </td>
                    <td>
                      <span className={question.isGroup ? "qev-native-answer-missing" : question.correctAnswer ? "qev-native-answer-ready" : "qev-native-answer-missing"}>
                        {question.isGroup ? "—" : question.correctAnswer ? (
                          <>
                            <Check size={14} aria-hidden="true" /> {labels.ready}
                          </>
                        ) : (
                          <Minus size={14} aria-label={labels.noResults} />
                        )}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="qev-button qev-native-row-action"
                        onClick={() => openEdit(question)}
                      >
                        {labels.edit}
                      </button>
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      {editing && (
        <div
          className="qev-native-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => event.currentTarget === event.target && setEditing(null)}
        >
          <section
            className="qev-native-editor qev-native-question-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="qev-question-editor-title"
          >
            <header>
              <div>
                <span>{labels.edit}</span>
                <h3 id="qev-question-editor-title">{editing.name}</h3>
              </div>
              <button type="button" aria-label={labels.cancel} onClick={() => setEditing(null)}>
                <X size={19} aria-hidden="true" />
              </button>
            </header>
            <label>
              {labels.questionName}
              <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label>
              {labels.questionText}
              <textarea value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
            </label>
            {editing.context?.text && (
              <label className="qev-native-editor-context">
                <span>{sharedContextLabel}</span>
                <textarea
                  value={draft.contextText}
                  onChange={(event) => setDraft({ ...draft, contextText: event.target.value })}
                />
              </label>
            )}
            <div className="qev-native-editor-grid">
              <label>
                {labels.order}
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.order}
                  onChange={(event) => {
                    const raw = event.target.value;
                    if (raw === "" || /^\d+$/.test(raw)) setDraft({ ...draft, order: raw });
                  }}
                />
              </label>
              <label>
                {labels.points}
                <input
                  type="text"
                  inputMode="decimal"
                  value={draft.point}
                  onChange={(event) => {
                    const raw = event.target.value.replace(",", ".");
                    if (raw === "" || /^\d*\.?\d*$/.test(raw)) setDraft({ ...draft, point: raw });
                  }}
                />
              </label>
              <label>
                {labels.questionType}
                <select
                  value={draft.type}
                  onChange={(event) => setDraft({ ...draft, type: event.target.value as QuestionType })}
                >
                  {Object.values(QuestionType).map((type) => (
                    <option key={type} value={type}>
                      {labels[`type_${type}`] ?? type}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              <span className="qev-native-label-actions">
                <span>{labels.correctAnswer}</span>
                <button
                  type="button"
                  className="qev-button qev-button-ai"
                  disabled={generateAnswer.isPending || draft.text.trim().length < 2 || draftPointValue(draft.point) == null}
                  onClick={() => generateAnswer.mutate()}
                >
                  {generateAnswer.isPending ? labels.aiAnswerGenerating : labels.aiGenerateAnswer}
                </button>
              </span>
              <textarea
                className="qev-native-question-answer"
                value={draft.correctAnswer}
                onChange={(event) => setDraft({ ...draft, correctAnswer: event.target.value })}
              />
            </label>
            <label>
              <span className="qev-native-label-actions">
                <span>{labels.criteria}</span>
                <button
                  type="button"
                  className="qev-button qev-button-upload"
                  onClick={() => setRubricUploadOpen(true)}
                >
                  {labels.addRubricFile}
                </button>
              </span>
              <textarea
                className="qev-native-question-criteria"
                value={draft.criteria}
                onChange={(event) => setDraft({ ...draft, criteria: event.target.value })}
              />
            </label>
            {notice && (
              <div className={`qev-native-message is-${notice.kind}`} role="status">
                {notice.text}
              </div>
            )}
            <footer>
              <button type="button" className="qev-button" onClick={() => setEditing(null)}>
                {labels.cancel}
              </button>
              <button
                type="button"
                className="qev-button qev-button-primary"
                disabled={
                  !draft.name.trim() ||
                  draft.text.trim().length < 2 ||
                  draftOrderValue(draft.order) == null ||
                  draftPointValue(draft.point) == null ||
                  update.isPending ||
                  generateAnswer.isPending
                }
                onClick={() => update.mutate()}
              >
                {labels.save}
              </button>
            </footer>
          </section>
          {rubricUploadOpen && (
            <div
              className="qev-native-upload-backdrop"
              role="presentation"
              onMouseDown={(event) =>
                event.currentTarget === event.target && !extractRubric.isPending && setRubricUploadOpen(false)
              }
            >
              <section
                className="qev-native-upload-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="qev-rubric-upload-title"
              >
                <header>
                  <div>
                    <span>{labels.criteria}</span>
                    <h3 id="qev-rubric-upload-title">{labels.rubricUploadTitle}</h3>
                  </div>
                  <button
                    type="button"
                    aria-label={labels.cancel}
                    disabled={extractRubric.isPending}
                    onClick={() => setRubricUploadOpen(false)}
                  >
                    <X size={19} aria-hidden="true" />
                  </button>
                </header>
                <p>{labels.rubricUploadDescription}</p>
                <label className="qev-native-file-picker">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,.pdf"
                    onChange={(event) => setRubricFile(event.target.files?.[0] ?? null)}
                  />
                  <span>PDF / IMG</span>
                  <strong>{rubricFile?.name ?? labels.chooseRubricFile}</strong>
                  <small>{labels.rubricFileHelp}</small>
                </label>
                {rubricFile &&
                  (rubricFile.type === "application/pdf" || rubricFile.name.toLocaleLowerCase().endsWith(".pdf")) && (
                    <label className="qev-native-pdf-page">
                      {labels.pdfPage}
                      <input
                        type="text"
                        inputMode="numeric"
                        value={rubricPage}
                        onChange={(event) => {
                          const raw = event.target.value;
                          if (raw === "" || /^\d+$/.test(raw)) setRubricPage(raw);
                        }}
                      />
                    </label>
                  )}
                {notice?.kind === "error" && (
                  <div className="qev-native-message is-error" role="alert">
                    {notice.text}
                  </div>
                )}
                <footer>
                  <button
                    type="button"
                    className="qev-button"
                    disabled={extractRubric.isPending}
                    onClick={() => setRubricUploadOpen(false)}
                  >
                    {labels.cancel}
                  </button>
                  <button
                    type="button"
                    className="qev-button qev-button-primary"
                    disabled={!rubricFile || extractRubric.isPending}
                    onClick={() => extractRubric.mutate()}
                  >
                    {extractRubric.isPending ? labels.rubricExtracting : labels.extractRubric}
                  </button>
                </footer>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CriteriaStep({ services, labels }: { services: EvaluationServices; labels: Record<string, string> }) {
  const wizard = useSharedEvaluationWizard();
  const client = useQueryClient();
  const [value, setValue] = useState(wizard.exam?.examGradingInstructions ?? "");
  const [feedbackLanguage, setFeedbackLanguage] = useState<FeedbackLanguageCode>(
    parseFeedbackLanguage(wizard.exam?.feedbackLanguage)
  );
  useEffect(() => {
    setValue(wizard.exam?.examGradingInstructions ?? "");
    setFeedbackLanguage(parseFeedbackLanguage(wizard.exam?.feedbackLanguage));
  }, [wizard.exam?.examGradingInstructions, wizard.exam?.feedbackLanguage]);
  const save = useMutation({
    mutationFn: async () => {
      const response = await services.examService.Update(wizard.examId, {
        examGradingInstructions: value || null,
        feedbackLanguage: feedbackLanguage || DEFAULT_FEEDBACK_LANGUAGE
      });
      if (response.error) throw new Error(response.error.errors?.[0] ?? labels.evaluationSettingsSaveFailed);
      return response.data;
    },
    onSuccess: (exam) => {
      if (exam) client.setQueryData(["exam", wizard.examId], exam);
      void client.invalidateQueries({ queryKey: ["exam", wizard.examId] });
    }
  });
  return (
    <div className="qev-native-stack">
      <h3>{labels.criteria}</h3>
      <p>{labels.criteriaDescription}</p>
      <textarea
        className="qev-native-large-textarea"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <label className="qev-native-setting-field">
        <strong>{labels.feedbackLanguage}</strong>
        <span>{labels.feedbackLanguageHelp}</span>
        <select
          value={feedbackLanguage}
          onChange={(event) => setFeedbackLanguage(event.target.value as FeedbackLanguageCode)}
        >
          <option value="tr">{labels.feedbackLanguageTr}</option>
          <option value="en">{labels.feedbackLanguageEn}</option>
          <option value="bg">{labels.feedbackLanguageBg}</option>
          <option value="ka">{labels.feedbackLanguageKa}</option>
        </select>
      </label>
      {save.isError && (
        <div className="qev-native-message is-error" role="alert">
          {mutationErrorMessage(save.error, labels.evaluationSettingsSaveFailed)}
        </div>
      )}
      <button
        className="qev-button qev-button-primary qev-native-align-end"
        type="button"
        disabled={save.isPending}
        onClick={() => save.mutate()}
      >
        {save.isPending ? labels.saving : labels.save}
      </button>
    </div>
  );
}

type StudentEvaluationRow = MoodleSubmissionSummary["items"][number] & {
  studentId: string | null;
  answers: AnswerDto[];
  assignments: Array<{ examPdfId: string; displayName: string; pages: number[] }>;
  status: string;
  gradedQuestionCount: number;
  totalScore: number;
  maxScore: number;
};

type AnswerDraft = { score: string; feedback: string };
type StudentPageImage = { examPdfId: string; displayName: string; pageNumber: number; imageUrl: string };

function answerHasScore(answer: AnswerDto): boolean {
  return answer.point != null || answer.pointFromAi != null;
}

function displayScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function displayEvaluationTime(value: number): string {
  const timestamp = value < 1_000_000_000_000 ? value * 1000 : value;
  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(timestamp));
}

function PreviewStep({
  services,
  submissions,
  importsPending,
  startEvaluation,
  refreshGrades,
  publishGrades,
  labels
}: {
  services: EvaluationServices;
  submissions: MoodleSubmissionSummary;
  importsPending: boolean;
  startEvaluation: () => Promise<{ state: "evaluating"; queuedSubmissionCount: number }>;
  refreshGrades: () => Promise<unknown>;
  publishGrades: (ids: string[], includeFeedback: boolean) => Promise<unknown>;
  labels: Record<string, string>;
}) {
  const wizard = useSharedEvaluationWizard();
  const data = useSharedEvaluationData();
  const client = useQueryClient();
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [showPublishPreview, setShowPublishPreview] = useState(false);
  const [includeFeedback, setIncludeFeedback] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);
  const [gradingScope, setGradingScope] = useState<"all" | string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});
  const [pageZoom, setPageZoom] = useState(1);
  const [isPanningPages, setIsPanningPages] = useState(false);
  const pagePan = useRef<{ pointerId: number; x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null
  );
  const lastGradeRefresh = useRef<string | null>(null);
  const progress = useQuery({
    queryKey: ["evaluation-progress", wizard.examId],
    queryFn: async () => (await services.evaluateStudentAnswersService.getProgress(wizard.examId)).data,
    refetchInterval: (query) =>
      query.state.data?.state === "processing" ||
        (query.state.data?.state === "pending" && Boolean(query.state.data?.runId))
        ? 3000
        : false
  });
  const isRunning = progress.data?.state === "processing";
  const papers = useQuery<ExamPdfWithFlowLayer[]>({
    queryKey: ["moodle-evaluation-papers", wizard.examId],
    queryFn: async () => {
      const response = await services.extractStudentPagesService.getExamPdfs(wizard.examId);
      return Array.isArray(response.data) ? response.data : [];
    }
  });
  const gradableQuestions = useMemo(
    () =>
      data.questions
        .filter((question) => !question.isGroup)
        .sort((left, right) => Number(left.order) - Number(right.order)),
    [data.questions]
  );
  const rows = useMemo<StudentEvaluationRow[]>(() => {
    const assignmentsByPrimaryId = new Map<string, StudentEvaluationRow["assignments"]>();
    const studentIdByPrimaryId = new Map<string, string>();
    for (const paper of papers.data ?? []) {
      for (const flow of paper.flow_layer ?? []) {
        const primaryId = String(flow.student_id ?? flow.ocr_student_id ?? "").trim();
        if (!primaryId) continue;
        const assignments = assignmentsByPrimaryId.get(primaryId) ?? [];
        assignments.push({
          examPdfId: paper.id,
          displayName: paper.displayName,
          pages: (flow.pages ?? []).map(Number)
        });
        assignmentsByPrimaryId.set(primaryId, assignments);
        if (flow.student_uuid) studentIdByPrimaryId.set(primaryId, flow.student_uuid);
      }
    }
    return submissions.items.map((submission) => {
      const studentId = studentIdByPrimaryId.get(submission.moodleUserId) ?? null;
      const answers = studentId ? data.answers.filter((answer) => answer.studentId === studentId) : [];
      const gradedQuestionCount = answers.filter(answerHasScore).length;
      const completed = gradableQuestions.length > 0 && gradedQuestionCount >= gradableQuestions.length;
      // Keep the local lock as soon as the job is queued. The progress request
      // can briefly still report the previous state, and that window must not
      // allow a second evaluation job to be submitted.
      const activelyGrading = gradingScope === "all" || gradingScope === submission.id;
      return {
        ...submission,
        studentId,
        answers,
        assignments: assignmentsByPrimaryId.get(submission.moodleUserId) ?? [],
        status: completed ? "completed" : activelyGrading ? "evaluating" : submission.status,
        gradedQuestionCount,
        totalScore: answers.reduce((sum, answer) => sum + Number(answer.point ?? answer.pointFromAi ?? 0), 0),
        maxScore: gradableQuestions.reduce((sum, question) => sum + Number(question.point ?? 0), 0)
      };
    });
  }, [data.answers, gradableQuestions, gradingScope, isRunning, papers.data, submissions.items]);
  const filteredRows = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase();
    if (!normalized) return rows;
    return rows.filter(
      (row) =>
        row.studentName.toLocaleLowerCase().includes(normalized) ||
        row.moodleUserId.toLocaleLowerCase().includes(normalized)
    );
  }, [rows, search]);
  const selectedRow = rows.find((row) => row.id === selectedSubmissionId) ?? rows[0] ?? null;
  useEffect(() => {
    if (rows.length > 0 && !rows.some((row) => row.id === selectedSubmissionId)) {
      setSelectedSubmissionId(rows[0]!.id);
    }
  }, [rows, selectedSubmissionId]);
  useEffect(() => {
    setPageZoom(1);
    setIsPanningPages(false);
    pagePan.current = null;
    setNotice(null);
  }, [selectedRow?.id]);
  useEffect(() => {
    const next: Record<string, AnswerDraft> = {};
    for (const answer of selectedRow?.answers ?? []) {
      const score = answer.point ?? answer.pointFromAi;
      next[answer.id] = {
        score: score == null ? "" : String(score),
        feedback: answer.feedback ?? answer.feedbackFromAi ?? ""
      };
    }
    setDrafts(next);
  }, [data.answers, selectedRow?.id]);

  const startAll = useMutation({
    mutationFn: startEvaluation,
    onMutate: () => {
      setNotice(null);
      setGradingScope("all");
    },
    onSuccess: async () => {
      setNotice(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["evaluation-progress", wizard.examId] }),
        client.invalidateQueries({ queryKey: ["answers", wizard.examId] })
      ]);
    },
    onError: (error) => {
      setGradingScope(null);
      setNotice({
        kind: "error",
        text: mutationErrorMessage(error, labels.evaluationStartFailed)
      });
    }
  });
  const reevaluate = useMutation({
    mutationFn: async () => {
      if (!selectedRow?.studentId) throw new Error(labels.studentPagesUnavailable);
      const preflightResponse = await services.evaluateStudentAnswersService.getPreflight(wizard.examId);
      if (preflightResponse.error) {
        throw new Error(preflightResponse.error.errors?.[0] ?? labels.evaluationStartFailed);
      }
      const preflight = preflightResponse.data;
      const blockers = preflight?.issues.filter((issue) => issue.severity === "blocker") ?? [];
      if (blockers.length > 0) {
        throw new Error(blockers.map((issue) => issue.detail).join(". "));
      }
      const review = preflight
        ? {
            reviewFingerprint: preflight.fingerprint,
            ...(preflight.requiresAutoPointApproval ? { approveAutoPoints: true } : {}),
            ...(preflight.requiresMissingAssessmentAcknowledgement ? { acknowledgeMissingAssessment: true } : {})
          }
        : undefined;
      const response = await services.evaluateStudentAnswersService.run(
        wizard.examId,
        selectedRow.studentId,
        true,
        undefined,
        undefined,
        review
      );
      if (response.error) throw new Error(response.error.errors?.[0] ?? labels.evaluationStartFailed);
      if (!response.data?.count) throw new Error(labels.studentPagesUnavailable);
      return response.data;
    },
    onMutate: () => {
      setNotice(null);
      if (selectedRow) setGradingScope(selectedRow.id);
    },
    onSuccess: async () => {
      setNotice(null);
      await client.invalidateQueries({ queryKey: ["evaluation-progress", wizard.examId] });
    },
    onError: (error) => {
      setGradingScope(null);
      setNotice({ kind: "error", text: mutationErrorMessage(error, labels.evaluationStartFailed) });
    }
  });
  const saveAnswers = useMutation({
    mutationFn: async () => {
      if (!selectedRow) return 0;
      let updated = 0;
      for (const answer of selectedRow.answers) {
        const draft = drafts[answer.id];
        if (!draft) continue;
        const question = gradableQuestions.find((item) => item.id === answer.questionId);
        const score = draft.score.trim() === "" ? null : Number(draft.score);
        if (score != null && (!Number.isFinite(score) || score < 0 || (question && score > Number(question.point)))) {
          throw new Error(labels.invalidScore);
        }
        const feedback = draft.feedback.trim() || null;
        const currentScore = answer.point ?? answer.pointFromAi ?? null;
        const currentFeedback = answer.feedback ?? answer.feedbackFromAi ?? null;
        if (score === currentScore && feedback === currentFeedback) continue;
        const response = await services.answerService.Update(answer.id, { point: score, feedback });
        if (response.error) throw new Error(response.error.errors?.[0] ?? labels.answerSaveFailed);
        updated++;
      }
      return updated;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["answers", wizard.examId] });
      try {
        await refreshGrades();
      } catch {
        /* Quessor data was saved. */
      }
      setNotice({ kind: "success", text: labels.answersSaved });
    },
    onError: (error) => setNotice({ kind: "error", text: mutationErrorMessage(error, labels.answerSaveFailed) })
  });
  useEffect(() => {
    if (progress.data?.state === "completed" || progress.data?.state === "completed_with_errors") {
      void client.invalidateQueries({ queryKey: ["answers", wizard.examId] });
      setGradingScope(null);
      const refreshKey = `${progress.data.state}:${progress.data.runId ?? "current"}`;
      if (lastGradeRefresh.current !== refreshKey) {
        lastGradeRefresh.current = refreshKey;
        void refreshGrades().catch(() => {
          setNotice({ kind: "error", text: labels.gradeSyncFailed });
        });
      }
    }
  }, [client, labels.gradeSyncFailed, progress.data?.runId, progress.data?.state, refreshGrades, wizard.examId]);

  const pageImages = useQuery<StudentPageImage[]>({
    queryKey: ["moodle-student-page-images", wizard.examId, selectedRow?.id, selectedRow?.assignments],
    queryFn: async () => {
      if (!selectedRow) return [];
      const groups = await Promise.all(
        selectedRow.assignments.map(async (assignment) => {
          if (assignment.pages.length === 0) return [];
          const response = await services.extractStudentPagesService.getExamPdfPageImageUrls(
            wizard.examId,
            assignment.examPdfId,
            assignment.pages
          );
          return (response.data ?? []).map((image) => ({
            ...image,
            examPdfId: assignment.examPdfId,
            displayName: assignment.displayName
          }));
        })
      );
      return groups.flat();
    },
    enabled: Boolean(selectedRow?.assignments.length)
  });

  const hasRun = Boolean(progress.data?.runId) || Number(progress.data?.total ?? 0) > 0;
  const progressState = progress.data?.state;
  const showLiveProgress =
    progressState === "processing" || (progressState === "pending" && Boolean(progress.data?.runId));
  const progressCopy =
    progressState === "processing"
      ? labels.evaluationProgressProcessing
      : progressState === "completed_with_errors"
        ? labels.evaluationProgressCompletedErrors
        : progressState === "completed"
          ? labels.evaluationProgressCompleted
          : labels.evaluationProgressPending;
  const statusLabels: Record<string, string> = {
    ready: labels.statusReady,
    evaluating: labels.statusEvaluating,
    completed: labels.statusCompleted,
    failed: labels.statusFailed
  };
  const completedRows = rows.filter((row) => row.status === "completed");
  const remainingStudentCount = rows.length - completedRows.length;
  const averageScore =
    completedRows.length > 0 ? completedRows.reduce((sum, row) => sum + row.totalScore, 0) / completedRows.length : 0;
  const selectedIndex = selectedRow ? rows.findIndex((row) => row.id === selectedRow.id) : -1;
  const selectedEvaluationTime = Math.max(
    0,
    ...(selectedRow?.answers.map((answer) => Number(answer.evaluatedAt ?? 0)) ?? [])
  );
  const evaluationBusy = startAll.isPending || reevaluate.isPending || isRunning || gradingScope !== null;
  const hasPendingStudents = remainingStudentCount > 0;
  const publishableRows = rows.filter((row) => row.status === "completed" && row.grade !== null);
  const publishGradesMutation = useMutation({
    mutationFn: () =>
      publishGrades(
        publishableRows.map((row) => row.id),
        includeFeedback
      ),
    onSuccess: async (result: any) => {
      setShowPublishPreview(false);
      setNotice({ kind: "success", text: `${labels.gradesPublished} (${result.updated})` });
      await refreshGrades();
    },
    onError: (error) => setNotice({ kind: "error", text: mutationErrorMessage(error, labels.gradePublishFailed) })
  });
  const evaluationButtonLabel =
    completedRows.length > 0
      ? labels.evaluateRemaining.replace("{count}", String(remainingStudentCount))
      : labels.startEvaluation;
  const startPagePan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pageZoom <= 1 || event.button !== 0) return;
    pagePan.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scrollLeft: event.currentTarget.scrollLeft,
      scrollTop: event.currentTarget.scrollTop
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsPanningPages(true);
    event.preventDefault();
  };
  const movePagePan = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = pagePan.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    event.currentTarget.scrollLeft = pan.scrollLeft - (event.clientX - pan.x);
    event.currentTarget.scrollTop = pan.scrollTop - (event.clientY - pan.y);
    event.preventDefault();
  };
  const stopPagePan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pagePan.current?.pointerId !== event.pointerId) return;
    pagePan.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsPanningPages(false);
  };
  return (
    <div className="qev-native-stack">
      {notice && (
        <div className={`qev-native-message is-${notice.kind}`} role="status">
          {notice.text}
        </div>
      )}
      {hasRun && showLiveProgress && progress.data && (
        <section
          className={`qev-evaluation-progress-card is-${progressState ?? "pending"}`}
          role="status"
          aria-live="polite"
        >
          <header>
            <span className="qev-evaluation-progress-icon">
              {progressState === "processing" ? (
                <LoaderCircle size={17} className="qev-progress-spinner" aria-hidden="true" />
              ) : (
                <span aria-hidden="true">…</span>
              )}
            </span>
            <div>
              <strong>{labels.evaluationProgressTitle}</strong>
              <p>{progressCopy}</p>
            </div>
            <b>{progress.data.percentage}%</b>
          </header>
          <div className="qev-evaluation-progress-track">
            <span style={{ width: `${progress.data.percentage}%` }} />
          </div>
          <div className="qev-evaluation-progress-counts">
            <span>
              <b>{progress.data.completed}</b>
              {labels.evaluationProgressDone}
            </span>
            <span>
              <b>{progress.data.pending}</b>
              {labels.evaluationProgressWaiting}
            </span>
            {progress.data.failed > 0 && (
              <span className="is-failed">
                <b>{progress.data.failed}</b>
                {labels.evaluationProgressFailed}
              </span>
            )}
          </div>
        </section>
      )}
      <section className="qev-evaluation-summary">
        <div>
          <span>{labels.totalStudents}</span>
          <strong>{rows.length}</strong>
        </div>
        <div>
          <span>{labels.evaluatedStudents}</span>
          <strong>{completedRows.length}</strong>
        </div>
        <div>
          <span>{labels.averageScore}</span>
          <strong>{displayScore(averageScore)}</strong>
        </div>
        <div>
          <span>{labels.totalQuestions}</span>
          <strong>{gradableQuestions.length}</strong>
        </div>
      </section>
      <div className="qev-evaluation-toolbar">
        <div>
          <h3>{labels.combinedEvaluationTitle}</h3>
          <p>{labels.combinedEvaluationDescription}</p>
        </div>
      </div>
      {showPublishPreview && (
        <div className="qev-native-modal-backdrop" role="presentation">
          <section
            className="qev-native-question-modal qev-native-publish-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="qev-publish-title"
          >
            <header>
              <div>
                <span>{labels.preview}</span>
                <h3 id="qev-publish-title">{labels.reviewAndPublishGrades}</h3>
              </div>
              <button type="button" aria-label={labels.cancel} onClick={() => setShowPublishPreview(false)}>
                <X size={19} aria-hidden="true" />
              </button>
            </header>
            <p>{labels.publishGradesIntro}</p>
            <label className="qev-native-publish-option">
              <input
                type="checkbox"
                checked={includeFeedback}
                onChange={(event) => setIncludeFeedback(event.target.checked)}
              />
              <span>
                <strong>{labels.includeFeedback}</strong>
                <small>{labels.includeFeedbackHelp}</small>
              </span>
            </label>
            <div className="qev-native-publish-list">
              {publishableRows.map((row) => (
                <div key={row.id} className={`qev-native-publish-row${includeFeedback ? "" : " is-grade-only"}`}>
                  <strong>{row.studentName}</strong>
                  <b>
                    {displayScore(row.totalScore)} / {displayScore(row.maxScore)}
                  </b>
                  {includeFeedback && <span>{row.feedback || labels.noFeedback}</span>}
                </div>
              ))}
            </div>
            <footer>
              <button type="button" className="qev-button" onClick={() => setShowPublishPreview(false)}>
                {labels.cancel}
              </button>
              <button
                type="button"
                className="qev-button qev-button-primary"
                disabled={publishGradesMutation.isPending}
                onClick={() => publishGradesMutation.mutate()}
              >
                {publishGradesMutation.isPending ? labels.publishingGrades : labels.confirmPublishGrades}
              </button>
            </footer>
          </section>
        </div>
      )}
      {rows.length > 0 ? (
        <section className="qev-evaluation-workspace">
          <aside className="qev-evaluation-students">
            <div className="qev-evaluation-students-header">
              <strong>{labels.students}</strong>
              <span>{rows.length}</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={labels.searchStudents}
              />
            </div>
            <div className="qev-evaluation-student-list">
              {filteredRows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className={row.id === selectedRow?.id ? "is-selected" : ""}
                  onClick={() => setSelectedSubmissionId(row.id)}
                >
                  <span className="qev-evaluation-avatar">
                    {row.studentName.trim().slice(0, 1).toLocaleUpperCase()}
                  </span>
                  <span className="qev-evaluation-student-copy">
                    <strong>{row.studentName}</strong>
                    <small>
                      Moodle #{row.moodleUserId} ·{" "}
                      {row.assignments.reduce((sum, assignment) => sum + assignment.pages.length, 0)} {labels.pages}
                    </small>
                  </span>
                  <span className="qev-evaluation-student-result">
                    <b>
                      {row.status === "completed" ? (
                        `${displayScore(row.totalScore)} / ${displayScore(row.maxScore)}`
                      ) : (
                        <Minus size={14} aria-label={labels.noResults} />
                      )}
                    </b>
                    <small className={`qev-native-status is-${row.status}`}>
                      {statusLabels[row.status] ?? row.status}
                    </small>
                  </span>
                </button>
              ))}
              {filteredRows.length === 0 && <div className="qev-empty">{labels.noSearchResults}</div>}
            </div>
          </aside>
          {selectedRow && (
            <article className="qev-evaluation-detail">
              <header className="qev-evaluation-detail-header">
                <div>
                  <span>{labels.studentEvaluation}</span>
                  <h3>{selectedRow.studentName}</h3>
                  <p>
                    Moodle #{selectedRow.moodleUserId} · {selectedRow.gradedQuestionCount}/{gradableQuestions.length}{" "}
                    {labels.evaluatedQuestions}
                  </p>
                </div>
                <div className="qev-evaluation-detail-actions">
                  <span className="qev-evaluation-student-navigation" aria-label={labels.students}>
                    <button
                      type="button"
                      aria-label={labels.previousStudent}
                      title={labels.previousStudent}
                      disabled={selectedIndex <= 0}
                      onClick={() => setSelectedSubmissionId(rows[selectedIndex - 1]!.id)}
                    >
                      <ChevronRight size={17} className="qev-rotate-180" aria-hidden="true" />
                    </button>
                    <span>
                      {selectedIndex + 1} / {rows.length}
                    </span>
                    <button
                      type="button"
                      aria-label={labels.nextStudent}
                      title={labels.nextStudent}
                      disabled={selectedIndex < 0 || selectedIndex >= rows.length - 1}
                      onClick={() => setSelectedSubmissionId(rows[selectedIndex + 1]!.id)}
                    >
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </span>
                  <button
                    type="button"
                    className="qev-button qev-button-ai"
                    disabled={evaluationBusy || !selectedRow.studentId || selectedRow.assignments.length === 0}
                    onClick={() => reevaluate.mutate()}
                  >
                    {reevaluate.isPending
                      ? labels.evaluationRunning
                      : selectedRow.answers.length > 0
                        ? labels.reevaluateStudent
                        : labels.evaluateStudent}
                  </button>
                </div>
              </header>
              <div className="qev-evaluation-detail-grid">
                <section className="qev-evaluation-pages">
                  <header>
                    <div>
                      <span className="qev-evaluation-pages-title">
                        <strong>{labels.studentPages}</strong>
                        <small>
                          {pageImages.data?.length ?? 0} {labels.pages}
                          {pageZoom > 1 ? ` · ${labels.dragToPan}` : ""}
                        </small>
                      </span>
                      <span className="qev-page-zoom-controls">
                        <button
                          type="button"
                          aria-label={labels.zoomOut}
                          title={labels.zoomOut}
                          disabled={pageZoom <= 0.5}
                          onClick={() => setPageZoom((current) => Math.max(0.5, current - 0.25))}
                        >
                          −
                        </button>
                        <output aria-live="polite">{Math.round(pageZoom * 100)}%</output>
                        <button
                          type="button"
                          aria-label={labels.zoomIn}
                          title={labels.zoomIn}
                          disabled={pageZoom >= 2.5}
                          onClick={() => setPageZoom((current) => Math.min(2.5, current + 0.25))}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          className="qev-page-zoom-reset"
                          disabled={pageZoom === 1}
                          onClick={() => setPageZoom(1)}
                        >
                          {labels.resetZoom}
                        </button>
                      </span>
                    </div>
                  </header>
                  <div
                    className={`${pageZoom > 1 ? "is-pannable" : ""} ${isPanningPages ? "is-panning" : ""}`}
                    onPointerDown={startPagePan}
                    onPointerMove={movePagePan}
                    onPointerUp={stopPagePan}
                    onPointerCancel={stopPagePan}
                    onLostPointerCapture={() => {
                      pagePan.current = null;
                      setIsPanningPages(false);
                    }}
                  >
                    {pageImages.isLoading && <NativeState kind="loading" message={labels.loadingStudentPages} />}
                    {!pageImages.isLoading &&
                      (pageImages.data ?? []).map((image, index) => (
                        <figure
                          key={`${image.examPdfId}:${image.pageNumber}`}
                          style={{ width: `${pageZoom * 100}%`, justifySelf: pageZoom < 1 ? "center" : "start" }}
                        >
                          <img
                            src={image.imageUrl}
                            alt={`${selectedRow.studentName} — ${labels.page} ${index + 1}`}
                            loading="lazy"
                            draggable={false}
                          />
                          <figcaption>
                            {image.displayName} · {labels.page} {image.pageNumber}
                          </figcaption>
                        </figure>
                      ))}
                    {!pageImages.isLoading && (pageImages.data?.length ?? 0) === 0 && (
                      <div className="qev-empty">{labels.noStudentPages}</div>
                    )}
                  </div>
                </section>
                <section className="qev-evaluation-answers">
                  <header>
                    <div>
                      <strong>{labels.scoreAndFeedback}</strong>
                      <small>
                        {displayScore(selectedRow.totalScore)} / {displayScore(selectedRow.maxScore)}
                        {selectedEvaluationTime > 0
                          ? ` · ${labels.evaluatedAt.replace("{time}", displayEvaluationTime(selectedEvaluationTime))}`
                          : ""}
                      </small>
                    </div>
                  </header>
                  <div className="qev-evaluation-answer-list">
                    {gradableQuestions.map((question) => {
                      const answer = selectedRow.answers.find((item) => item.questionId === question.id);
                      const draft = answer ? drafts[answer.id] : null;
                      return (
                        <section className="qev-evaluation-answer-card" key={question.id}>
                          <header>
                            <div>
                              <strong>{question.name || `Q${question.order}`}</strong>
                              <p>{question.text}</p>
                            </div>
                            <span>
                              {question.point} {labels.points}
                            </span>
                          </header>
                          {answer && draft ? (
                            <>
                              <label>
                                {labels.grade}
                                <input
                                  type="number"
                                  min="0"
                                  max={Number(question.point)}
                                  step="0.1"
                                  value={draft.score}
                                  onChange={(event) =>
                                    setDrafts((current) => ({
                                      ...current,
                                      [answer.id]: { ...draft, score: event.target.value }
                                    }))
                                  }
                                />
                              </label>
                              <label>
                                {labels.feedback}
                                <textarea
                                  rows={4}
                                  maxLength={2000}
                                  value={draft.feedback}
                                  onChange={(event) =>
                                    setDrafts((current) => ({
                                      ...current,
                                      [answer.id]: { ...draft, feedback: event.target.value }
                                    }))
                                  }
                                />
                              </label>
                            </>
                          ) : (
                            <div className="qev-empty">{labels.notEvaluatedYet}</div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                  <footer>
                    <button
                      type="button"
                      className="qev-button qev-button-primary"
                      disabled={saveAnswers.isPending || selectedRow.answers.length === 0}
                      onClick={() => saveAnswers.mutate()}
                    >
                      {saveAnswers.isPending ? labels.saving : labels.saveScoreFeedback}
                    </button>
                  </footer>
                </section>
              </div>
            </article>
          )}
        </section>
      ) : (
        <div className="qev-empty">{labels.noSubmissions}</div>
      )}
      {(hasPendingStudents || publishableRows.length > 0 || evaluationBusy) && (
        <div className="qev-evaluation-publish-footer">
          {evaluationBusy && (
            <div className="qev-evaluation-lock-notice" role="status" aria-live="polite">
              <LoaderCircle size={16} className="qev-progress-spinner" aria-hidden="true" />
              <span>
                {progressState === "pending"
                  ? labels.evaluationProgressPending
                  : labels.evaluationProgressProcessing}
              </span>
            </div>
          )}
          {hasPendingStudents && (
            <button
              type="button"
              className="qev-button qev-button-primary"
              disabled={evaluationBusy || importsPending || submissions.ready === 0}
              onClick={() => startAll.mutate()}
            >
              {evaluationBusy && gradingScope === "all" ? labels.evaluationRunning : evaluationButtonLabel}
            </button>
          )}
          {publishableRows.length > 0 && (
            <button
              type="button"
              className="qev-button qev-button-secondary"
              disabled={evaluationBusy || submissions.evaluating > 0 || publishGradesMutation.isPending}
              onClick={() => {
                setIncludeFeedback(false);
                setShowPublishPreview(true);
              }}
            >
              {labels.reviewAndPublishGrades}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

window.QuessorEvaluation = { mount };
document.querySelectorAll<HTMLElement>('[data-qev-mount="1"]').forEach((element) => mount(`#${element.id}`));
