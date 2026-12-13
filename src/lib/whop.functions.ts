import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { cardIdSchema, chargeInput, depositChargeInput, fundCardInput, issueCardInput, paymentIdSchema, slugSchema } from "./whop";

const firebaseBearer = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const { firebaseIdToken } = await import("./db");
  const token = await firebaseIdToken();
  return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
});
async function session() {
  setResponseHeader("Cache-Control", "no-store");
  const { verifyFirebase } = await import("./pawapay.server");
  return verifyFirebase(getRequestHeader("authorization"));
}

/** Public: a buyer pays a link. The price comes from the saved link, never from the buyer. */
export const chargePayLink = createServerFn({ method: "POST" })
  .inputValidator((d) => chargeInput.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { chargeLink } = await import("./whop.server");
    return chargeLink(data, getRequestHeader("origin"));
  });
/** Public: tells the payment page whether Whop has confirmed this link's payment. */
export const payLinkState = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ slug: slugSchema, id: paymentIdSchema }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { linkPaymentState } = await import("./whop.server");
    return linkPaymentState(data.slug, data.id);
  });
export const chargeWhopDeposit = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => depositChargeInput.parse(d))
  .handler(async ({ data }) => {
    const s = await session();
    const { chargeDeposit } = await import("./whop.server");
    return chargeDeposit(s, data, getRequestHeader("origin"));
  });
export const whopDepositState = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => z.object({ id: paymentIdSchema }).parse(d))
  .handler(async ({ data }) => {
    const s = await session();
    const { depositPaymentState } = await import("./whop.server");
    return depositPaymentState(s, data.id);
  });
export const getLinkPayments = createServerFn({ method: "GET" })
  .middleware([firebaseBearer])
  .handler(async () => {
    const s = await session();
    const { linkPayments } = await import("./whop.server");
    return linkPayments(s);
  });
export const getRealCards = createServerFn({ method: "GET" })
  .middleware([firebaseBearer])
  .handler(async () => {
    const s = await session();
    const { cardsOverview } = await import("./whop.server");
    return cardsOverview(s);
  });
export const getRealCard = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => z.object({ id: cardIdSchema, reveal: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const s = await session();
    const { cardDetails } = await import("./whop.server");
    return cardDetails(s, data.id, data.reveal);
  });
export const issueRealCard = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => issueCardInput.parse(d))
  .handler(async ({ data }) => {
    const s = await session();
    const { issueCard } = await import("./whop.server");
    return issueCard(s, data);
  });
export const fundRealCard = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => fundCardInput.parse(d))
  .handler(async ({ data }) => {
    const s = await session();
    const { fundCard } = await import("./whop.server");
    return fundCard(s, data);
  });
export const setRealCardState = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => z.object({ id: cardIdSchema, action: z.enum(["freeze", "unfreeze", "cancel"]) }).parse(d))
  .handler(async ({ data }) => {
    const s = await session();
    const { setCardState } = await import("./whop.server");
    return setCardState(s, data.id, data.action);
  });
