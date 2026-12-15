/**
 * Customer inbound replies (Phase 1, mock only).
 * One shared conversation per customer inquiry: no ownership or assignment. AI only drafts;
 * a person sends. The predefined acknowledgment is the only automatic message. Intent never
 * drives workflow holds, and resuming never overrides mandatory compliance restrictions.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Tone } from "@/components/payflow-ui";
import {
  accounts,
  formatCurrency,
  type Client,
  type ClientConfig,
  type CustomerAccount,
  type InboundReplySettings,
} from "./payflow-data";

export const defaultAckTemplate =
  "Thank you for contacting us. We have received your message, and our team will review your inquiry and respond as soon as possible.";

export function inboundSettings(config?: Pick<ClientConfig, "inboundReplies">): InboundReplySettings {
  return config?.inboundReplies ?? { autoAck: true, waitMinutes: 30, template: defaultAckTemplate };
}

export const intents = [
  "Payment Plan Request",
  "Partial Payment Request",
  "Financial Hardship",
  "Balance Dispute / Proof Request",
  "Settlement Inquiry",
  "Already Paid",
  "Payment Failure / Technical Issue",
  "Wrong Customer / Account",
  "Stop Communication Request",
  "Attorney Representation",
  "General Inquiry",
  "Other",
  "Unclassified",
] as const;
export type Intent = (typeof intents)[number];

export const holdReasons = [
  "Already Paid",
  "Balance Dispute",
  "Wrong Customer / Account",
  "Financial Hardship",
  "Payment Arrangement Under Review",
  "Other",
] as const;

export type ConvStatus = "Awaiting Agent Reply" | "Agent Replied" | "Closed";
export const convStatuses: ConvStatus[] = ["Awaiting Agent Reply", "Agent Replied", "Closed"];
export const ackLabels = ["Pending", "Auto-Acknowledged", "Suppressed — Agent Replied", "Blocked", "Failed", "Not Applicable"] as const;
export type AckLabel = (typeof ackLabels)[number];
export type AckState = "pending" | "sent" | "suppressed" | "blocked" | "failed" | "na";

export interface Ack { state: AckState; since?: string; at?: string; reason?: string }
export type MsgKind = "customer" | "workflow" | "ack" | "agent";
export interface ReplyMessage {
  id: string; kind: MsgKind; from: string; to: string; subject: string; at: string; body: string;
  agent?: string; attachments?: string[]; unread?: boolean;
}
export interface AiDraft { id: string; text: string; at: string; by: string; kind: "Initial" | "Regenerated" }
export type Classification =
  | "AI Draft Accepted Without Changes"
  | "AI Draft Modified"
  | "AI Draft Completely Rewritten"
  | "Manually Drafted Without AI Assistance";
export interface ResponseAudit {
  messageId: string; by: string; at: string; latencyMinutes: number;
  classification: Classification; finalText: string; aiText?: string;
}
export interface AuditEntry { at: string; action: string; source: string; reason?: string }
export interface Draft { from: string; subject: string; body: string; attachments: string[]; aiText?: string }
export interface Conversation {
  id: string; clientId: string; accountId: string | null; customer: string; email: string; reference: string;
  subject: string; status: ConvStatus; ack: Ack; messages: ReplyMessage[];
  aiIntent: Intent; intent: Intent; intentBy?: string;
  aiDrafts: AiDraft[]; responses: ResponseAudit[]; audit: AuditEntry[];
  drafts: Record<string, Draft>; readBy: string[];
  closedBy?: string; closedAt?: string; reopenedAt?: string;
  demo?: { sendFailsOnce?: boolean; aiFailsOnce?: boolean };
}
export interface Hold { reason: string; remarks: string; by: string; at: string }
export interface ReplyState { convs: Conversation[]; holds: Record<string, Hold> }

/* ---------------- Pure helpers ---------------- */

export const customerMessages = (c: Conversation) => c.messages.filter((m) => m.kind === "customer");
export const latestCustomer = (c: Conversation) => customerMessages(c).at(-1);
export const latestReceivedAt = (c: Conversation) => latestCustomer(c)?.at ?? c.messages.at(-1)?.at ?? "";
export const unreadCount = (c: Conversation) => c.messages.filter((m) => m.unread).length;
export const previewOf = (c: Conversation) => (latestCustomer(c)?.body ?? "").replace(/\s+/g, " ").slice(0, 110);
export const isUnmatched = (c: Conversation) => c.accountId === null;
export const convStatusTone = (s: ConvStatus): Tone => (s === "Awaiting Agent Reply" ? "warning" : s === "Agent Replied" ? "success" : "neutral");

/** Customer messages since the last agent reply (the inquiry still waiting for a person). */
export function pendingCustomerMessages(c: Conversation) {
  let n = 0;
  for (let i = c.messages.length - 1; i >= 0; i--) {
    const m = c.messages[i]!;
    if (m.kind === "agent") break;
    if (m.kind === "customer") n++;
  }
  return n;
}

