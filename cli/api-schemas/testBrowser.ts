import { z } from "zod";

export const testBrowserSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fresh") }).strict(),
  z
    .object({
      kind: z.literal("saved"),
      name: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
    })
    .strict(),
]);
export type TestBrowser = z.infer<typeof testBrowserSchema>;
