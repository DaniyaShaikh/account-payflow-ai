import { useState } from "react";
import { Btn, Field, SelectInput, StatusPill, TextArea } from "./payflow-ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { useRole } from "@/lib/role-context";
import type { CustomerAccount } from "@/lib/payflow-data";
import {
  ackView, holdReasons, holdWorkflow, inboundSettings, nextScheduled, resumeWorkflow, useReplies,
  type AckView, type Conversation,
} from "@/lib/reply-data";

export const fmtDateTime = (iso: string) =>
  iso ? new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }) : "—";

export function elapsed(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Conversations the current user may see, with each Client's live inbound reply settings. */
export function useReplyScope() {
  const { convs, holds } = useReplies();
  const { can, allClients, currentUser, userName } = useRole();
  const visible = convs.filter((c) => can("View Customer Replies", c.clientId));
  const settingsFor = (clientId: string) => inboundSettings(allClients.find((c) => c.id === clientId)?.config);
  const ackOf = (c: Conversation, now: number): AckView => ackView(c, settingsFor(c.clientId), now);
  return { convs: visible, holds, settingsFor, ackOf, userId: currentUser?.id ?? "user", userName };
}

export function AckPill({ view }: { view: AckView }) {
  return (
    <span title={view.reason}>
      <StatusPill tone={view.tone}>{view.text}</StatusPill>
    </span>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-3 py-1.5 text-[12px]">
    <dt className="shrink-0 text-muted-foreground">{label}</dt>
    <dd className="min-w-0 text-right font-medium break-words text-foreground">{children}</dd>
  </div>
);

/**
 * Manual workflow hold and resume, shared by the conversation workspace and Case Details so
 * both stay in sync. Nothing here is triggered by AI, intent or closing a conversation.
 */
export function WorkflowHoldCard({ account, bare = false }: { account: CustomerAccount; bare?: boolean }) {
  const { holds } = useReplies();
  const { can, userName } = useRole();
  const hold = holds[account.id];
  const canHold = can("Flag and Hold Workflows", account.clientId);
  const canResume = can("Resume Workflows", account.clientId);
  const [dialog, setDialog] = useState<"hold" | "resume" | null>(null);
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const confirmHold = () => {
    setTouched(true);
    if (!reason) return;
    holdWorkflow(account.id, reason, remarks.trim(), userName);
    setDialog(null); setReason(""); setRemarks(""); setTouched(false);
    setNotice({ ok: true, text: "Workflow placed on hold. Scheduled communications are suspended." });
  };
  const confirmResume = () => {
    const result = resumeWorkflow(account.id, userName);
    setDialog(null);
    setNotice(result.ok ? { ok: true, text: "Workflow resumed. Scheduled communications will continue." } : { ok: false, text: result.message });
  };

  return (
    <div className={bare ? "" : "rounded-lg border border-border bg-card p-3.5"}>
      {!bare && <p className="text-eyebrow mb-1.5">Active Workflow</p>}
      {hold && (
        <p className="mb-2 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-[12px] font-semibold text-foreground">
          Workflow On Hold — {hold.reason}
        </p>
      )}
      <dl className="divide-y divide-border/60">
        <Row label="Workflow">{account.journey}</Row>
        <Row label="Status"><StatusPill tone={hold ? "warning" : "success"} dot>{hold ? "Workflow On Hold" : "Active"}</StatusPill></Row>
        {hold && <>
          <Row label="Hold Reason">{hold.reason}{hold.remarks && <span className="block font-normal text-muted-foreground">{hold.remarks}</span>}</Row>
          <Row label="Held By">{hold.by}</Row>
          <Row label="Held Since">{fmtDateTime(hold.at)}</Row>
        </>}
        <Row label="Next Scheduled Communication">{hold ? "Suspended" : account.nextAction.split(" — ")[0]}</Row>
        {!hold && <Row label="Scheduled">{fmtDateTime(nextScheduled(account))}</Row>}
      </dl>
      {notice && (
        <p role="status" className={`mt-2 rounded-md border px-2.5 py-1.5 text-[12px] ${notice.ok ? "border-success/20 bg-success/10 text-success" : "border-destructive/20 bg-destructive/10 text-destructive"}`}>
          {notice.text}
        </p>
      )}
      <div className="mt-3">
        {hold ? (
          canResume
            ? <Btn onClick={() => { setNotice(null); setDialog("resume"); }}>Resume Workflow</Btn>
            : <p className="text-[11px] text-muted-foreground">You do not have permission to resume workflows for this Client.</p>
        ) : canHold
          ? <Btn onClick={() => { setNotice(null); setDialog("hold"); }}>Flag &amp; Hold Workflow</Btn>
          : <p className="text-[11px] text-muted-foreground">You do not have permission to hold workflows for this Client.</p>}
      </div>

      <Dialog open={dialog === "hold"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Flag &amp; Hold Workflow</DialogTitle>
            <DialogDescription>
              Scheduled collection communications for this workflow enrollment will be temporarily suspended. Permitted manual customer responses will remain available.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Reason for Hold">
              <SelectInput value={reason || "Select a reason"} options={["Select a reason", ...holdReasons]} onChange={(v) => setReason(v === "Select a reason" ? "" : v)} />
              {touched && !reason && <p className="mt-1 text-[11px] text-destructive">Select a reason to place the workflow on hold.</p>}
            </Field>
            <Field label="Additional Remarks (optional)">
              <TextArea value={remarks} onChange={setRemarks} rows={3} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Btn onClick={() => setDialog(null)}>Cancel</Btn>
            <Btn variant="primary" onClick={confirmHold}>Confirm Hold</Btn>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "resume"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Resume Workflow</DialogTitle>
            <DialogDescription>
              Confirm that the customer inquiry has been resolved. The workflow will resume only if current payment, compliance and communication eligibility checks permit it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Btn onClick={() => setDialog(null)}>Cancel</Btn>
            <Btn variant="primary" onClick={confirmResume}>Confirm Resume</Btn>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