export interface AckView { label: AckLabel; text: string; short: string | null; tone: Tone; minutesLeft: number | null; urgent: boolean; reason?: string }

/** Acknowledgment status is separate from conversation status and reads the Client's live settings. */
export function ackView(c: Conversation, settings: InboundReplySettings, now: number): AckView {
  const reason = c.ack.reason ? { reason: c.ack.reason } : {};
  switch (c.ack.state) {
    case "pending": {
      if (!settings.autoAck) return { label: "Not Applicable", text: "Not Applicable", short: null, tone: "neutral", minutesLeft: null, urgent: false, reason: "Automated acknowledgment is turned off for this Client." };
      const due = Date.parse(c.ack.since ?? "") + settings.waitMinutes * 60000;
      const left = Math.max(0, Math.ceil((due - now) / 60000));
      const urgent = left <= Math.max(5, Math.round(settings.waitMinutes / 5));
      return { label: "Pending", text: `Pending — Auto-ack in ${left}m`, short: `Auto-ack in ${left}m`, tone: urgent ? "danger" : "info", minutesLeft: left, urgent };
    }
    case "sent": return { label: "Auto-Acknowledged", text: "Auto-Acknowledged", short: null, tone: "info", minutesLeft: null, urgent: false, ...reason };
    case "suppressed": return { label: "Suppressed — Agent Replied", text: "Suppressed — Agent Replied", short: null, tone: "neutral", minutesLeft: null, urgent: false, ...reason };
    case "blocked": return { label: "Blocked", text: "Blocked", short: null, tone: "danger", minutesLeft: null, urgent: false, ...reason };
    case "failed": return { label: "Failed", text: "Failed", short: null, tone: "danger", minutesLeft: null, urgent: false, ...reason };
    default: return { label: "Not Applicable", text: "Not Applicable", short: null, tone: "neutral", minutesLeft: null, urgent: false, ...reason };
  }
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean);

export type DiffPart = { text: string; type: "same" | "added" | "removed" };
/** Word-level diff between the AI draft and what the agent sent. */
export function wordDiff(a: string, b: string): DiffPart[] {
  const x = words(a), y = words(b);
  const dp: number[][] = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--)
    dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: DiffPart[] = [];
  const push = (text: string, type: DiffPart["type"]) => {
    const last = out.at(-1);
    if (last && last.type === type) last.text += ` ${text}`; else out.push({ text, type });
  };
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { push(x[i]!, "same"); i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) { push(x[i]!, "removed"); i++; }
    else { push(y[j]!, "added"); j++; }
  }
  while (i < x.length) push(x[i++]!, "removed");
  while (j < y.length) push(y[j++]!, "added");
  return out;
}

export function classifyResponse(aiText: string | undefined, finalText: string): Classification {
  if (!aiText) return "Manually Drafted Without AI Assistance";
  const a = words(aiText).join(" "), f = words(finalText).join(" ");
  if (a === f) return "AI Draft Accepted Without Changes";
  const kept = wordDiff(aiText, finalText).filter((p) => p.type === "same").reduce((n, p) => n + words(p.text).length, 0);
  return kept / Math.max(1, words(aiText).length) >= 0.4 ? "AI Draft Modified" : "AI Draft Completely Rewritten";
}

/** Sends that a mandatory restriction blocks, and workflow resumptions that current checks refuse. */
export const sendRestrictions: Record<string, string> = {
  "ct-20394": "This customer has opted out of email from this Client. Mandatory compliance restrictions cannot be overridden.",
};
export const resumeBlocks: Record<string, string> = {
  "ct-20394": "Resume blocked: an active email opt-out (mandatory compliance restriction) applies to this account. The workflow stays on hold.",
  "pp-12098": "Resume blocked: a payment covering the full balance has been confirmed for this account, so no further collection communication is due.",
};

export function enabledPaymentOptions(client: Client | undefined) {
  const o = client?.config.paymentOptions;
  return [
    { label: "Pay in Full", enabled: true },
    { label: "Partial Payment", enabled: o?.allowPartial ?? false },
    { label: "Payment Plan", enabled: o?.allowPlans ?? false },
  ];
}

/** Inline checks before a person may send; AI never sends. */
export function validateReply(
  d: Pick<Draft, "from" | "subject" | "body">,
  client: Client | undefined,
  eligibleEmails: string[],
  accountId: string | null,
): string[] {
  const issues: string[] = [];
  const o = client?.config.paymentOptions;
  if (!d.subject.trim() || !d.body.trim()) issues.push("Add a subject and a message before sending.");
  if (!eligibleEmails.length) issues.push("This Client has no verified, enabled sender identity. Replies cannot be sent until one is available.");
  else if (!eligibleEmails.includes(d.from)) issues.push("The selected sender identity is not eligible. Choose a verified, enabled sender for this Client.");
  if (/payment plan|instal+ments?/i.test(d.body) && !o?.allowPlans) issues.push("Payment plans are not enabled for this Client. Please update the response before sending.");
  if (/partial payment/i.test(d.body) && !o?.allowPartial) issues.push("Partial payments are not enabled for this Client. Please update the response before sending.");
  if (accountId && sendRestrictions[accountId]) issues.push(`Communication restriction: ${sendRestrictions[accountId]}`);
  return issues;
}

