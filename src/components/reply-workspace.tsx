import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bold, Italic, List, Paperclip, PanelLeft, PanelRight, Sparkles, X } from "lucide-react";
import { Btn, EmptyState, SearchInput, Skeleton, StatusPill } from "./payflow-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useRole } from "@/lib/role-context";
import { accounts, clientName, formatCurrency } from "@/lib/payflow-data";
import { paymentTokenForAccount } from "@/lib/payment-data";
import { subClientNameFor } from "@/lib/portfolio-data";
import { eligibleSenders, getEmailSetup } from "@/lib/sender-data";
import {
  closeConversation, consumeAiFailure, convStatusTone, customerReply, delinquencyStage, discardDraft, enabledPaymentOptions,
  expireAckNow, intents, isUnmatched, latestReceivedAt, markRead, otherAgentReply, previewOf, recordAiDraft, resetReplies,
  saveDraft, sendReply, setIntent, suggestReply, unreadCount, useNow, validateReply, wordDiff,
  type Conversation, type Intent, type ReplyMessage,
} from "@/lib/reply-data";
import { AckPill, WorkflowHoldCard, elapsed, fmtDateTime, useReplyScope } from "./reply-shared";

/** Light formatting: **bold**, _italic_ and "- " bullet lines. */
function RichText({ text }: { text: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((part, i) =>
      part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong>
        : part.startsWith("_") && part.endsWith("_") && part.length > 2 ? <em key={i}>{part.slice(1, -1)}</em> : part);
  return (
    <div className="space-y-1 text-[13px] leading-relaxed break-words">
      {text.split("\n").map((line, i) =>
        line.startsWith("- ") ? <p key={i} className="pl-4 before:-ml-3 before:mr-1.5 before:content-['•']">{inline(line.slice(2))}</p>
          : line.trim() ? <p key={i}>{inline(line)}</p> : <div key={i} className="h-1.5" />)}
    </div>
  );
}

const senderLabel = (m: ReplyMessage, customer: string) =>
  m.kind === "customer" ? `Customer — ${customer}` : m.kind === "workflow" ? "PayFlow — Workflow Communication"
    : m.kind === "ack" ? "PayFlow — Automated Acknowledgment" : `Agent — ${m.agent ?? "Agent"}`;
const bubble: Record<ReplyMessage["kind"], string> = {
  customer: "border-info/25 bg-info/5 mr-6 sm:mr-12",
  workflow: "border-border bg-surface ml-6 sm:ml-12",
  ack: "border-dashed border-border-strong bg-muted/40 ml-6 sm:ml-12",
  agent: "border-primary/25 bg-primary/5 ml-6 sm:ml-12",
};

export function ReplyWorkspace({ conversationId }: { conversationId: string }) {
  const { convs, userId } = useReplyScope();
  const now = useNow();
  const conv = convs.find((c) => c.id === conversationId);
  const [showLeft, setShowLeft] = useState(false);
  const [showRight, setShowRight] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => { if (conv) markRead(conv.id, userId); }, [conv?.id, conv?.messages.length, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (now === null) return <div className="space-y-3" aria-busy="true"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>;
  if (!conv) {
    return <EmptyState title="Conversation not available" description="It may have been linked to another conversation, or it belongs to a Client you are not assigned to."
      action={<Link to="/communications" search={{ tab: "replies" }}><Btn>Back to Customer Replies</Btn></Link>} />;
  }
  const needle = q.trim().toLowerCase();
  const inbox = convs.filter((c) => !isUnmatched(c) && (!needle || `${c.customer} ${c.subject} ${c.reference}`.toLowerCase().includes(needle)))
    .sort((a, b) => latestReceivedAt(b).localeCompare(latestReceivedAt(a)));

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link to="/communications" search={{ tab: "replies" }} className="text-[13px] font-medium text-primary hover:underline">← Customer Replies</Link>
        <div className="flex gap-1.5 xl:hidden">
          <Btn className="lg:hidden" onClick={() => setShowLeft((v) => !v)}><PanelLeft className="size-4" /> Inbox</Btn>
          <Btn onClick={() => setShowRight((v) => !v)}><PanelRight className="size-4" /> Account</Btn>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_300px]">
        <aside className={cn("panel h-fit p-3 lg:block", showLeft ? "block" : "hidden")} aria-label="Customer inbox">
          <p className="text-eyebrow mb-2">Customer Inbox</p>
          <SearchInput value={q} onChange={setQ} placeholder="Search conversations" />
          <ul className="mt-2 max-h-[70vh] space-y-1 overflow-y-auto">
            {inbox.length === 0 && <li className="py-6 text-center text-[12px] text-muted-foreground">No conversations found.</li>}
            {inbox.map((c) => {
              const unread = unreadCount(c);
              return (
                <li key={c.id}>
                  <Link to="/communications/replies/$conversationId" params={{ conversationId: c.id }}
                    className={cn("block rounded-md border px-2.5 py-2", c.id === conv.id ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-surface")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-[13px]", unread ? "font-semibold" : "font-medium")}>{c.customer}</span>
                      {unread > 0 && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label={`${unread} unread`} />}
                    </div>
                    <p className="truncate text-[12px] text-foreground">{c.subject}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{previewOf(c)}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-muted-foreground">{elapsed(latestReceivedAt(c), now)}</span>
                      <span className={cn("text-[10.5px] font-medium", c.status === "Awaiting Agent Reply" ? "text-warning-foreground" : "text-muted-foreground")}>{c.status}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </aside>
        <Center key={conv.id} conv={conv} now={now} />
        <Sidebar conv={conv} className={cn("xl:block", showRight ? "block" : "hidden")} />
      </div>
    </div>
  );
}

/* ---------------- Centre: header, trail, composer ---------------- */

function Center({ conv, now }: { conv: Conversation; now: number }) {
  const { ackOf, settingsFor, userName } = useReplyScope();
  const { can } = useRole();
  const view = ackOf(conv, now);
  const [closing, setClosing] = useState(false);
  const trailEnd = useRef<HTMLDivElement>(null);
  const canClose = can("Close Customer Conversations", conv.clientId);
  const colleague = userName === "Ahmed Raza" ? "Omar Farouk" : "Ahmed Raza";

  return (
    <section className="min-w-0 space-y-4">
      <header className="panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-semibold text-foreground">{conv.customer}</h1>
            <p className="text-[12px] text-muted-foreground">{conv.reference} · {clientName(conv.clientId)}</p>
            <p className="mt-1 text-[13px] font-medium text-foreground">{conv.subject}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" className="h-9 rounded-md border border-dashed border-border-strong px-3 text-[12px] font-medium text-muted-foreground hover:text-foreground">Demo scenarios</button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">Simulated events for this prototype</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => customerReply(conv.id, "Hello, I am following up on my earlier message. Could someone please get back to me?")}>New customer reply arrives</DropdownMenuItem>
                <DropdownMenuItem onClick={() => otherAgentReply(conv.id, colleague)}>Another agent replies ({colleague})</DropdownMenuItem>
                <DropdownMenuItem disabled={view.label !== "Pending"} onClick={() => expireAckNow(conv.id, settingsFor(conv.clientId))}>Waiting period ends now</DropdownMenuItem>
                <DropdownMenuItem onClick={() => resetReplies()}>Reset sample conversations</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {conv.status !== "Closed" && canClose && <Btn onClick={() => setClosing(true)}>Close Conversation</Btn>}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusPill tone={convStatusTone(conv.status)} dot>{conv.status}</StatusPill>
          <span className="text-[11px] text-muted-foreground">Acknowledgment:</span>
          <AckPill view={view} />
          {conv.reopenedAt && conv.status !== "Closed" && <StatusPill tone="info">Reopened by customer reply</StatusPill>}
        </div>
        {view.reason && <p className="mt-2 text-[12px] text-muted-foreground">{view.reason}</p>}
        {view.label === "Pending" && <p className={cn("mt-2 text-[12px]", view.urgent ? "font-semibold text-destructive" : "text-muted-foreground")}>The predefined acknowledgment will be sent in {view.minutesLeft} minute{view.minutesLeft === 1 ? "" : "s"} unless an agent replies first.</p>}
        {conv.status === "Closed" && <p className="mt-2 text-[12px] text-muted-foreground">Closed by {conv.closedBy} on {fmtDateTime(conv.closedAt ?? "")}. The full history remains available; a new customer reply reopens it.</p>}
      </header>

      <div className="panel p-4">
        <p className="text-eyebrow mb-3">Conversation trail · shared with all assigned agents and supervisors</p>
        <ol className="space-y-3">
          {conv.messages.map((m) => (
            <li key={m.id} id={m.id} className={cn("rounded-lg border p-3", bubble[m.kind])}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-[12px] font-semibold text-foreground">{senderLabel(m, conv.customer)}</span>
                <span className="text-[11px] text-muted-foreground">{fmtDateTime(m.at)}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">From {m.from} · To {m.to}</p>
              <p className="mt-1 text-[12px] font-medium text-foreground">{m.subject}</p>
              <div className="mt-1.5"><RichText text={m.body} /></div>
              {m.attachments?.length ? <p className="mt-2 flex flex-wrap gap-1.5">{m.attachments.map((a) => <span key={a} className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 text-[11px]"><Paperclip className="size-3" />{a}</span>)}</p> : null}
            </li>
          ))}
        </ol>
        <div ref={trailEnd} />
      </div>

      {isUnmatched(conv) ? (
        <p className="panel p-4 text-[13px] text-muted-foreground">This email is not linked to a customer account yet. Link it from Unmatched Replies before replying.</p>
      ) : conv.status === "Closed" ? (
        <p className="panel p-4 text-[13px] text-muted-foreground">This conversation is closed. It reopens automatically when the customer replies again.</p>
      ) : can("Draft and Send Customer Responses", conv.clientId) ? (
        <Composer conv={conv} onReview={() => trailEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" })} />
      ) : (
        <p className="panel p-4 text-[13px] text-muted-foreground">You can read this conversation, but your role does not allow sending customer responses for this Client.</p>
      )}

      {can("View AI Interaction & Audit Trail", conv.clientId) && <AuditTrail conv={conv} />}

      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Close Conversation</DialogTitle>
            <DialogDescription>Close this conversation? The complete conversation history will remain available.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Btn onClick={() => setClosing(false)}>Cancel</Btn>
            <Btn variant="primary" onClick={() => { closeConversation(conv.id, userName); setClosing(false); }}>Close Conversation</Btn>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Composer({ conv, onReview }: { conv: Conversation; onReview: () => void }) {
  const { userId, userName } = useReplyScope();
  const { can, allClients } = useRole();
  const client = allClients.find((c) => c.id === conv.clientId);
  const account = accounts.find((a) => a.id === conv.accountId);
  const eligible = client ? eligibleSenders(getEmailSetup(client.id, client.config)).map((s) => s.email) : [];
  const original = conv.messages.find((m) => m.kind === "workflow")?.from ?? "";
  const saved = conv.drafts[userId];
  const [from, setFrom] = useState(saved?.from ?? (eligible.includes(original) ? original : eligible[0] ?? ""));
  const [subject, setSubject] = useState(saved?.subject ?? `Re: ${conv.subject}`);
  const [body, setBody] = useState(saved?.body ?? "");
  const [files, setFiles] = useState<string[]>(saved?.attachments ?? []);
  const [aiText, setAiText] = useState<string | undefined>(saved?.aiText);
  const [ai, setAi] = useState<"idle" | "loading" | "error">("idle");
  const [variant, setVariant] = useState(0);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [needsReview, setNeedsReview] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const lastAgent = conv.messages.filter((m) => m.kind === "agent").at(-1);
  const seen = useRef(lastAgent?.id);
  useEffect(() => {
    if (lastAgent?.id === seen.current) return;
    seen.current = lastAgent?.id;
    // A colleague answered while this agent was drafting: keep the draft, require a review.
    if (lastAgent && lastAgent.agent !== userName && body.trim()) setNeedsReview(true);
  }, [lastAgent?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const issues = validateReply({ from, subject, body }, client, eligible, conv.accountId);
  const restriction = issues.filter((i) => i.startsWith("Communication restriction"));
  const blocking = issues.filter((i) => !i.startsWith("Communication restriction"));
  const shown = attempted || body.trim() ? issues : restriction;
  const edited = !!body.trim() && body !== aiText;
  const canAi = can("Generate AI-Assisted Drafts", conv.clientId);

  const generate = () => {
    setConfirmReplace(false); setNotice(null); setAi("loading");
    window.setTimeout(() => {
      if (consumeAiFailure(conv.id)) { setAi("error"); return; }
      const text = suggestReply(conv, account, client, variant);
      setVariant((v) => v + 1);
      setBody(text); setAiText(text); setAi("idle");
      recordAiDraft(conv.id, text, userName);
    }, 900);
  };
  const requestAi = () => (edited ? setConfirmReplace(true) : generate());

  const wrap = (mark: string) => {
    const el = area.current; if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    setBody(mark === "- " ? `${body.slice(0, s)}- ${body.slice(s)}` : `${body.slice(0, s)}${mark}${body.slice(s, e) || "text"}${mark}${body.slice(e)}`);
    el.focus();
  };

  const send = () => {
    setAttempted(true); setNotice(null);
    if (blocking.length || needsReview) return;
    const result = sendReply(conv.id, { from, subject, body, attachments: files, by: userName, userId, aiText });
    if (!result.ok) { setNotice({ tone: "error", text: result.message }); return; }
    setBody(""); setFiles([]); setAiText(undefined); setAttempted(false);
    setNotice({ tone: "ok", text: "Reply sent and added to the shared conversation trail." });
  };
  const discard = () => { discardDraft(conv.id, userId); setBody(""); setFiles([]); setAiText(undefined); setAttempted(false); setNotice(null); setAi("idle"); };

  const input = "h-8 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground outline-none focus:border-primary";
  return (
    <div className="panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-eyebrow">Reply</p>
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 font-medium text-primary">Email</span>
          <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground opacity-70" aria-disabled="true">SMS · Coming Soon</span>
        </div>
      </div>

      {needsReview && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px]">
          <span>This conversation has been updated by another agent. Please review the latest response before sending.</span>
          <Btn onClick={() => { setNeedsReview(false); onReview(); }}>Review Latest Response</Btn>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] font-medium text-muted-foreground">From Email
          <select aria-label="From Email" value={from} onChange={(e) => setFrom(e.target.value)} disabled={!eligible.length} className={cn(input, "mt-1")}>
            {!eligible.length && <option value="">No eligible sender</option>}
            {eligible.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-medium text-muted-foreground">To Email
          <input aria-label="To Email" value={conv.email} readOnly className={cn(input, "mt-1 bg-surface")} />
        </label>
        <label className="text-[11px] font-medium text-muted-foreground sm:col-span-2">Subject
          <input aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={cn(input, "mt-1")} />
        </label>
        <p className="text-[11px] text-muted-foreground sm:col-span-2">The Reply-To address is set automatically from the Client's active reply domain.</p>
      </div>
      {original && eligible.length > 0 && !eligible.includes(original) && (
        <p className="mt-1.5 text-[11px] text-muted-foreground">The original sender {original} is no longer eligible, so an eligible sender for this Client is selected.</p>
      )}

      <div className="mt-3 rounded-md border border-border focus-within:border-primary">
        <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1">
          {([["Bold", Bold, "**"], ["Italic", Italic, "_"], ["Bullet list", List, "- "]] as const).map(([label, Icon, mark]) => (
            <button key={label} type="button" aria-label={label} onClick={() => wrap(mark)} className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><Icon className="size-3.5" /></button>
          ))}
          <button type="button" onClick={() => fileInput.current?.click()} className="ml-1 inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"><Paperclip className="size-3.5" /> Attach</button>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? []).map((f) => f.name)]); e.target.value = ""; }} />
          {canAi && (
            <span className="ml-auto flex gap-1.5">
              <button type="button" onClick={requestAi} disabled={ai === "loading"} className="inline-flex h-7 items-center gap-1 rounded-md border border-ai/30 bg-ai/10 px-2.5 text-[12px] font-semibold text-ai hover:bg-ai/15 disabled:opacity-60">
                <Sparkles className="size-3.5" /> {ai === "loading" ? "Generating…" : "AI Suggest Reply"}
              </button>
              {aiText && <button type="button" onClick={requestAi} disabled={ai === "loading"} className="h-7 rounded-md border border-border px-2.5 text-[12px] font-medium text-foreground hover:bg-surface disabled:opacity-60">Regenerate Draft</button>}
            </span>
          )}
        </div>
        {ai === "loading" ? (
          <div className="space-y-2 p-3" aria-busy="true"><Skeleton /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>
        ) : (
          <textarea ref={area} aria-label="Message" value={body} onChange={(e) => setBody(e.target.value)} rows={9}
            placeholder="Write your reply, or use AI Suggest Reply for a draft to review."
            className="block w-full resize-y bg-transparent p-3 text-[13px] leading-relaxed text-foreground outline-none" />
        )}
      </div>
      {aiText && body && ai === "idle" && <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ai"><Sparkles className="size-3" /> AI-generated draft — Review before sending.{edited && <span className="text-muted-foreground"> Edited by you.</span>}</p>}
      {ai === "error" && <p role="alert" className="mt-1.5 text-[12px] text-destructive">AI assistance is unavailable right now. You can still write your reply manually, or try AI Suggest Reply again.</p>}
      {files.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5">{files.map((f) => (
          <span key={f} className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-0.5 text-[11px]"><Paperclip className="size-3" />{f}
            <button type="button" aria-label={`Remove ${f}`} onClick={() => setFiles(files.filter((x) => x !== f))}><X className="size-3" /></button></span>
        ))}</p>
      )}
      {shown.length > 0 && <ul className="mt-2 space-y-1">{shown.map((i) => <li key={i} role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-2.5 py-1.5 text-[12px] text-destructive">{i}</li>)}</ul>}
      {notice && <p role="status" className={cn("mt-2 rounded-md border px-2.5 py-1.5 text-[12px]", notice.tone === "ok" ? "border-success/20 bg-success/10 text-success" : "border-destructive/20 bg-destructive/10 text-destructive")}>{notice.text}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => { saveDraft(conv.id, userId, { from, subject, body, attachments: files, ...(aiText ? { aiText } : {}) }); setNotice({ tone: "ok", text: "Draft saved. Only you can see it until it is sent." }); }} disabled={!body.trim()}>Save Draft</Btn>
          <Btn variant="ghost" onClick={discard} disabled={!body.trim() && !saved}>Discard Draft</Btn>
          <Btn onClick={() => setPreview(true)} disabled={!body.trim()}>Preview</Btn>
        </div>
        <Btn variant="primary" onClick={send} disabled={ai === "loading" || needsReview}>Send Reply</Btn>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Replies are sent only when you choose Send Reply. AI never sends a customer response.</p>

      <Dialog open={confirmReplace} onOpenChange={setConfirmReplace}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader><DialogTitle>Replace your draft?</DialogTitle><DialogDescription>You have edited this draft. Generating a new AI draft will replace what you have written.</DialogDescription></DialogHeader>
          <div className="flex justify-end gap-2"><Btn onClick={() => setConfirmReplace(false)}>Keep my draft</Btn><Btn variant="primary" onClick={generate}>Replace with AI draft</Btn></div>
        </DialogContent>
      </Dialog>
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader><DialogTitle>Preview reply</DialogTitle><DialogDescription>From {from || "—"} · To {conv.email}</DialogDescription></DialogHeader>
          <div className="rounded-lg border border-border bg-card p-4"><p className="mb-2 text-[13px] font-semibold">{subject}</p><RichText text={body} />
            {files.length > 0 && <p className="mt-3 text-[11px] text-muted-foreground">Attachments: {files.join(", ")}</p>}</div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- Right: account, intent, workflow ---------------- */

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-3 py-1.5 text-[12px]"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-right font-medium break-words text-foreground">{children}</dd></div>
);

function Sidebar({ conv, className }: { conv: Conversation; className?: string }) {
  const { can, allClients } = useRole();
  const { userName, holds } = useReplyScope();
  const [editing, setEditing] = useState(false);
  const account = accounts.find((a) => a.id === conv.accountId);
  const client = allClients.find((c) => c.id === conv.clientId);
  return (
    <aside className={cn("space-y-3", className)} aria-label="Customer account and workflow">
      <div className="rounded-lg border border-border bg-card p-3.5">
        <p className="text-eyebrow mb-1.5">Customer Account</p>
        {account ? <>
          <dl className="divide-y divide-border/60">
            <Line label="Customer">{account.customer}</Line>
            <Line label="Account Reference">{account.reference}</Line>
            <Line label="Client">{clientName(account.clientId)}</Line>
            <Line label="Sub-Client / Portfolio">{subClientNameFor(account.clientId, account.reference)}</Line>
            <Line label="Outstanding Balance">{formatCurrency(account.outstanding)}</Line>
            <Line label="Delinquency Stage">{delinquencyStage(account)}</Line>
            <Line label="Workflow Status">{holds[account.id] ? "On Hold" : "Active"}</Line>
          </dl>
          <p className="mt-2 mb-1 text-[11px] font-medium text-muted-foreground">Payment options</p>
          <div className="flex flex-wrap gap-1.5">
            {enabledPaymentOptions(client).map((o) => <StatusPill key={o.label} tone={o.enabled ? "success" : "neutral"}>{o.label} · {o.enabled ? "Enabled" : "Unavailable"}</StatusPill>)}
          </div>
          <div className="mt-3 flex flex-col gap-1.5 text-[12.5px] font-semibold">
            {account.outstanding > 0
              ? <Link to="/pay/$token" params={{ token: paymentTokenForAccount(account) }} target="_blank" className="text-primary hover:underline">Open Payment Portal Link ↗</Link>
              : <span className="font-normal text-muted-foreground">No payment portal link — nothing is outstanding.</span>}
            <Link to="/accounts/$accountId" params={{ accountId: account.id }} className="text-primary hover:underline">View Case Details →</Link>
          </div>
        </> : <p className="text-[12px] text-muted-foreground">Not linked to a customer account yet.</p>}
      </div>

      <div className="rounded-lg border border-border bg-card p-3.5">
        <p className="text-eyebrow mb-1.5">Customer Intent</p>
        {editing ? (
          <select aria-label="Customer intent" autoFocus value={conv.intent} onBlur={() => setEditing(false)}
            onChange={(e) => { setIntent(conv.id, e.target.value as Intent, userName); setEditing(false); }}
            className="h-8 w-full rounded-md border border-border bg-card px-2 text-[13px] outline-none focus:border-primary">
            {intents.map((i) => <option key={i}>{i}</option>)}
          </select>
        ) : <p className="text-[13px] font-semibold text-foreground">{conv.intent}</p>}
        <p className="mt-1 text-[11px] text-muted-foreground">
          {conv.intent === conv.aiIntent ? "AI Suggested" : `Corrected by ${conv.intentBy ?? "agent"} · AI suggested ${conv.aiIntent}`}
          {can("Correct Customer Intent", conv.clientId) && !editing && <> · <button type="button" onClick={() => setEditing(true)} className="font-semibold text-primary hover:underline">Edit</button></>}
        </p>
        <p className="mt-1.5 text-[11px] text-muted-foreground">Used to draft replies only. It never holds, resumes or changes a workflow.</p>
      </div>

      {account && <WorkflowHoldCard account={account} />}
    </aside>
  );
}

/* ---------------- AI interaction & audit (supervisory, read-only) ---------------- */

function Diff({ a, b, side }: { a: string; b: string; side: "ai" | "final" }) {
  const hide = side === "ai" ? "added" : "removed";
  return (
    <p className="text-[12px] leading-relaxed whitespace-pre-wrap">
      {wordDiff(a, b).filter((p) => p.type !== hide).map((p, i) => (
        <span key={i} className={p.type === "removed" ? "rounded bg-destructive/15 text-destructive line-through" : p.type === "added" ? "rounded bg-success/15 text-success" : ""}>{p.text} </span>
      ))}
    </p>
  );
}

function AuditTrail({ conv }: { conv: Conversation }) {
  const history = [...conv.audit].sort((a, b) => a.at.localeCompare(b.at));
  const h = "mt-4 mb-1.5 text-[12px] font-semibold text-foreground";
  return (
    <details className="panel group p-4">
      <summary className="cursor-pointer text-[13px] font-semibold text-foreground select-none">
        AI Interaction &amp; Audit Trail <span className="ml-1 text-[11px] font-normal text-muted-foreground">Read-only · supervisory</span>
      </summary>
      <h3 className={h}>Customer Intent</h3>
      <dl><Line label="Original AI-Suggested Intent">{conv.aiIntent}</Line><Line label="Agent-Corrected Intent">{conv.intent === conv.aiIntent ? "Not corrected" : `${conv.intent} (${conv.intentBy ?? "agent"})`}</Line></dl>

      <h3 className={h}>AI Draft History</h3>
      {conv.aiDrafts.length === 0 ? <p className="text-[12px] text-muted-foreground">No AI drafts were requested.</p> : (
        <ul className="space-y-2">{conv.aiDrafts.map((d) => (
          <li key={d.id} className="rounded-md border border-border p-2.5">
            <p className="text-[11px] text-muted-foreground">{d.kind === "Initial" ? "Initial AI-generated draft" : "Regenerated draft"} · requested by {d.by} · {fmtDateTime(d.at)}</p>
            <p className="mt-1 line-clamp-3 text-[12px] whitespace-pre-wrap">{d.text}</p>
          </li>
        ))}</ul>
      )}

      <h3 className={h}>Final Agent Responses</h3>
      {conv.responses.length === 0 ? <p className="text-[12px] text-muted-foreground">No agent response has been sent.</p> : (
        <ul className="space-y-3">{conv.responses.map((r) => (
          <li key={r.messageId} className="rounded-md border border-border p-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <StatusPill tone={r.aiText ? "ai" : "neutral"}>{r.classification}</StatusPill>
              <span>{r.by} · {fmtDateTime(r.at)} · response latency {r.latencyMinutes < 60 ? `${r.latencyMinutes}m` : `${Math.floor(r.latencyMinutes / 60)}h ${r.latencyMinutes % 60}m`}</span>
            </div>
            {r.aiText ? (
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                <div className="rounded border border-border bg-surface p-2"><p className="text-eyebrow mb-1">AI-generated draft</p><Diff a={r.aiText} b={r.finalText} side="ai" /></div>
                <div className="rounded border border-border bg-surface p-2"><p className="text-eyebrow mb-1">Final agent response</p><Diff a={r.aiText} b={r.finalText} side="final" /></div>
              </div>
            ) : <p className="mt-2 text-[12px] whitespace-pre-wrap">{r.finalText}</p>}
          </li>
        ))}</ul>
      )}

      <h3 className={h}>Operational Audit History</h3>
      {history.length === 0 ? <p className="text-[12px] text-muted-foreground">No operational events recorded.</p> : (
        <ol className="space-y-1.5">{history.map((e, i) => (
          <li key={i} className="text-[12px]"><span className="font-medium">{e.action}</span> <span className="text-muted-foreground">· {e.source} · {fmtDateTime(e.at)}</span>{e.reason && <span className="block text-[11px] text-muted-foreground">{e.reason}</span>}</li>
        ))}</ol>
      )}
    </details>
  );
}
