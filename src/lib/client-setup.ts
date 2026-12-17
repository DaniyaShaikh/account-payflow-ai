import type { ClientConfig } from "./payflow-data";
import { activationIssues, getEmailSetup } from "./sender-data";

/** Required onboarding sections that are still incomplete. Optional items (governance rules, portfolios) never count. */
export function incompleteSetupSections(
  name: string,
  c: ClientConfig,
  assignedUsers: number,
  clientId = "",
): string[] {
  const out: string[] = [];
  if (!name || !c.code) out.push("General");
  if (!c.dataSource) out.push("Data Source");
  if (!c.brandName || !c.senderName || !(c.channels.email || c.channels.sms))
    out.push("Branding & Channels");
  else if (activationIssues({ channels: c.channels, emailSetup: getEmailSetup(clientId, c) }).length)
    out.push("Branding & Channels");
  if (assignedUsers === 0) out.push("Assigned Users");
  return out;
}

/** Plain-language reasons for each missing required item. */
export function setupIssueDetails(name: string, c: ClientConfig, assignedUsers: number, clientId = ""): string[] {
  const out: string[] = [];
  if (!name) out.push("Client Profile: client name is required");
  if (!c.code) out.push("Client Profile: client code / reference is required");
  if (!c.dataSource) out.push("Data Source: select CRM or ACE file upload");
  if (!c.brandName) out.push("Branding & Channels: Display / brand name is required");
  if (!c.senderName) out.push("Branding & Channels: Sender name is required");
  if (!(c.channels.email || c.channels.sms))
    out.push("Branding & Channels: enable at least one channel");
  out.push(...activationIssues({ channels: c.channels, emailSetup: getEmailSetup(clientId, c) }));
  if (assignedUsers === 0) out.push("Supervisor Assignment: assign at least one supervisor");
  return out;
}