/** Mock contextual draft from the inquiry, verified account data and the Client's enabled options. */
export function suggestReply(c: Conversation, account: CustomerAccount | undefined, client: Client | undefined, variant = 0): string {
  const first = c.customer.split(" ")[0] ?? "there";
  const balance = account ? formatCurrency(account.outstanding) : "your balance";
  const ref = account?.reference ?? c.reference;
  const o = client?.config.paymentOptions;
  const options = [
    "pay the balance in full",
    ...(o?.allowPartial ? [`make a partial payment (minimum ${formatCurrency(o.minPartialAmount)})`] : []),
    ...(o?.allowPlans ? ["set up a payment plan"] : []),
  ];
  const portal = "You can do this at any time through your secure payment page — the link is in our original email.";
  const opening = variant % 2 === 0 ? `Hello ${first},\n\nThank you for getting back to us about account ${ref}.` : `Hi ${first},\n\nThanks for your message regarding account ${ref} — we appreciate you reaching out.`;
  const body: Record<Intent, string> = {
    "Payment Plan Request": o?.allowPlans
      ? `Your outstanding balance is ${balance}. We can set up a payment plan with weekly, biweekly or monthly payments that suit your budget. ${portal}`
      : `Your outstanding balance is ${balance}. Scheduled arrangements are not available on this account, but you can ${options.join(" or ")}. ${portal}`,
    "Partial Payment Request": o?.allowPartial
      ? `Your outstanding balance is ${balance}. You are welcome to make a partial payment of ${formatCurrency(o.minPartialAmount)} or more towards it. ${portal}`
      : `Your outstanding balance is ${balance}. Part payments are not available on this account, but you can ${options.join(" or ")}. ${portal}`,
    "Financial Hardship": `We are sorry to hear things are difficult right now. Your outstanding balance is ${balance}, and we would like to find an arrangement that is manageable. You can ${options.join(" or ")}. If none of these work for you, reply with what you can afford and we will review it.`,
    "Balance Dispute / Proof Request": `We understand you have questions about the balance of ${balance}. We are reviewing the account records and will send you a statement showing how the balance was calculated. Scheduled reminders are being reviewed while we look into this.`,
    "Settlement Inquiry": `Your outstanding balance is ${balance}. We have noted your settlement request and a team member is reviewing what can be offered on this account. In the meantime you can ${options.join(" or ")}.`,
    "Already Paid": `Thank you for letting us know. Our records still show ${balance} outstanding, so we are checking for your payment. Could you reply with the payment date, amount and confirmation number so we can locate it?`,
    "Payment Failure / Technical Issue": `We are sorry the payment did not go through. No amount was taken, and your balance remains ${balance}. Please try again with the same or another payment method. ${portal} If it fails again, reply with the error shown and we will help.`,
    "Wrong Customer / Account": `Thank you for telling us. We are reviewing the contact details on this account and will not ask you for payment while we confirm who it belongs to. Could you confirm your full name and the email address this message reached?`,
    "Stop Communication Request": `We have received your request to stop email contact about this account and are processing it. You will receive a confirmation once your preferences are updated.`,
    "Attorney Representation": `Thank you for letting us know you are represented. Please reply with your attorney's name and contact details so we can direct future correspondence to them.`,
    "General Inquiry": `Your outstanding balance is ${balance}. You can ${options.join(" or ")}. ${portal}`,
    Other: `We have reviewed your message. Your outstanding balance is ${balance}. Please let us know how we can help further.`,
    Unclassified: `We have reviewed your message. Your outstanding balance is ${balance}. Please let us know how we can help further.`,
  };
  const close = variant % 2 === 0 ? "Kind regards," : "Thank you,";
  return `${opening}\n\n${body[c.intent]}\n\n${close}\n${client?.config.senderName || client?.name || "Customer Care"}`;
}

/* ---------------- Seed ---------------- */

const T0 = Date.now();
const ago = (minutes: number) => new Date(T0 - minutes * 60000).toISOString();
const SENDER: Record<string, string> = { paypal: "collections@paypal.com", "canadian-tire": "billing@canadiantire.ca", "northstar-utilities": "billing@northstar.com" };
export const emailFor = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;

let seq = 0;
const mid = () => `m-${++seq}`;
type M = [kind: MsgKind, minutesAgo: number, body: string, agent?: string | undefined, unread?: boolean];

