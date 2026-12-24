import { z } from "zod";

export const contactMessageSchema = z.object({
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  subject: z.string().trim().min(3).max(200).regex(/^[^\r\n]+$/),
  message: z.string().trim().min(10).max(5000)
});

export type ContactMessageDto = z.infer<typeof contactMessageSchema>;
