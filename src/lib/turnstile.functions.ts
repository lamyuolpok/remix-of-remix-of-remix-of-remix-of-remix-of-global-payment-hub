import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const verifyTurnstile = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: z.string().min(1).max(2048) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: boolean; reason?: "not_configured" | "rejected" | "unavailable" }> => {
    const secret = process.env["TURNSTILE_SECRET_KEY"];
    if (!secret) return { ok: false, reason: "not_configured" };
    try {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({ secret, response: data.token }),
      });
      const body = (await res.json()) as { success?: boolean };
      return body.success === true ? { ok: true } : { ok: false, reason: "rejected" };
    } catch (error) {
      console.error("Turnstile verification failed", error);
      return { ok: false, reason: "unavailable" };
    }
  });