function seedConv(
  id: string, accountId: string, subject: string, intent: Intent, status: ConvStatus, ack: Ack, msgs: M[],
  extra: Partial<Conversation> = {},
): Conversation {
  const a = accounts.find((x) => x.id === accountId)!;
  const sender = SENDER[a.clientId] ?? "collections@payflow.io";
  const email = emailFor(a.customer);
  return {
    id, clientId: a.clientId, accountId, customer: a.customer, email, reference: a.reference, subject, status, ack,
    aiIntent: intent, intent, aiDrafts: [], responses: [], audit: [], drafts: {}, readBy: [],
    messages: msgs.map(([kind, m, body, agent, unread]) => ({
      id: mid(), kind, at: ago(m), body,
      from: kind === "customer" ? email : sender, to: kind === "customer" ? sender : email,
      subject: kind === "workflow" ? subject : `Re: ${subject}`,
      ...(agent ? { agent } : {}), ...(unread ? { unread: true } : {}),
    })),
    ...extra,
  };
}
const sys = (m: number, action: string, reason?: string): AuditEntry => ({ at: ago(m), action, source: "System", ...(reason ? { reason } : {}) });
const by = (m: number, action: string, source: string, reason?: string): AuditEntry => ({ at: ago(m), action, source, ...(reason ? { reason } : {}) });
const SUPPRESSED = "Auto-acknowledgment suppressed — Agent replied directly.";

const outreach = (name: string, amount: string) => `Hello ${name}, your balance of ${amount} is past due. You can pay securely online or contact us to discuss your options.`;
const robertAi = "Hello Robert,\n\nThank you for getting back to us about account CT-21877.\n\nYour next instalment is due on the date shown on your secure payment page, and the amount is unchanged. You can view your full schedule there at any time.\n\nKind regards,\nCanadian Tire Billing";
const priyaAi = "Hello Priya,\n\nThank you for getting back to us about account CT-22540.\n\nThank you for telling us. We are reviewing the contact details on this account and will not ask you for payment while we confirm who it belongs to. Could you confirm your full name and the email address this message reached?\n\nKind regards,\nCanadian Tire Billing";
const priyaFinal = "Hello Priya,\n\nThank you for getting back to us about account CT-22540.\n\nThank you for telling us. We are reviewing the contact details on this account and have paused payment requests while we confirm who it belongs to. Could you confirm your full name and date of birth so we can compare them with our records?\n\nKind regards,\nCanadian Tire Billing";
const marcusFinal = "Hello Marcus,\n\nYour promise to pay $5,400 is recorded for the agreed date and nothing further is needed until then. We will confirm once the payment is received.\n\nKind regards,\nNorthstar Billing";

