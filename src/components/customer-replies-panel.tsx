import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Btn, DataTable, EmptyState, FilterSelect, KpiCard, Panel, PrimaryCell, SearchInput, Skeleton, StatusPill, Td, Tr } from "./payflow-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { useRole, useVisibleAccounts } from "@/lib/role-context";
import { clientName, type CustomerAccount } from "@/lib/payflow-data";
import { isSingleClientSelected, subClientNameFor, subClientNamesForClient } from "@/lib/portfolio-data";
import {
  ackLabels, associateUnmatched, convStatusTone, convStatuses, isUnmatched, latestCustomer, latestReceivedAt,
  previewOf, unreadCount, useNow, type Conversation,
} from "@/lib/reply-data";
import { AckPill, WorkflowHoldCard, fmtDateTime, useReplyScope } from "./reply-shared";

const byLatest = (a: Conversation, b: Conversation) => latestReceivedAt(b).localeCompare(latestReceivedAt(a));

export function CustomerRepliesPanel() {
  const { convs, ackOf, userName } = useReplyScope();
  const { visibleClients, can } = useRole();
  const now = useNow();
  const [q, setQ] = useState("");
  const [client, setClient] = useState("All Clients");
  const [portfolio, setPortfolio] = useState("All Sub-Clients");
  const [status, setStatus] = useState("All Statuses");
  const [ack, setAck] = useState("All Acknowledgments");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [view, setView] = useState<"matched" | "unmatched">("matched");
  const [linking, setLinking] = useState<Conversation | null>(null);

  const matched = convs.filter((c) => !isUnmatched(c));
  const unmatched = convs.filter(isUnmatched).sort(byLatest);
  const single = isSingleClientSelected(client);
  const count = (s: string) => matched.filter((c) => c.status === s).length;

  const rows = useMemo(() => {
    if (now === null) return [];
    const needle = q.trim().toLowerCase();
    return matched.filter((c) => {
      if (needle && !`${c.customer} ${c.reference} ${c.email} ${c.subject}`.toLowerCase().includes(needle)) return false;
      if (client !== "All Clients" && clientName(c.clientId) !== client) return false;
      if (single && portfolio !== "All Sub-Clients" && subClientNameFor(c.clientId, c.reference) !== portfolio) return false;
      if (status !== "All Statuses" && c.status !== status) return false;
      if (ack !== "All Acknowledgments" && ackOf(c, now).label !== ack) return false;
      const day = latestReceivedAt(c).slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    }).sort(byLatest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convs, q, client, portfolio, status, ack, from, to, now, single]);

  const filtered = q || client !== "All Clients" || status !== "All Statuses" || ack !== "All Acknowledgments" || from || to;
  const reset = () => { setQ(""); setClient("All Clients"); setPortfolio("All Sub-Clients"); setStatus("All Statuses"); setAck("All Acknowledgments"); setFrom(""); setTo(""); };

  return <>
    <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Total Conversations" value={String(matched.length)} />
      <KpiCard label="Awaiting Agent Reply" value={String(count("Awaiting Agent Reply"))} tone="primary" />
      <KpiCard label="Agent Replied" value={String(count("Agent Replied"))} />
      <KpiCard label="Closed" value={String(count("Closed"))} />
    </div>

    <Panel
      title={view === "matched" ? "Customer Replies" : "Unmatched Replies"}
      description={view === "matched"
        ? "A shared inbox: everyone assigned to the Client or Portfolio sees the same conversations and full history."
        : "Incoming emails that could not be reliably linked to a customer account. Link each one to the correct account."}
      action={
        <div className="flex items-center gap-2">
          <StatusPill tone="info">Email</StatusPill>
          <StatusPill>SMS · Coming Soon</StatusPill>
          <Btn onClick={() => setView(view === "matched" ? "unmatched" : "matched")}>
            {view === "matched" ? `Unmatched Replies (${unmatched.length})` : "← All Customer Replies"}
          </Btn>
        </div>
      }
    >
      {view === "matched" ? <>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder="Customer, account, email or subject" className="w-72" />
          <FilterSelect label="Client" value={client} onChange={(v) => { setClient(v); setPortfolio("All Sub-Clients"); }} options={["All Clients", ...visibleClients.map((c) => c.name)]} />
          {single && <FilterSelect label="Sub-Client" value={portfolio} onChange={setPortfolio} options={["All Sub-Clients", ...subClientNamesForClient(visibleClients, client)]} />}
          <FilterSelect label="Status" value={status} onChange={setStatus} options={["All Statuses", ...convStatuses]} />
          <FilterSelect label="Acknowledgment" value={ack} onChange={setAck} options={["All Acknowledgments", ...ackLabels]} />
          <div className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5">
            <span className="text-[11px] font-medium text-muted-foreground">Received</span>
            <input type="date" aria-label="Received from" value={from} onChange={(e) => setFrom(e.target.value)} className="bg-transparent text-[13px] text-foreground outline-none" />
            <span className="text-[11px] font-medium text-muted-foreground">to</span>
            <input type="date" aria-label="Received to" value={to} onChange={(e) => setTo(e.target.value)} className="bg-transparent text-[13px] text-foreground outline-none" />
          </div>
          {filtered && <Btn variant="ghost" onClick={reset}>Reset</Btn>}
        </div>
        {now === null ? (
          <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : !rows.length ? (
          <EmptyState title={matched.length ? "No conversations match these filters" : "No customer replies yet"} description={matched.length ? "Change or reset the filters to see more conversations." : "Replies to collection emails for your assigned Clients will appear here."} />
        ) : (
          <DataTable minWidth={1080} head={["Customer", "Client / Portfolio", "Subject & Preview", "Latest Received", "Unread", "Conversation Status", "Acknowledgment", "Channel", ""]}>
            {rows.map((c) => {
              const unread = unreadCount(c);
              return (
                <Tr key={c.id}>
                  <Td><PrimaryCell title={<span className={unread ? "font-semibold" : ""}>{c.customer}</span>} subtitle={c.reference} /></Td>
                  <Td><PrimaryCell title={clientName(c.clientId)} subtitle={subClientNameFor(c.clientId, c.reference)} /></Td>
                  <Td className="max-w-[260px] min-w-[200px] whitespace-normal">
                    <p className={unread ? "font-semibold text-foreground" : "text-foreground"}>{c.subject}</p>
                    <p className="line-clamp-1 text-[12px] text-muted-foreground">{previewOf(c)}</p>
                  </Td>
                  <Td>{fmtDateTime(latestReceivedAt(c))}</Td>
                  <Td>{unread ? <span className="inline-flex min-w-5 justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{unread}</span> : <span className="text-muted-foreground">—</span>}</Td>
                  <Td><StatusPill tone={convStatusTone(c.status)} dot>{c.status}</StatusPill></Td>
                  <Td><AckPill view={ackOf(c, now)} /></Td>
                  <Td>Email</Td>
                  <Td>
                    <Link to="/communications/replies/$conversationId" params={{ conversationId: c.id }} className="text-[13px] font-semibold text-primary hover:underline">
                      View Conversation
                    </Link>
                  </Td>
                </Tr>
              );
            })}
          </DataTable>
        )}
      </> : !unmatched.length ? (
        <EmptyState title="No unmatched replies" description="Every incoming email is linked to a customer account." />
      ) : (
        <DataTable minWidth={900} head={["From", "Received At", "Subject & Preview", "Received", ""]}>
          {unmatched.map((c) => (
            <Tr key={c.id}>
              <Td><PrimaryCell title={c.customer} subtitle={c.email} /></Td>
              <Td>{clientName(c.clientId)}<div className="text-[11px] text-muted-foreground">{latestCustomer(c)?.to}</div></Td>
              <Td className="max-w-[340px] whitespace-normal"><p className="font-medium">{c.subject}</p><p className="line-clamp-1 text-[12px] text-muted-foreground">{previewOf(c)}</p></Td>
              <Td>{fmtDateTime(latestReceivedAt(c))}</Td>
              <Td>{can("Draft and Send Customer Responses", c.clientId) ? <Btn onClick={() => setLinking(c)}>Review &amp; Link</Btn> : <span className="text-[12px] text-muted-foreground">View only</span>}</Td>
            </Tr>
          ))}
        </DataTable>
      )}
    </Panel>
    {linking && <LinkDialog conv={linking} user={userName} onClose={() => setLinking(null)} />}
  </>;
}

function LinkDialog({ conv, user, onClose }: { conv: Conversation; user: string; onClose: () => void }) {
  const navigate = useNavigate();
  const accounts = useVisibleAccounts().filter((a) => a.clientId === conv.clientId);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<CustomerAccount | null>(null);
  const needle = q.trim().toLowerCase();
  const results = accounts.filter((a) => !needle || `${a.customer} ${a.reference} ${a.caseReference}`.toLowerCase().includes(needle));
  const confirm = () => {
    if (!picked) return;
    const id = associateUnmatched(conv.id, picked, user);
    onClose();
    void navigate({ to: "/communications/replies/$conversationId", params: { conversationId: id } });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Link unmatched reply</DialogTitle>
          <DialogDescription>Review the email, then choose the customer account it belongs to. It will join that customer's conversation.</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border bg-surface p-3 text-[13px]">
          <p className="font-semibold">{conv.subject}</p>
          <p className="text-[11px] text-muted-foreground">From {conv.email} · To {latestCustomer(conv)?.to} · {fmtDateTime(latestReceivedAt(conv))}</p>
          <p className="mt-2 leading-relaxed whitespace-pre-wrap">{latestCustomer(conv)?.body}</p>
        </div>
        <SearchInput value={q} onChange={setQ} placeholder={`Search ${clientName(conv.clientId)} accounts by name or reference`} />
        <ul className="max-h-52 space-y-1 overflow-y-auto">
          {results.length === 0 && <li className="py-4 text-center text-[12px] text-muted-foreground">No accounts in your scope match this search.</li>}
          {results.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setPicked(a)} aria-pressed={picked?.id === a.id}
                className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-[13px] ${picked?.id === a.id ? "border-primary bg-primary/5" : "border-border hover:bg-surface"}`}>
                <span><span className="font-medium">{a.customer}</span><span className="ml-2 text-muted-foreground">{a.reference}</span></span>
                <span className="text-[11px] text-muted-foreground">{subClientNameFor(a.clientId, a.reference)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" disabled={!picked} onClick={confirm}>Confirm Association</Btn>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Compact Customer Replies summary for Case Details, sharing hold state with the inbox. */
export function CaseRepliesPanel({ account }: { account: CustomerAccount }) {
  const { convs, holds } = useReplyScope();
  const { can } = useRole();
  const list = convs.filter((c) => c.accountId === account.id).sort(byLatest);
  const latest = list[0];
  // Keep the workflow card after a resume so its confirmation stays visible.
  const showWorkflow = useRef(false);
  if (holds[account.id]) showWorkflow.current = true;
  if (!can("View Customer Replies", account.clientId) || (!latest && !showWorkflow.current)) return null;
  return (
    <Panel title="Customer Replies" description="Shared conversations with this customer.">
      {latest ? (
        <dl className="divide-y divide-border/60 text-[13px]">
          {([
            ["Total Conversations", String(list.length)],
            ["Latest Customer Reply", <span key="p" className="line-clamp-2">{previewOf(latest) || "—"}</span>],
            ["Latest Received", fmtDateTime(latestReceivedAt(latest))],
            ["Conversation Status", <StatusPill key="s" tone={convStatusTone(latest.status)} dot>{latest.status}</StatusPill>],
            ["Customer Intent", latest.intent],
          ] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 text-right font-medium">{v}</dd></div>
          ))}
        </dl>
      ) : <p className="text-[13px] text-muted-foreground">No customer replies for this case.</p>}
      {latest && (
        <Link to="/communications/replies/$conversationId" params={{ conversationId: latest.id }} className="mt-2 inline-block text-[13px] font-semibold text-primary hover:underline">
          View Conversation →
        </Link>
      )}
      {showWorkflow.current && <div className="mt-3 border-t border-border pt-3"><WorkflowHoldCard account={account} bare /></div>}
    </Panel>
  );
}
