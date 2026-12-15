import { useState } from "react";
import {
  Field,
  TextInput,
  TextArea,
  SelectInput,
  ChoiceCard,
  ToggleRow,
  Btn,
  StatusPill,
  DataTable,
  Td,
  type Tone,
} from "@/components/payflow-ui";
import {
  payflowFields,
  defaultPaymentOptions,
  defaultPlanLimits,
  formatCurrency,
  type AiMode,
  type ClientConfig,
  type ClientType,
  type ConnectionState,
  type DataSource,
  type MappingStatus,
  type PlanLimitRule,
} from "@/lib/payflow-data";
import { useUsers } from "@/lib/users-context";
import { permissionGroups } from "@/lib/users-data";
import { cn } from "@/lib/utils";
import { ClientCompliance } from "./client-compliance";
import { ClientOperationalRules } from "./client-operational-rules";
import { EmailSenderConfig } from "./sender-management";
import { inboundSettings } from "@/lib/reply-data";
import { getEmailSetup, primarySender } from "@/lib/sender-data";

export interface ClientDraft {
  clientId?: string;
  name: string;
  industry: string;
  aiMode: AiMode;
  supervisors: string[];
  config: ClientConfig;
}

export interface SectionProps {
  draft: ClientDraft;
  patch: (p: Partial<ClientDraft>) => void;
  patchConfig: (p: Partial<ClientConfig>) => void;
}

export function connectionTone(state: ConnectionState): Tone {
  switch (state) {
    case "Connected":
      return "success";
    case "Connecting":
      return "info";
    case "Connection Failed":
      return "danger";
    default:
      return "neutral";
  }
}

export function mappingTone(status: MappingStatus): Tone {
  switch (status) {
    case "Mapped":
      return "info";
    case "Validated":
      return "success";
    case "Needs Attention":
      return "warning";
    default:
      return "danger";
  }
}

export function mappingSummary(config: ClientConfig) {
  return {
    mapped: config.mappings.filter((m) => m.status === "Mapped" || m.status === "Validated").length,
    attention: config.mappings.filter((m) => m.status === "Needs Attention").length,
    unmapped: config.mappings.filter((m) => m.status === "Unmapped").length,
  };
}

/* ---------------- Profile ---------------- */

export function ProfileSection({ draft, patch, patchConfig }: SectionProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Client Name">
        <TextInput value={draft.name} onChange={(v) => patch({ name: v })} placeholder="PayPal" />
      </Field>
      <Field label="Client Code / Reference">
        <TextInput
          value={draft.config.code}
          onChange={(v) => patchConfig({ code: v })}
          placeholder="PP-CLT-004"
        />
      </Field>
      <Field label="Client Type">
        <SelectInput
          value={draft.config.clientType}
          options={["First Party", "Third Party"]}
          onChange={(v) => patchConfig({ clientType: v as ClientType })}
        />
      </Field>
      <Field label="Industry">
        <TextInput
          value={draft.industry}
          onChange={(v) => patch({ industry: v })}
          placeholder="Payments"
        />
      </Field>
      <Field label="Business Use Case" hint="Additional use cases arrive in a later phase.">
        <SelectInput value="Collections" options={["Collections"]} onChange={() => {}} />
      </Field>
    </div>
  );
}

/* ---------------- Data source ---------------- */

