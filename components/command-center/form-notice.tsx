const savedMessages: Record<string, string> = {
  "1": "Saved.",
  draft: "Draft brief saved. It is not authoritative until approved.",
  approved: "Brief approved and now CURRENT. Any earlier CURRENT revision was superseded and kept in history.",
  archived: "Draft archived.",
  priority: "Portfolio priority recorded. Any earlier allocation was superseded and kept in history.",
  definition: "Metric definition created as DRAFT. Activate it before recording measurements.",
  version: "New definition version created as DRAFT. Activating it retires the previous version.",
  measurement: "Measurement recorded. It counts toward scorecards only after review.",
  reviewed: "Measurement reviewed.",
  target: "Target added.",
  "target-removed": "Target removed.",
  review: "Campaign decision recorded.",
  action: "Action added.",
  activity: "Activity logged.",
  organization: "Organization added.",
  relationship: "Relationship added.",
  verified: "Destination identity verified manually and audited.",
  account: "Account added to inventory as KNOWN and MANUAL. It is not verified for publishing until an operator records verification.",
  handoff: "Manual handoff prepared. Post externally, then record the actual URL and time.",
  published: "Publication recorded as PUBLISHED with audit evidence.",
  "already-recorded": "This publication was already recorded with the same URL. Nothing changed.",
  seeded: "Proposal rows loaded for owner review. Brand Brain fields were not changed.",
  "compliance-created": "Compliance obligation created. Dates without a verification source stay NEEDS_VERIFICATION.",
  "compliance-updated": "Compliance obligation updated and audited.",
  "compliance-completed": "Occurrence completed. The completed record is preserved in history.",
  "compliance-completed-next": "Occurrence completed and the next occurrence was created. Projected dates stay NEEDS_VERIFICATION until confirmed.",
  "compliance-already-completed": "This occurrence was already completed. Nothing changed and no duplicate was created.",
  "compliance-verified": "Due date verified with its source and audited.",
  "compliance-not-applicable": "Marked not applicable with the recorded reason.",
  "compliance-occurrence-added": "Occurrence added.",
  mapped: "Buffer channel mapped and verified. Pilot publishing stays off until you enable it for this account.",
  unmapped: "Buffer mapping removed and pilot publishing disabled for this account.",
  enabled: "Pilot publishing enabled for this account. Every post still needs approval and your per-post authorization.",
  disabled: "Pilot publishing disabled for this account.",
  media: "Media validated and attached. Approved content returns to review after any media change.",
  "media-removed": "Media removed. Approved content returns to review after any media change.",
  submitted: "Authorized and submitted to Buffer. Use Check Buffer status to confirm publication.",
  cancelled: "Buffer post cancelled. Content is back to APPROVED and can be edited or re-authorized.",
  metrics: "Engagement metrics refreshed from Buffer.",
  "status-published": "Buffer confirms the post was published.",
  "status-scheduled": "Buffer has the post scheduled.",
  "status-updated": "Buffer status refreshed.",
  "status-failed": "Buffer reports the post failed. Nothing was published; fix and authorize again.",
  "status-deleted": "The Buffer post no longer exists; the publication was cancelled.",
  "status-adopted": "Found the timed-out submission in Buffer and linked it. No duplicate was created.",
  "status-still_unknown": "This submission is still unresolved. It stays blocked from retry until Buffer status can be confirmed.",
  "status-released": "The full Buffer listing has no matching post. It is safe to authorize again.",
  "status-noop": "Nothing to reconcile.",
};

export function FormNotice({ saved, error }: { saved?: string | string[]; error?: string | string[] }) {
  const errorText = Array.isArray(error) ? error[0] : error;
  const savedKey = Array.isArray(saved) ? saved[0] : saved;
  if (errorText) return <div role="alert" className="mt-5 rounded-xl border border-[#ec7f72]/30 bg-[#ec7f72]/8 px-4 py-3 text-sm text-[#f0a49a]">{errorText}</div>;
  if (savedKey) {
    const applied = savedKey.startsWith("applied:")
      ? `Explicit Brand Brain apply completed (${savedKey.replace("applied:", "")}). Audit history preserved.`
      : null;
    return (
      <div role="status" className="mt-5 rounded-xl border border-[#87d2ac]/25 bg-[#87d2ac]/8 px-4 py-3 text-sm text-[#a9dcc1]">
        {applied ?? savedMessages[savedKey] ?? "Saved."}
      </div>
    );
  }
  return null;
}
