export type SystemLogLevel = "error" | "warn" | "info" | "debug";

export const SYSTEM_LOG_CATEGORIES = [
  "exam",
  "exam_evaluation",
  "account",
  "ai",
  "institution",
  "payment",
  "moodle",
  "notifications",
  "frontend",
  "system"
] as const;

export type SystemLogCategory = (typeof SYSTEM_LOG_CATEGORIES)[number];

export const BROWSER_ERROR_REPORT_ROUTE = "client-errors";
export const BROWSER_ERROR_SCREENS = ["general", "exam_evaluation"] as const;
export const BROWSER_ERROR_KINDS = [
  "Error",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "unknown"
] as const;
export const BROWSER_ERROR_DIGEST_PATTERN = /^[0-9]{1,32}$/;

export interface BrowserErrorReport {
  screen: (typeof BROWSER_ERROR_SCREENS)[number];
  kind: (typeof BROWSER_ERROR_KINDS)[number];
  digest?: string;
}

export const SYSTEM_LOG_LOGIN_REASONS = [
  "account_not_found",
  "password_mismatch",
  "account_locked",
  "account_disabled",
  "email_not_verified",
  "moodle_sso_only_login",
  "two_factor_required"
] as const;

export type SystemLogLoginReason = (typeof SYSTEM_LOG_LOGIN_REASONS)[number];

export interface SystemLogDto {
  id: number;
  level: string;
  message: string;
  meta: Record<string, unknown> | null;
  category?: SystemLogCategory;
  createdAt: number;
  userName?: string;
  instituteName?: string;
  loginAccountName?: string;
}

export type SystemLogSource = "all" | "user" | "system";

export interface SystemLogQueryDto {
  page?: number;
  pageSize?: number;
  level?: SystemLogLevel | "all";
  source?: SystemLogSource;
  category?: SystemLogCategory | "all";
  status?: number;
  search?: string;
  path?: string;
  method?: string;
  userId?: string;
  instituteId?: string;
  from?: number;
  to?: number;
  includeMetaSearch?: boolean;
  excludeSystemAdmins?: boolean;
}