function seedState(): ReplyState {
  seq = 0;
  const convs: Conversation[] = [
    seedConv("cr-1001", "pp-10482", "Your PayPal balance is past due", "Payment Plan Request", "Awaiting Agent Reply", { state: "pending", since: ago(12) }, [
      ["workflow", 60 * 26, outreach("John", "$4,250")],
      ["customer", 12, "Hi, I got your email about my balance. I can't pay $4,250 at once. Is there any way I can pay it monthly? I could manage around $350 a month starting next week.", undefined, true],
    ], { audit: [sys(12, "Automated acknowledgment scheduled")] }),
    seedConv("cr-1002", "pp-11021", "Reminder: your PayPal promise to pay", "Balance Dispute / Proof Request", "Agent Replied", { state: "suppressed", at: ago(60 * 5 - 10), reason: SUPPRESSED }, [
      ["workflow", 60 * 30, outreach("Sarah", "$8,900")],
      ["customer", 60 * 5, "This balance is wrong. I returned two items in June and the refunds were never applied. Please send me proof of how you got to $8,900."],
      ["agent", 60 * 5 - 10, "Hello Sarah,\n\nThank you for raising this. I have paused reminders on your account while we check the June refunds, and I will send you an itemised statement.\n\nKind regards,\nPayPal Collections", "Ahmed Raza"],
      ["customer", 60 * 3, "Thank you. The return references are RT-55120 and RT-55188."],
      ["agent", 60 * 3 - 25, "Hello Sarah,\n\nThanks for the references. Both returns are with our records team and I will update you as soon as they confirm the adjustment.\n\nKind regards,\nPayPal Collections", "Omar Farouk"],
    ], { audit: [sys(60 * 5, "Automated acknowledgment scheduled"), by(60 * 5 - 10, "Automated acknowledgment suppressed", "Ahmed Raza", SUPPRESSED), by(60 * 5 - 12, "Workflow placed on hold", "Zeeshan Ahmed", "Balance Dispute")] }),
    seedConv("cr-1003", "pp-12098", "Your next PayPal instalment", "Already Paid", "Awaiting Agent Reply", { state: "failed", at: ago(95), reason: "The email provider rejected the acknowledgment (temporary delivery error)." }, [
      ["workflow", 60 * 20, outreach("Michael", "$2,100")],
      ["customer", 125, "I already paid this in full by bank transfer on Friday. Confirmation number BT-884120. Please stop the reminders.", undefined, true],
    ], { demo: { sendFailsOnce: true }, audit: [sys(125, "Automated acknowledgment scheduled"), sys(95, "Automated acknowledgment failed", "The email provider rejected the acknowledgment (temporary delivery error)."), by(80, "Workflow placed on hold", "Maya Lopez", "Already Paid")] }),
    seedConv("cr-1004", "pp-88831", "Your PayPal payment plan", "Financial Hardship", "Awaiting Agent Reply", { state: "sent", at: ago(170) }, [
      ["workflow", 60 * 28, outreach("David", "$12,500")],
      ["customer", 200, "I lost my job last month and can't keep up with the payments right now.", undefined, true],
      ["ack", 170, defaultAckTemplate],
      ["customer", 40, "Following up on my earlier message — is there anything you can do to lower the payments for a few months?", undefined, true],
    ], { audit: [sys(200, "Automated acknowledgment scheduled"), sys(170, "Automated acknowledgment sent")] }),
    seedConv("cr-1005", "ct-20394", "Your Canadian Tire account balance", "Stop Communication Request", "Awaiting Agent Reply", { state: "blocked", at: ago(300), reason: "Customer opted out of email from this Client; the acknowledgment was not sent." }, [
      ["workflow", 60 * 32, outreach("Emily", "$7,300")],
      ["customer", 330, "Please stop emailing me about this. I do not want any more messages.", undefined, true],
    ], { audit: [sys(330, "Automated acknowledgment scheduled"), sys(300, "Automated acknowledgment blocked", "Customer opted out of email from this Client."), by(290, "Workflow placed on hold", "Zeeshan Ahmed", "Other")] }),
    seedConv("cr-1006", "ct-21877", "Your next Canadian Tire instalment", "General Inquiry", "Agent Replied", { state: "suppressed", at: ago(60 * 7), reason: SUPPRESSED }, [
      ["workflow", 60 * 40, outreach("Robert", "$1,900")],
      ["customer", 60 * 7 + 14, "Quick question — when exactly is my next instalment due, and has the amount changed?"],
      ["agent", 60 * 7, robertAi, "Maya Lopez"],
    ], {
      aiDrafts: [{ id: "ai-s1", text: robertAi, at: ago(60 * 7 + 3), by: "Maya Lopez", kind: "Initial" }],
      audit: [sys(60 * 7 + 14, "Automated acknowledgment scheduled"), by(60 * 7, "Automated acknowledgment suppressed", "Maya Lopez", SUPPRESSED)],
    }),
    seedConv("cr-1007", "ct-22540", "Your Canadian Tire account balance", "Wrong Customer / Account", "Awaiting Agent Reply", { state: "pending", since: ago(26) }, [
      ["workflow", 60 * 80, outreach("Priya", "$3,200")],
      ["customer", 60 * 52, "I think you have the wrong person. I have never had a Canadian Tire account."],
      ["agent", 60 * 51 + 40, priyaFinal, "Zeeshan Ahmed"],
      ["customer", 26, "You closed this but I am still getting letters at my address. This is not my account — please fix it.", undefined, true],
    ], {
      closedBy: "Zeeshan Ahmed", closedAt: ago(60 * 48), reopenedAt: ago(26),
      aiDrafts: [{ id: "ai-s2", text: priyaAi, at: ago(60 * 51 + 50), by: "Zeeshan Ahmed", kind: "Initial" }],
      audit: [sys(60 * 52, "Automated acknowledgment scheduled"), by(60 * 51 + 40, "Automated acknowledgment suppressed", "Zeeshan Ahmed", SUPPRESSED), by(60 * 48, "Conversation closed", "Zeeshan Ahmed"), sys(26, "Conversation reopened", "New customer reply received"), sys(26, "Automated acknowledgment scheduled")],
    }),
    seedConv("cr-1008", "ns-30112", "Your Northstar Utilities balance", "Payment Failure / Technical Issue", "Awaiting Agent Reply", { state: "na", reason: "Automated acknowledgment is turned off for this Client." }, [
      ["workflow", 60 * 22, outreach("Laura", "$2,450")],
      ["customer", 48, "I tried to pay twice through the link and it keeps saying 'payment could not be processed'. My card is fine everywhere else.", undefined, true],
    ], { demo: { aiFailsOnce: true } }),
    seedConv("cr-1009", "ns-31450", "Your Northstar Utilities promise to pay", "General Inquiry", "Closed", { state: "na", reason: "Automated acknowledgment is turned off for this Client." }, [
      ["workflow", 60 * 100, outreach("Marcus", "$5,400")],
      ["customer", 60 * 76, "Just checking that my promise to pay is still on file for the 1st."],
      ["agent", 60 * 75 + 35, marcusFinal, "Sarah Chen"],
    ], { closedBy: "Sarah Chen", closedAt: ago(60 * 75), audit: [by(60 * 75, "Conversation closed", "Sarah Chen")] }),
  ];
  const resp = (id: string, agent: string, classification: Classification, aiText?: string) => {
    const c = convs.find((x) => x.id === id)!;
    const agentMsgs = c.messages.filter((m) => m.kind === "agent" && m.agent === agent);
    for (const m of agentMsgs) {
      const prev = [...c.messages].filter((x) => x.kind === "customer" && x.at < m.at).at(-1);
      c.responses.push({
        messageId: m.id, by: agent, at: m.at, classification, finalText: m.body,
        latencyMinutes: prev ? Math.round((Date.parse(m.at) - Date.parse(prev.at)) / 60000) : 0,
        ...(aiText ? { aiText } : {}),
      });
    }
  };
  resp("cr-1002", "Ahmed Raza", "Manually Drafted Without AI Assistance");
  resp("cr-1002", "Omar Farouk", "Manually Drafted Without AI Assistance");
  resp("cr-1006", "Maya Lopez", "AI Draft Accepted Without Changes", robertAi);
  resp("cr-1007", "Zeeshan Ahmed", "AI Draft Modified", priyaAi);
  resp("cr-1009", "Sarah Chen", "Manually Drafted Without AI Assistance");

  const unmatched = (id: string, clientId: string, from: string, name: string, subject: string, m: number, body: string): Conversation => ({
    id, clientId, accountId: null, customer: name, email: from, reference: "—", subject, status: "Awaiting Agent Reply",
    ack: { state: "na", reason: "No acknowledgment is sent until the email is linked to a customer account." },
    aiIntent: "Unclassified", intent: "Unclassified", aiDrafts: [], responses: [], audit: [], drafts: {}, readBy: [],
    messages: [{ id: mid(), kind: "customer", from, to: SENDER[clientId] ?? "", subject, at: ago(m), body, unread: true }],
  });
  convs.push(
    unmatched("cr-2001", "paypal", "jsmith.home@mailbox.example", "J. Smith", "Re: payment", 95, "Hello, I am replying from my personal address. I received a notice about my PayPal balance and want to arrange monthly payments. My name is John Smith."),
    unmatched("cr-2002", "canadian-tire", "accounts@chenfamily.example", "Chen Family", "Question about a reminder", 60 * 9, "We received a reminder addressed to Robert. Can you tell us which account this relates to?"),
  );
  return {
    convs,
    holds: {
      "pp-11021": { reason: "Balance Dispute", remarks: "Customer disputes June refunds; statement requested.", by: "Zeeshan Ahmed", at: ago(60 * 5 - 12) },
      "pp-12098": { reason: "Already Paid", remarks: "Bank transfer BT-884120 being traced.", by: "Maya Lopez", at: ago(80) },
      "ct-20394": { reason: "Other", remarks: "Customer asked for all contact to stop.", by: "Zeeshan Ahmed", at: ago(290) },
    },
  };
}

