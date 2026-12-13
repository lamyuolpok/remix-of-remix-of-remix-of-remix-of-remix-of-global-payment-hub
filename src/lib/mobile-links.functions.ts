import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { paymentInput } from "./pawapay";
import { slugSchema } from "./whop";

export const payMobileLink = createServerFn({ method: "POST" })
  .inputValidator((d) => paymentInput.extend({ slug: slugSchema, confirmed: z.literal(true) }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { chargeMobileLink } = await import("./mobile-links.server");
    return chargeMobileLink(data);
  });
export const checkMobileLink = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ slug: slugSchema, id: z.uuidv4() }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { mobileLinkState } = await import("./mobile-links.server");
    return mobileLinkState(data.slug, data.id);
  });