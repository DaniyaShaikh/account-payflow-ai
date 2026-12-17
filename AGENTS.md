<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep prototype compliance rules, holiday records and immutable audit versions in ComplianceProvider alongside existing session-scoped providers; no production compliance service is implied.
- Evaluate all inherited mandatory compliance restrictions together with System and Client operational rules before simulated communication execution; client settings may add restrictions but never override mandatory protections.
- Calculate contact windows from recipient IANA time zones using Intl and real UTC instants so daylight saving transitions preserve local-time restrictions.
- Reuse client rule selectors in onboarding, configuration, Rules and simulated import; keep operational selections in ClientConfig and never clone another client's configuration for a new import.
- Introduce reusable operational catalogue additions as unassigned drafts in rules-data; explicit activation and client selection prevent silently changing existing client execution.
- Record jurisdiction research and reusable rule types (JUR codes) in src/lib/jurisdiction-library.ts as pure data seeded as Draft compliance rules; new rule types are added there, not hardcoded in UI.
- Keep frontend subject analytics in email-subject-data with per-communication unique events and deduplicated successful transaction attribution, so dashboard and draft suggestions share consistent metrics without live services.
- Store selected email subjects as node configuration overrides rather than mutating shared templates, so draft suggestions preserve other workflows and existing approval controls.
- Keep communication versions and ordered demographic criteria in node configuration; workflow approval finalizes saved valid active messages together, retaining shared-copy and segment validation, while priority matching remains review-only and never workflow execution.
- Generate combined communication versions from explicit workflow-scoped mock recipient cohorts during proposal setup or segment-save, never a demographic cross-product; preserve existing edits and reviews to avoid silent content replacement.
- Reuse CommunicationTable and CommunicationExport on client communications with client-scoped rows and initialClient set to the owner name so portfolio filters and report headers share the same scope.

- Keep optional adaptive follow-ups outside the fixed node graph and case decisions in StrategyProvider session state; reuse message validation/finalization and permission-gated case review so mock reassessment never changes the original flow or invokes services.
- Keep client SendGrid status, sender identities, domain authentication and sender audit in ClientConfig.emailSetup via src/lib/sender-data.ts (seeded lazily per client); communications record the actual sender at send time so history never follows later sender changes, and sender eligibility stays separate from customer consent.
- Keep account file source selection in the account upload route and reuse ImportFlow for CRM and ACE; source changes reset the upload without changing client imports or implying live source integration.
- Keep client onboarding and configuration file-only: select CRM or ACE file upload, with no API connection card or Data Mapping step; activation requires a source selection, not a live connection or mapped fields.
- Keep customer reply conversations, drafts, acknowledgment state and manual workflow holds in the src/lib/reply-data.ts module store keyed by account, with inbound reply settings in ClientConfig.inboundReplies; queue, workspace, bell and Case Details read the same store so statuses never diverge, and no email, AI or workflow service is implied.
- Gate reply actions and sidebar items through role-context can/canAny with the Customer Replies permission group rather than role names, so custom roles and per-client assignments keep working.
- Keep the First Party reply domain in ClientConfig.emailSetup.replyDomain with pure transitions in src/lib/sender-data.ts; the test completes from a stored start time so it survives navigation, and only a successful test changes the active domain.
