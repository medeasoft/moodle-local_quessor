import { z } from "zod";
import {
  BROWSER_ERROR_DIGEST_PATTERN,
  BROWSER_ERROR_KINDS,
  BROWSER_ERROR_SCREENS,
  SYSTEM_LOG_CATEGORIES
} from "./system-log.model";

export const browserErrorReportSchema = z.strictObject({
  screen: z.enum(BROWSER_ERROR_SCREENS),
  kind: z.enum(BROWSER_ERROR_KINDS),
  digest: z.string().regex(BROWSER_ERROR_DIGEST_PATTERN).optional()
});

export const mailDeliveryEventSchema = z.strictObject({
  status: z.enum(["sent", "deferred", "bounced"]),
  occurredAt: z.number().int().positive().max(8_640_000_000_000_000),
  dsn: z.string().regex(/^[245]\.[0-9]{1,3}\.[0-9]{1,3}$/).optional()
});

export const systemLogQuerySchema = z.preprocess(
  (data: any) => {
    if (typeof data !== "object" || data === null) return data;

    const processed = { ...data };
    for (const key of ["page", "pageSize", "from", "to", "status"]) {
      if (typeof processed[key] === "string" && processed[key] !== "") {
        processed[key] = Number(processed[key]);
      }
    }

    if (typeof processed.includeMetaSearch === "string") {
      processed.includeMetaSearch = processed.includeMetaSearch === "true";
    }

    if (typeof processed.excludeSystemAdmins === "string") {
      processed.excludeSystemAdmins = processed.excludeSystemAdmins === "true";
    }

    if (processed.source === "") {
      delete processed.source;
    }

    return processed;
  },
  z.object({
    page: z.number().int().min(1).optional().default(1),
    pageSize: z.number().int().min(1).max(100).optional().default(25),
    level: z.enum(["error", "warn", "info", "debug", "all"]).optional().default("all"),
    source: z.enum(["all", "user", "system"]).optional().default("all"),
    category: z
      .enum(["all", ...SYSTEM_LOG_CATEGORIES])
      .optional()
      .default("all"),
    status: z.number().int().min(100).max(599).optional(),
    search: z.string().trim().max(200).optional().nullable(),
    path: z.string().trim().max(300).optional().nullable(),
    method: z.string().trim().max(20).optional().nullable(),
    userId: z.string().trim().max(100).optional().nullable(),
    instituteId: z.string().trim().max(100).optional().nullable(),
    from: z.number().int().optional().nullable(),
    to: z.number().int().optional().nullable(),
    includeMetaSearch: z.boolean().optional().default(false),
    excludeSystemAdmins: z.boolean().optional().default(false)
  })
);