export function DataSourceSection({
  draft,
  patchConfig,
}: SectionProps & { onTest?: () => void }) {
  const { dataSource, connection } = draft.config;

  const select = (source: DataSource) =>
    patchConfig({
      dataSource: source,
      connection: source === dataSource ? connection : "Not Connected",
    });

  const test = () => {
    patchConfig({ connection: "Connecting" });
    window.setTimeout(() => patchConfig({ connection: "Connected" }), 900);
  };

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">
        Where will PayFlow receive customer and account data for this client? One primary
        operational source only.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceCard
          title="CRM"
          description="PayFlow receives customer and account records from the client's CRM system."
          selected={dataSource === "CRM"}
          onSelect={() => select("CRM")}
        />
        <ChoiceCard
          title="ACE"
          description="PayFlow receives customer and account records from the ACE collection platform."
          selected={dataSource === "ACE"}
          onSelect={() => select("ACE")}
        />
      </div>

      {dataSource && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-foreground">
                {dataSource} connection
              </p>
              <p className="text-[11px] text-muted-foreground">
                Connection details are confirmed with the client during technical setup.
              </p>
            </div>
            <StatusPill tone={connectionTone(connection)}>{connection}</StatusPill>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Environment">
              <SelectInput value="Sandbox" options={["Sandbox", "Production"]} onChange={() => {}} />
            </Field>
            <Field label="Sync Frequency">
              <SelectInput
                value="Every 15 minutes"
                options={["Every 15 minutes", "Hourly", "Daily"]}
                onChange={() => {}}
              />
            </Field>
          </div>
          <div className="mt-3 flex gap-2">
            <Btn onClick={test} disabled={connection === "Connecting"}>
              Test Connection
            </Btn>
            <Btn variant="ghost" onClick={() => patchConfig({ connection: "Connection Failed" })}>
              Simulate failure
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Mapping ---------------- */

const mappingStatuses: MappingStatus[] = ["Mapped", "Validated", "Needs Attention", "Unmapped"];

export function MappingSection({ draft, patchConfig }: SectionProps) {
  const summary = mappingSummary(draft.config);

  const setField = (index: number, payflowField: string) => {
    const mappings = draft.config.mappings.map((m, i) =>
      i === index
        ? {
            ...m,
            payflowField,
            status: (payflowField === "— Not mapped —"
              ? "Unmapped"
              : "Mapped") as MappingStatus,
          }
        : m,
    );
    patchConfig({ mappings });
  };

  const setStatus = (index: number, status: MappingStatus) => {
    patchConfig({
      mappings: draft.config.mappings.map((m, i) => (i === index ? { ...m, status } : m)),
    });
  };

  if (!draft.config.dataSource) {
    return (
      <p className="text-[13px] text-muted-foreground">
        Select a data source first to map incoming fields.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <StatusPill tone="info">{summary.mapped} Mapped</StatusPill>
        <StatusPill tone="warning">{summary.attention} Need Attention</StatusPill>
        <StatusPill tone={summary.unmapped ? "danger" : "neutral"}>
          {summary.unmapped} Unmapped
        </StatusPill>
      </div>
      <DataTable head={["Source Field", "PayFlow Field", "Sample Value", "Status"]}>
        {draft.config.mappings.map((m, i) => (
          <tr key={m.sourceField} className="border-b border-border last:border-0">
            <Td className="tabular text-muted-foreground">{m.sourceField}</Td>
            <Td>
              <SelectInput
                value={m.payflowField}
                options={payflowFields}
                onChange={(v) => setField(i, v)}
              />
            </Td>
            <Td className="tabular text-muted-foreground">{m.sampleValue}</Td>
            <Td>
              <select
                value={m.status}
                onChange={(e) => setStatus(i, e.target.value as MappingStatus)}
                className="rounded-md border border-border bg-card px-2 py-1 text-[12px] outline-none"
              >
                {mappingStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Td>
          </tr>
        ))}
      </DataTable>
      <p className="text-[11px] text-muted-foreground">
        These illustrative mappings define how operational data is interpreted, not a finalized
        mandatory schema. Default mappings are prefilled where the source field name matches a
        PayFlow field.
      </p>
    </div>
  );
}

/* ---------------- Branding & channels ---------------- */

export function BrandingSection({ draft, patchConfig }: SectionProps) {
  const c = draft.config;
  const thirdParty = c.clientType === "Third Party";
  // Central branding rule: First Party uses client branding, Third Party uses the
  // collection operator (PayFlow) branding on behalf of the client.
  const clientBrand = c.brandName || draft.name || "Client";
  const brand = thirdParty ? "PayFlow Collections" : clientBrand;
  const initials = brand.slice(0, 2).toUpperCase();

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-4">
        <p className="rounded-lg border border-border bg-surface px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          {thirdParty
            ? `This is a Third Party client, so customer-facing communications and the payment page use PayFlow collection-operator branding on behalf of ${clientBrand}.`
            : `This is a First Party client, so customer-facing communications and the payment page use ${clientBrand} branding.`}
        </p>
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-md border border-border bg-surface text-[13px] font-semibold text-foreground">
            {initials}
          </div>
          <div>
            <p className="text-[13px] font-medium text-foreground">Client Logo</p>
            <p className="text-[11px] text-muted-foreground">
              Logo upload is handled during technical setup; initials are used meanwhile.
            </p>
          </div>
        </div>
        <Field label="Display / Brand Name">
          <TextInput value={c.brandName} onChange={(v) => patchConfig({ brandName: v })} />
        </Field>
        <Field label="Sender Name">
          <TextInput value={c.senderName} onChange={(v) => patchConfig({ senderName: v })} />
        </Field>

        <div className="rounded-lg border border-border bg-card px-3 divide-y divide-border">
          <ToggleRow
            label="Email"
            description="Reminders, statements and payment links"
            checked={c.channels.email}
            onChange={(v) => patchConfig({ channels: { ...c.channels, email: v } })}
          />
          <ToggleRow
            label="SMS"
            description="Short reminders and payment links"
            checked={c.channels.sms}
            onChange={(v) => patchConfig({ channels: { ...c.channels, sms: v } })}
          />
          <ToggleRow label="WhatsApp" badge="Coming Later" checked={false} disabled />
        </div>

        {c.channels.sms && (
          <Field label="SMS Sender ID">
            <TextInput value={c.smsSenderId} onChange={(v) => patchConfig({ smsSenderId: v })} />
          </Field>
        )}
      </div>

      <div className="space-y-3">
        <p className="text-eyebrow">Customer-facing preview</p>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex items-center gap-2 border-b border-border pb-2.5">
            <div className="grid size-7 place-items-center rounded bg-surface text-[11px] font-semibold">
              {initials}
            </div>
            <div className="text-[12px]">
              <p className="font-medium text-foreground">{c.senderName || brand}</p>
              <p className="text-muted-foreground">{primarySender(getEmailSetup(draft.clientId ?? "", c))?.email ?? "No sender email yet"}</p>
            </div>
          </div>
          <p className="mt-3 text-[13px] font-medium text-foreground">
            Your {brand} balance is past due
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
            Hello John, your outstanding balance of $4,250 is now overdue. You can settle it
            securely, or set up a payment plan that works for you.
          </p>
          <span className="mt-3 inline-block rounded-md bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground">
            Pay now
          </span>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-eyebrow mb-2">SMS · {c.smsSenderId || "SENDER"}</p>
          <p className="rounded-lg bg-surface px-3 py-2 text-[12px] text-foreground">
            {brand}: your balance of $4,250 is overdue. Pay or arrange a plan here: pay.fl/x9k2
          </p>
        </div>
      </div>
      {c.channels.email && (
        <div className="lg:col-span-2">
          <p className="text-eyebrow mb-2">Email Configuration</p>
          <EmailSenderConfig clientId={draft.clientId ?? ""} config={c} patchConfig={patchConfig} />
        </div>
      )}
      {c.channels.email && <InboundReplySettingsCard config={c} patchConfig={patchConfig} />}
    </div>
  );
}

function InboundReplySettingsCard({ config, patchConfig }: Pick<SectionProps, "patchConfig"> & { config: ClientConfig }) {
  const s = inboundSettings(config);
  const set = (p: Partial<typeof s>) => patchConfig({ inboundReplies: { ...s, ...p } });
  return (
    <div className="lg:col-span-2">
      <p className="text-eyebrow mb-2">Inbound Reply Settings</p>
      <div className="grid gap-4 rounded-lg border border-border bg-card p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <ToggleRow
            label="Automated Acknowledgment"
            description="Send a predefined acknowledgment when no agent has replied within the waiting period."
            checked={s.autoAck}
            onChange={(v) => set({ autoAck: v })}
          />
          {s.autoAck && (
            <>
              <Field label="Acknowledgment Waiting Period (minutes)" hint="Default: 30 minutes.">
                <TextInput
                  value={String(s.waitMinutes)}
                  onChange={(v) => set({ waitMinutes: Math.min(1440, Math.max(1, Number(v.replace(/\D/g, "")) || 1)) })}
                />
              </Field>
              <Field label="Standard Acknowledgment Template">
                <TextArea value={s.template} onChange={(v) => set({ template: v })} rows={4} />
              </Field>
            </>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Only the predefined acknowledgment is sent automatically. All personalized customer responses require an authorized agent to send them.
          </p>
        </div>
        <div>
          <p className="text-eyebrow mb-2">Acknowledgment preview</p>
          {s.autoAck ? (
            <div className="rounded-lg border border-dashed border-border-strong bg-surface p-3 text-[12px]">
              <p className="font-medium text-foreground">Re: your message</p>
              <p className="mt-1.5 leading-relaxed whitespace-pre-wrap text-muted-foreground">{s.template || "Add a template to preview it."}</p>
              <p className="mt-2 text-[11px] text-muted-foreground">Sent {s.waitMinutes} minutes after a customer reply if no agent has responded.</p>
            </div>
          ) : (
            <p className="rounded-lg border border-border bg-surface p-3 text-[12px] text-muted-foreground">
              Automated acknowledgment is off. Customer replies show acknowledgment status as Not Applicable.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- AI & governance ---------------- */

export function AiGovernanceSection({ draft, patch, patchConfig }: SectionProps) {

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-foreground">AI Operating Mode</p>
        <p className="text-[12px] text-muted-foreground">
          How should PayFlow operate collection activity for this client?
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceCard
          title="Autopilot"
          description="PayFlow performs routine collection decisions and actions autonomously within configured operating boundaries. Routine human approval is not required; security and compliance controls still apply."
          selected={draft.aiMode === "Autopilot"}
          onSelect={() => patch({ aiMode: "Autopilot" })}
        />
        <ChoiceCard
          title="Supervised AI"
          description="PayFlow performs the operational work, while configured governance rules determine when supervisor review is required."
          selected={draft.aiMode === "Supervised AI"}
          onSelect={() => patch({ aiMode: "Supervised AI" })}
        />
      </div>

      <ClientCompliance config={draft.config} patch={patchConfig} clientId={draft.clientId ?? ""} />
      <ClientOperationalRules config={draft.config} patch={patchConfig} clientId={draft.clientId ?? ""} />

    </div>
  );
}

/* ---------------- Payment options ---------------- */

const limitToOptions = ["500", "1000", "2000", "No limit"];
const limitTermOptions = ["3 months", "5 months", "6 months", "9 months", "12 months"];

const retentionOptions = ["30 Days", "60 Days", "90 Days", "180 Days", "Custom"];

export function PaymentOptionsSection({ draft, patchConfig }: SectionProps) {
  const opts = draft.config.paymentOptions ?? defaultPaymentOptions();
  const patchOpts = (p: Partial<typeof opts>) =>
    patchConfig({ paymentOptions: { ...opts, ...p } });
  const retentionDays = draft.config.retentionDays ?? 30;
  const [customRetention, setCustomRetention] = useState(![30, 60, 90, 180].includes(retentionDays));
  const retentionChoice = customRetention
    ? "Custom"
    : `${([30, 60, 90, 180].includes(retentionDays) ? retentionDays : 30)} Days`;

  const patchRule = (id: string, p: Partial<PlanLimitRule>) =>
    patchOpts({ planLimits: opts.planLimits.map((r) => (r.id === id ? { ...r, ...p } : r)) });

  const addRule = () => {
    const last = opts.planLimits[opts.planLimits.length - 1];
    patchOpts({
      planLimits: [
        ...opts.planLimits.map((r) =>
          r.maxBalance === null ? { ...r, maxBalance: (last?.minBalance ?? 0) + 1000 } : r,
        ),
        {
          id: `pl-${Date.now()}`,
          minBalance: (last?.maxBalance ?? last?.minBalance ?? 0) || 0,
          maxBalance: null,
          maxTermMonths: 12,
        },
      ],
    });
  };

  return (
    <div className="space-y-1">
      <p className="text-[13px] font-semibold text-foreground">Customer payment options</p>
      <p className="text-[11px] text-muted-foreground">
        Controls what the customer payment experience offers for this client. Future instalments are
        never auto-charged.
      </p>

      <div className="mt-2 divide-y divide-border">
        <ToggleRow
          label="Allow partial payments"
          description="Customer can pay part of the balance now"
          checked={opts.allowPartial}
          onChange={(v) => patchOpts({ allowPartial: v })}
        />
        {opts.allowPartial && (
          <div className="py-3 sm:max-w-xs">
            <Field label="Minimum partial amount allowed">
              <TextInput
                value={String(opts.minPartialAmount)}
                onChange={(v) =>
                  patchOpts({ minPartialAmount: Number(v.replace(/[^0-9.]/g, "")) || 0 })
                }
                placeholder="25"
              />
            </Field>
          </div>
        )}
        <ToggleRow
          label="Allow payment plans"
          description="Show instalment schedule options on the payment page"
          checked={opts.allowPlans}
          onChange={(v) =>
            patchOpts({
              allowPlans: v,
              // Auto-create the best-practice limits the first time plans are switched on.
              planLimits:
                v && opts.planLimits.length === 0
                  ? defaultPlanLimits.map((r) => ({ ...r }))
                  : opts.planLimits,
            })
          }
        />
      </div>

      {opts.allowPlans && (
        <div className="pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-foreground">Payment plan limits</p>
              <p className="text-[11px] text-muted-foreground">
                How long a plan may run, based on the customer's balance. Applied automatically on
                the payment page.
              </p>
            </div>
            <Btn onClick={addRule}>+ Add limit</Btn>
          </div>
          <div className="mt-3 overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border bg-surface">
                  <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground">
                    If balance is
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground">To</th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground">
                    Allow plans up to
                  </th>
                  <th className="w-10 px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {opts.planLimits.map((rule) => (
                  <tr key={rule.id}>
                    <td className="px-3 py-2">
                      <span className="tabular text-[13px] font-medium text-foreground">
                        {rule.minBalance === 0
                          ? "Up to"
                          : `Greater than ${formatCurrency(rule.minBalance, true)}`}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <SelectInput
                        value={rule.maxBalance === null ? "No limit" : String(rule.maxBalance)}
                        options={limitToOptions}
                        onChange={(v) =>
                          patchRule(rule.id, { maxBalance: v === "No limit" ? null : Number(v) })
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <SelectInput
                        value={`${rule.maxTermMonths} months`}
                        options={limitTermOptions}
                        onChange={(v) =>
                          patchRule(rule.id, { maxTermMonths: Number(v.split(" ")[0]) })
                        }
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() =>
                          patchOpts({
                            planLimits: opts.planLimits.filter((r) => r.id !== rule.id),
                          })
                        }
                        className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-danger"
                        aria-label="Remove limit"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Example: a balance greater than {formatCurrency(1000, true)} can be paid over up to 6
            months. The payment page suggests the best-practice plan within these limits.
          </p>
        </div>
      )}

      <div className="mt-6 border-t border-border pt-4">
        <p className="text-[13px] font-semibold text-foreground">Communication Retention Period</p>
        <p className="mb-3 text-[11px] leading-relaxed text-muted-foreground">
          Determines how long this Client's communication history and content remain available for
          search and export, subject to applicable retention requirements.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Retention period">
            <SelectInput
              value={retentionChoice}
              options={retentionOptions}
              onChange={(v) => {
                if (v === "Custom") {
                  setCustomRetention(true);
                } else {
                  setCustomRetention(false);
                  patchConfig({ retentionDays: Number(v.split(" ")[0]) });
                }
              }}
              className="w-40"
            />
          </Field>
          {customRetention && (
            <Field label="Custom days">
              <TextInput
                value={String(retentionDays)}
                onChange={(v) =>
                  patchConfig({ retentionDays: Math.max(1, Number(v.replace(/[^0-9]/g, "")) || 1) })
                }
                placeholder="30"
              />
            </Field>
          )}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Currently retained: <span className="font-medium text-foreground">{retentionDays} days</span> of
          communication history.
        </p>
      </div>
    </div>
  );
}

/* ---------------- Supervisors & permissions ---------------- */

export function SupervisorSection({ draft, patch }: SectionProps) {
  const { users, isPlatformRoleName } = useUsers();
  /** Client-scoped users only — platform-wide roles already work across every client. */
  const assignable = users.filter((u) => !isPlatformRoleName(u.role));

  const toggleUser = (name: string) =>
    patch({
      supervisors: draft.supervisors.includes(name)
        ? draft.supervisors.filter((s) => s !== name)
        : [...draft.supervisors, name],
    });

  return (
    <div>
      <p className="text-[13px] font-semibold text-foreground">Assigned Users</p>
      <p className="mb-2 text-[11px] text-muted-foreground">
        Assignment decides where a user works. What they may do comes from their role in Users &amp;
        Permissions.
      </p>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {assignable.map((user) => (
          <label key={user.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5">
            <input
              type="checkbox"
              checked={draft.supervisors.includes(user.shortName)}
              onChange={() => toggleUser(user.shortName)}
              className="size-3.5 accent-[var(--primary)]"
            />
            <span className="text-[13px] text-foreground">{user.name}</span>
            <span className={cn("ml-auto text-[11px] text-muted-foreground")}>
              {user.role} · {user.status}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
