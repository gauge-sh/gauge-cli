import { z } from "zod";

export const getSurveyQuerySchema = z.object({
  /** The org a signed-in member answers for (slug or id). */
  org: z.string().max(200).optional(),
});

export const surveyCreditsSchema = z.object({
  credits: z.number().int(),
  organizationName: z.string(),
});

export const getSurveyResponseSchema = z.object({
  /** Instructions for the agent: every question, and how to submit. */
  markdown: z.string(),
  /** Whether the response will be tied to the signed-in member and org. */
  personal: z.boolean(),
  organizationName: z.string().nullable(),
  /** Credits the org earns with its first response, while that's on offer. */
  creditOffer: surveyCreditsSchema.nullable(),
});
export type GetSurveyResponse = z.infer<typeof getSurveyResponseSchema>;

/** What the CLI sends: the agent's answers file, plus who's answering. The
 *  server checks the answers against the survey and lists every problem. */
export const submitSurveyBodySchema = z
  .object({
    via: z.literal("agent"),
    agent: z.string().max(100).optional(),
    org: z.string().max(200).optional(),
    company: z.string().max(200).optional(),
    email: z.string().max(254).optional(),
    answers: z.record(z.string(), z.unknown()),
  })
  .passthrough();
export type SubmitSurveyBody = z.input<typeof submitSurveyBodySchema>;

export const submitSurveyResponseSchema = z
  .object({
    id: z.string(),
    message: z.string(),
    /** A private page comparing these answers with everyone else's. */
    resultsUrl: z.string(),
    credits: z
      .object({ granted: z.number().int(), organizationName: z.string() })
      .optional(),
  })
  .passthrough();
export type SubmitSurveyResponse = z.infer<typeof submitSurveyResponseSchema>;
