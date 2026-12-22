import { z } from "zod";

export const credentials = z.object({
  email: z.email().max(254),
  password: z.string().min(12, "Use at least 12 characters").max(128),
});