/* ---------------- Store ---------------- */

const seed = seedState();
let state: ReplyState = seed;
const listeners = new Set<() => void>();
function set(next: ReplyState) { state = next; listeners.forEach((l) => l()); }
const patch = (id: string, fn: (c: Conversation) => Conversation) =>
  set({ ...state, convs: state.convs.map((c) => (c.id === id ? fn(c) : c)) });
const iso = (now: number) => new Date(now).toISOString();
const without = <T extends object, K extends keyof T>(o: T, k: K): Omit<T, K> => { const { [k]: _, ...rest } = o; return rest; };

export function useReplies() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state, () => seed);
}
export const getReplyState = () => state;
export function resetReplies() { set(seedState()); }

/** Current time after mount (null during server render) so countdowns never mismatch on hydration. */
export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Opening a conversation clears unread markers; it never resolves the inquiry. */
export function markRead(id: string, userId: string) {
  const c = state.convs.find((x) => x.id === id);
  if (!c || (!unreadCount(c) && c.readBy.includes(userId))) return;
  patch(id, (x) => ({ ...x, readBy: [...new Set([...x.readBy, userId])], messages: x.messages.map((m) => (m.unread ? without(m, "unread") : m)) }));
}
export function markNotificationRead(id: string, userId: string) {
  patch(id, (x) => (x.readBy.includes(userId) ? x : { ...x, readBy: [...x.readBy, userId] }));
}
/** Correcting the intent only informs drafting and later evaluation; it triggers nothing. */
export function setIntent(id: string, intent: Intent, user: string) {
  patch(id, (x) => ({ ...x, intent, intentBy: user }));
}
export function saveDraft(id: string, userId: string, draft: Draft) {
  patch(id, (x) => ({ ...x, drafts: { ...x.drafts, [userId]: draft } }));
}
export function discardDraft(id: string, userId: string) {
  patch(id, (x) => ({ ...x, drafts: without(x.drafts, userId) }));
}
export function recordAiDraft(id: string, text: string, user: string, now = Date.now()) {
  patch(id, (x) => ({ ...x, aiDrafts: [...x.aiDrafts, { id: `ai-${x.aiDrafts.length + 1}-${now}`, text, at: iso(now), by: user, kind: x.aiDrafts.length ? "Regenerated" : "Initial" }] }));
}
/** One-time mock AI outage for the demo conversation; manual drafting stays available. */
export function consumeAiFailure(id: string) {
  const c = state.convs.find((x) => x.id === id);
  if (!c?.demo?.aiFailsOnce) return false;
  patch(id, (x) => ({ ...x, demo: { ...x.demo, aiFailsOnce: false } }));
  return true;
}

