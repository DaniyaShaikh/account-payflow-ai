import { beforeEach, describe, expect, it } from "vitest";
import { accounts, clients } from "./payflow-data";
import {
  ackView, associateUnmatched, classifyResponse, closeConversation, customerReply, getReplyState, holdWorkflow,
  inboundSettings, processDueAcks, resetReplies, resumeWorkflow, sendReply, setIntent, validateReply,
} from "./reply-data";

const conv = (id: string) => getReplyState().convs.find((c) => c.id === id)!;
const settings = inboundSettings();
const send = (id: string, body = "Hello, here is our answer.") =>
  sendReply(id, { from: "collections@paypal.com", subject: "Re: test", body, attachments: [], by: "Maya Lopez", userId: "u-maya" });
const paypal = clients.find((c) => c.id === "paypal")!;

describe("customer replies", () => {
  beforeEach(() => resetReplies());

  it("defaults the acknowledgment waiting period to 30 minutes", () => {
    expect(settings).toMatchObject({ autoAck: true, waitMinutes: 30 });
  });

  it("an agent reply before the deadline suppresses the acknowledgment and marks Agent Replied", () => {
    expect(conv("cr-1001").ack.state).toBe("pending");
    expect(send("cr-1001")).toEqual({ ok: true });
    const c = conv("cr-1001");
    expect(c.status).toBe("Agent Replied");
    expect(c.ack).toMatchObject({ state: "suppressed", reason: "Auto-acknowledgment suppressed — Agent replied directly." });
    expect(c.messages.at(-1)).toMatchObject({ kind: "agent", agent: "Maya Lopez" });
    processDueAcks(Date.now() + 3600000, () => settings);
    expect(conv("cr-1001").messages.some((m) => m.kind === "ack")).toBe(false);
  });

  it("an expired waiting period sends one acknowledgment and keeps Awaiting Agent Reply", () => {
    const later = Date.now() + 31 * 60000;
    expect(processDueAcks(later, () => settings)).toBe(true);
    customerReply("cr-1001", "Anyone there?", later + 1000);
    processDueAcks(later + 3600000, () => settings);
    const c = conv("cr-1001");
    expect(c.status).toBe("Awaiting Agent Reply");
    expect(c.ack.state).toBe("sent");
    expect(c.messages.filter((m) => m.kind === "ack")).toHaveLength(1);
  });

  it("shows Not Applicable with no countdown when acknowledgment is disabled", () => {
    const v = ackView(conv("cr-1001"), { ...settings, autoAck: false }, Date.now());
    expect(v.label).toBe("Not Applicable");
    expect(v.minutesLeft).toBeNull();
  });

  it("uses the configured waiting period for the countdown", () => {
    const c = conv("cr-1001");
    const at = Date.parse(c.ack.since!);
    expect(ackView(c, { ...settings, waitMinutes: 45 }, at + 10 * 60000).text).toBe("Pending — Auto-ack in 35m");
  });

  it("a blocked or failed send is never recorded as sent", () => {
    const blocked = send("cr-1005");
    expect(blocked).toMatchObject({ ok: false, kind: "blocked" });
    expect(conv("cr-1005").status).toBe("Awaiting Agent Reply");
    expect(send("cr-1003")).toMatchObject({ ok: false, kind: "failed" });
    expect(conv("cr-1003").messages.some((m) => m.kind === "agent")).toBe(false);
    expect(send("cr-1003")).toEqual({ ok: true });
  });

  it("closing keeps the trail and the hold, and a new customer reply reopens", () => {
    const before = conv("cr-1002").messages.length;
    closeConversation("cr-1002", "Maya Lopez");
    expect(conv("cr-1002")).toMatchObject({ status: "Closed", closedBy: "Maya Lopez" });
    expect(conv("cr-1002").messages).toHaveLength(before);
    expect(getReplyState().holds["pp-11021"]).toBeDefined();
    customerReply("cr-1002", "One more thing.");
    expect(conv("cr-1002").status).toBe("Awaiting Agent Reply");
    expect(conv("cr-1002").reopenedAt).toBeDefined();
    expect(conv("cr-1002").ack.state).toBe("pending");
  });

  it("holds and resumes manually, and never overrides compliance or a paid account", () => {
    holdWorkflow("pp-10482", "Financial Hardship", "", "Maya Lopez");
    expect(getReplyState().holds["pp-10482"]).toMatchObject({ reason: "Financial Hardship", by: "Maya Lopez" });
    expect(resumeWorkflow("pp-10482", "Maya Lopez")).toEqual({ ok: true });
    expect(getReplyState().holds["pp-10482"]).toBeUndefined();
    expect(resumeWorkflow("ct-20394", "Zeeshan Ahmed").ok).toBe(false);
    expect(resumeWorkflow("pp-12098", "Zeeshan Ahmed").ok).toBe(false);
    expect(getReplyState().holds["ct-20394"]).toBeDefined();
  });

  it("correcting intent does not hold a workflow or change status", () => {
    setIntent("cr-1001", "Balance Dispute / Proof Request", "Maya Lopez");
    expect(getReplyState().holds["pp-10482"]).toBeUndefined();
    expect(conv("cr-1001")).toMatchObject({ status: "Awaiting Agent Reply", aiIntent: "Payment Plan Request" });
  });

  it("links an unmatched email into the customer's existing conversation", () => {
    const id = associateUnmatched("cr-2001", accounts.find((a) => a.id === "pp-10482")!, "Maya Lopez");
    expect(id).toBe("cr-1001");
    expect(getReplyState().convs.some((c) => c.id === "cr-2001")).toBe(false);
    expect(conv("cr-1001").messages.filter((m) => m.kind === "customer")).toHaveLength(2);
  });

  it("classifies how the agent used the AI draft", () => {
    const ai = "Hello John, your balance is 4250 and you can pay online at any time using your secure link.";
    expect(classifyResponse(undefined, "Hi")).toBe("Manually Drafted Without AI Assistance");
    expect(classifyResponse(ai, ai)).toBe("AI Draft Accepted Without Changes");
    expect(classifyResponse(ai, ai.replace("at any time", "today"))).toBe("AI Draft Modified");
    expect(classifyResponse(ai, "We will call you tomorrow.")).toBe("AI Draft Completely Rewritten");
  });

  it("flags unavailable payment options and ineligible senders before sending", () => {
    const noPlans = { ...paypal, config: { ...paypal.config, paymentOptions: { ...paypal.config.paymentOptions, allowPlans: false } } };
    expect(validateReply({ from: "a@x.com", subject: "s", body: "We can offer a payment plan." }, noPlans, ["a@x.com"], "pp-10482"))
      .toEqual(["Payment plans are not enabled for this Client. Please update the response before sending."]);
    expect(validateReply({ from: "b@x.com", subject: "s", body: "Hello" }, paypal, ["a@x.com"], "pp-10482")).toHaveLength(1);
    expect(validateReply({ from: "a@x.com", subject: "s", body: "Hello" }, paypal, ["a@x.com"], "pp-10482")).toEqual([]);
  });
});
