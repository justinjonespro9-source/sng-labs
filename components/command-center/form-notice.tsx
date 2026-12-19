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
