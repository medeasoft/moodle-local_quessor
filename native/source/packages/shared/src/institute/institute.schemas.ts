import { z } from "zod";

const optionalContactEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.email("email-validation").nullable().optional()
);

export const createInstituteSchema = z
  .object({
    name: z.string().min(2, "institute_create_name_length").max(100, "institute_create_name_length"),
    ownerEmail: z.email("email-validation")
  })

export const updateInstituteSchema = z.object({
  name: z.string().min(2, "institute_update_name_length").max(100, "institute_update_name_length").optional(),
  credit: z.number().int().min(0).optional(),
  contactEmail: optionalContactEmail
});

export const updateInstituteByInstituteSchema = z.object({
  name: z.string().min(2, "institute_update_name_length").max(100, "institute_update_name_length").optional(),
  contactEmail: optionalContactEmail
}).strict();

export const billingInvoiceProfileSchema = z.object({
  invoiceType: z.enum(["INDIVIDUAL", "CORPORATE"]),
  name: z.string().min(2).max(100),
  surname: z.string().min(2).max(100),
  phoneNumber: z.string().regex(/^5\d{9}$/),
  address: z.string().min(5).max(255),
  vknOrTckn: z.string().trim().min(10).max(11).optional(),
  vergiDairesi: z.string().trim().min(2).max(100).optional(),
  firmaAdi: z.string().trim().min(2).max(100).optional()
}).superRefine((data, ctx) => {
  if (data.invoiceType !== "CORPORATE") return;
  if (!data.vknOrTckn) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_vkn_or_tckn", path: ["vknOrTckn"] });
  if (!data.vergiDairesi) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_vergi_dairesi", path: ["vergiDairesi"] });
  if (!data.firmaAdi) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_firma_adi", path: ["firmaAdi"] });
});

// Type exports
export type CreateInstituteDto = z.infer<typeof createInstituteSchema>;
export type UpdateInstituteDto = z.infer<typeof updateInstituteSchema>;
export type UpdateInstituteByInstituteDto = z.infer<typeof updateInstituteByInstituteSchema>;
export type BillingInvoiceProfileDto = z.infer<typeof billingInvoiceProfileSchema>;
