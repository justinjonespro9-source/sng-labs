/** Suggested department classifications for sports industry BD. Custom values are allowed. */
export const suggestedContactDepartments = [
  "Fan Engagement",
  "Fan Experience",
  "Corporate Partnerships",
  "Sponsorship Activation",
  "Marketing",
  "Digital Strategy",
  "Social Media",
  "Ticketing",
  "Membership & Loyalty",
  "CRM & Data",
  "Game Presentation",
  "Innovation & Technology",
  "Executive Leadership",
  "Business Development",
  "Other",
] as const;

export type SuggestedContactDepartment = (typeof suggestedContactDepartments)[number];

export function isSuggestedDepartment(value: string | null | undefined): value is SuggestedContactDepartment {
  return Boolean(value && (suggestedContactDepartments as readonly string[]).includes(value));
}