function agentMessage(c: Conversation, input: { from: string; subject: string; body: string; attachments?: string[]; by: string; aiText?: string | undefined }, now: number): Conversation {
  const at = iso(now);
  const id = `m-a-${now}-${c.messages.length}`;
  const last = latestCustomer(c);
  const pending = c.ack.state === "pending";
  return {
    ...c,
    status: "Agent Replied",
    ack: pending ? { state: "suppressed", at, reason: SUPPRESSED } : c.ack,
    messages: [...c.messages.map((m) => (m.unread ? without(m, "unread") : m)), {
      id, kind: "agent", from: input.from, to: c.email, subject: input.subject, at, body: input.body, agent: input.by,
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    }],
    responses: [...c.responses, {
      messageId: id, by: input.by, at, finalText: input.body,
      latencyMinutes: last ? Math.max(0, Math.round((now - Date.parse(last.at)) / 60000)) : 0,
      classification: classifyResponse(input.aiText, input.body),
      ...(input.aiText ? { aiText: input.aiText } : {}),
    }],
    audit: pending ? [...c.audit, { at, action: "Automated acknowledgment suppressed", source: input.by, reason: SUPPRESSED }] : c.audit,
  };
}

export type SendResult = { ok: true } | { ok: false; kind: "failed" | "blocked"; message: string };

/** Only a person calls this. A blocked or failed send leaves the conversation untouched. */
export function sendReply(
  id: string,
  input: { from: string; subject: string; body: string; attachments: string[]; by: string; userId: string; aiText?: string | undefined },
  now = Date.now(),
): SendResult {
  const c = state.convs.find((x) => x.id === id);
  if (!c || c.accountId === null) return { ok: false, kind: "blocked", message: "Link this email to a customer account before replying." };
  const restriction = sendRestrictions[c.accountId];
  if (restriction) {
    patch(id, (x) => ({ ...x, audit: [...x.audit, { at: iso(now), action: "Agent reply blocked", source: input.by, reason: restriction }] }));
    return { ok: false, kind: "blocked", message: `Reply blocked — not sent. ${restriction}` };
  }
  if (c.demo?.sendFailsOnce) {
    patch(id, (x) => ({ ...x, demo: { ...x.demo, sendFailsOnce: false } }));
    return { ok: false, kind: "failed", message: "Reply not sent — the email provider did not accept the message. Your draft is kept; try again." };
  }
  patch(id, (x) => ({ ...agentMessage(x, input, now), drafts: without(x.drafts, input.userId) }));
  return { ok: true };
}

/** Demo: a colleague answers the same shared conversation. */
export function otherAgentReply(id: string, agent: string, now = Date.now()) {
  patch(id, (x) => agentMessage(x, {
    from: x.messages.find((m) => m.kind === "workflow")?.from ?? SENDER[x.clientId] ?? "", subject: `Re: ${x.subject}`, by: agent,
    body: `Hello ${x.customer.split(" ")[0]},\n\nThank you for your message. I have reviewed your account and will follow up with the details shortly.\n\nKind regards,\n${agent}`,
  }, now));
}

function receive(c: Conversation, body: string, now: number, from?: string): Conversation {
  const at = iso(now);
  const fresh = c.status !== "Awaiting Agent Reply";
  const reopened = c.status === "Closed";
  const blocked = c.accountId ? sendRestrictions[c.accountId] : undefined;
  return {
    ...without(c, "closedBy"),
    status: "Awaiting Agent Reply",
    readBy: [],
    ...(reopened ? { reopenedAt: at } : {}),
    // One acknowledgment per pending inquiry: further messages keep the existing cycle.
    ack: !fresh ? c.ack : blocked ? { state: "blocked", at, reason: blocked } : { state: "pending", since: at },
    messages: [...c.messages, { id: `m-c-${now}-${c.messages.length}`, kind: "customer", from: from ?? c.email, to: c.messages.find((m) => m.kind === "workflow")?.from ?? SENDER[c.clientId] ?? "", subject: `Re: ${c.subject}`, at, body, unread: true }],
    audit: [
      ...c.audit,
      ...(reopened ? [{ at, action: "Conversation reopened", source: "System", reason: "New customer reply received" }] : []),
      ...(fresh ? [blocked ? { at, action: "Automated acknowledgment blocked", source: "System", reason: blocked } : { at, action: "Automated acknowledgment scheduled", source: "System" }] : []),
    ],
  };
}
/** Demo: a further customer email arrives; a closed conversation reopens automatically. */
export function customerReply(id: string, body: string, now = Date.now()) {
  patch(id, (x) => receive(x, body, now));
}

