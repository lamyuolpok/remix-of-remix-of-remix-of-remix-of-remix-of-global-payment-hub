import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { paymentInput, bankInput, bankWithdrawalInput } from "./pawapay";
const firebaseBearer = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const { firebaseIdToken } = await import("./db");
  const token = await firebaseIdToken();
  return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
});
export const getPawaPayCatalogue = createServerFn({ method: "GET" }).handler(async () => {
  const { catalogue } = await import("./pawapay.server");
  return catalogue();
});
export const createPawaPayDeposit = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => paymentInput.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyFirebase, initiateDeposit } = await import("./pawapay.server");
    return initiateDeposit(await verifyFirebase(getRequestHeader("authorization")), data);
  });
export const checkPawaPayDeposit = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => z.object({ id: z.uuid() }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyFirebase, depositStatus } = await import("./pawapay.server");
    return depositStatus(await verifyFirebase(getRequestHeader("authorization")), data.id);
  });
export const createWithdrawalRequest = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => paymentInput.omit({ preAuthorisationCode: true }).parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyFirebase, withdrawalRequest } = await import("./pawapay.server");
    return withdrawalRequest(await verifyFirebase(getRequestHeader("authorization")), data);
  });
export const createSettlementRequest = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => bankInput.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyFirebase, bankRequest } = await import("./pawapay.server");
    return bankRequest(await verifyFirebase(getRequestHeader("authorization")), data);
  });
export const createBankWithdrawalRequest = createServerFn({ method: "POST" })
  .middleware([firebaseBearer])
  .inputValidator((d) => bankWithdrawalInput.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { verifyFirebase, bankWithdrawalRequest } = await import("./pawapay.server");
    return bankWithdrawalRequest(await verifyFirebase(getRequestHeader("authorization")), data);
  });