function acknowledge(c: Conversation, s: InboundReplySettings, now: number): Conversation {
  const at = iso(now);
  const from = c.messages.find((m) => m.kind === "workflow")?.from ?? SENDER[c.clientId] ?? "";
  return {
    ...c, // status stays Awaiting Agent Reply: an acknowledgment is not an answer.
    ack: { state: "sent", at },
    messages: [...c.messages, { id: `m-k-${now}-${c.messages.length}`, kind: "ack", from, to: c.email, subject: `Re: ${c.subject}`, at, body: s.template }],
    audit: [...c.audit, { at, action: "Automated acknowledgment sent", source: "System" }],
  };
}
/** Sends the predefined acknowledgment for every pending inquiry whose waiting period has ended. */
export function processDueAcks(now: number, settingsFor: (clientId: string) => InboundReplySettings) {
  const due = (c: Conversation) => {
    const s = settingsFor(c.clientId);
    return c.ack.state === "pending" && c.status === "Awaiting Agent Reply" && s.autoAck && now >= Date.parse(c.ack.since ?? "") + s.waitMinutes * 60000;
  };
  if (!state.convs.some(due)) return false;
  set({ ...state, convs: state.convs.map((c) => (due(c) ? acknowledge(c, settingsFor(c.clientId), now) : c)) });
  return true;
}
/** Demo: end the waiting period now. */
export function expireAckNow(id: string, s: InboundReplySettings, now = Date.now()) {
  patch(id, (x) => (x.ack.state === "pending" && s.autoAck ? acknowledge(x, s, now) : x));
}

/** Closing keeps the trail and any workflow hold; it never resumes a workflow. */
export function closeConversation(id: string, user: string, now = Date.now()) {
  const at = iso(now);
  patch(id, (x) => ({
    ...x, status: "Closed", closedBy: user, closedAt: at,
    ack: x.ack.state === "pending" ? { state: "suppressed", at, reason: "Conversation closed before the waiting period ended." } : x.ack,
    messages: x.messages.map((m) => (m.unread ? without(m, "unread") : m)),
    audit: [...x.audit, { at, action: "Conversation closed", source: user }],
  }));
}

const accountAudit = (accountId: string, entry: AuditEntry, s: ReplyState): Conversation[] =>
  s.convs.map((c) => (c.accountId === accountId ? { ...c, audit: [...c.audit, entry] } : c));

/** Manual only: suspends scheduled collection communications; manual replies stay available. */
export function holdWorkflow(accountId: string, reason: string, remarks: string, user: string, now = Date.now()) {
  const at = iso(now);
  set({
    convs: accountAudit(accountId, { at, action: "Workflow placed on hold", source: user, reason: remarks ? `${reason} — ${remarks}` : reason }, state),
    holds: { ...state.holds, [accountId]: { reason, remarks, by: user, at } },
  });
}
export type ResumeResult = { ok: true } | { ok: false; message: string };
/** Resumes only when payment, compliance and eligibility checks allow; never overrides them. */
export function resumeWorkflow(accountId: string, user: string, now = Date.now()): ResumeResult {
  const at = iso(now);
  const account = accounts.find((a) => a.id === accountId);
  const blocked = resumeBlocks[accountId] ?? (account && account.outstanding <= 0 ? "Resume blocked: this account has been fully paid." : undefined);
  if (blocked) {
    set({ ...state, convs: accountAudit(accountId, { at, action: "Workflow resumption blocked", source: user, reason: blocked }, state) });
    return { ok: false, message: blocked };
  }
  set({ convs: accountAudit(accountId, { at, action: "Workflow resumed", source: user }, state), holds: without(state.holds, accountId) });
  return { ok: true };
}

/** Links an unmatched email to an account; it joins that customer's existing conversation when there is one. */
export function associateUnmatched(id: string, account: CustomerAccount, user: string, now = Date.now()): string {
  const u = state.convs.find((x) => x.id === id);
  if (!u || u.accountId !== null) return id;
  const at = iso(now);
  const linked: AuditEntry = { at, action: "Unmatched reply linked to account", source: user, reason: `${u.email} → ${account.reference}` };
  const target = state.convs.filter((c) => c.accountId === account.id).sort((a, b) => latestReceivedAt(b).localeCompare(latestReceivedAt(a)))[0];
  if (target) {
    const body = u.messages[0]?.body ?? "";
    set({ ...state, convs: state.convs.filter((c) => c.id !== id).map((c) => {
      if (c.id !== target.id) return c;
      const merged = receive(c, body, Date.parse(u.messages[0]?.at ?? at) || now, u.email);
      return { ...merged, messages: [...merged.messages].sort((x, y) => x.at.localeCompare(y.at)), audit: [...merged.audit, linked] };
    }) });
    return target.id;
  }
  patch(id, (x) => ({ ...x, accountId: account.id, customer: account.customer, reference: account.reference, ack: { state: "pending", since: at }, audit: [...x.audit, linked, { at, action: "Automated acknowledgment scheduled", source: "System" }] }));
  return id;
}

export function delinquencyStage(account: CustomerAccount) {
  if (/early/i.test(account.journey)) return "Early stage (1–30 days past due)";
  if (/escalat/i.test(account.journey)) return "Late stage (90+ days past due)";
  return "Mid stage (31–90 days past due)";
}
/** Illustrative next send time for the workflow enrollment. */
export function nextScheduled(account: CustomerAccount) {
  const d = new Date(T0);
  d.setDate(d.getDate() + 1 + (account.reference.length % 3));
  d.setHours(14, 0, 0, 0);
  return d.toISOString();
}
