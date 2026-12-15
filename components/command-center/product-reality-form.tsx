import type { ProductReadiness } from "@prisma/client";
import { productReadinessLabels, destinationsToText, parseDestinations, type VerifiedDestination } from "@/lib/product-reality/types";
import { toCentralDateInputValue } from "@/lib/growth/time";
import { Field, Select, SubmitButton, TextArea } from "./form-fields";

type RealityValue = {
  readiness: ProductReadiness;
  verifiedCapabilities: string[];
  knownLimitations: string[];
  proposedFutureCapabilities: string[];
  unverifiedClaims: string[];
  publicParticipationAvailable: boolean;
  publicParticipationNotes: string | null;
  verifiedDestinations: unknown;
  approvedCtas: string[];
  trustedDataSources: string[];
  verifiedAt: Date | null;
  notes: string | null;
};

function join(items: string[]) {
  return items.join("\n");
}

export function ProductRealityForm({
  action,
  reality,
  submitLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  reality?: RealityValue | null;
  submitLabel: string;
}) {
  const destinations: VerifiedDestination[] = parseDestinations(reality?.verifiedDestinations);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Select label="Readiness" name="readiness" required defaultValue={reality?.readiness ?? "DEVELOPMENT"}>
        {(Object.keys(productReadinessLabels) as ProductReadiness[]).map((value) => (
          <option key={value} value={value}>{productReadinessLabels[value]}</option>
        ))}
      </Select>
      <Field label="Verified as of (CT)" name="verifiedAt" type="date" defaultValue={toCentralDateInputValue(reality?.verifiedAt)} />
      <div className="sm:col-span-2 rounded-xl border border-white/8 bg-black/20 p-3 text-xs leading-5 text-[#8f9391]">
        Only CURRENT Product Reality is treated as verified marketing fact. A website URL alone does not establish product availability. Keep proposed/future capabilities separate from verified capabilities.
      </div>
      <TextArea label="Verified current capabilities (one per line)" name="verifiedCapabilities" rows={4} defaultValue={join(reality?.verifiedCapabilities ?? [])} />
      <TextArea label="Known limitations (one per line)" name="knownLimitations" rows={4} defaultValue={join(reality?.knownLimitations ?? [])} />
      <TextArea label="Proposed future capabilities — not verified (one per line)" name="proposedFutureCapabilities" rows={3} defaultValue={join(reality?.proposedFutureCapabilities ?? [])} />
      <TextArea label="Unverified claims / unknowns (one per line)" name="unverifiedClaims" rows={3} defaultValue={join(reality?.unverifiedClaims ?? [])} />
      <TextArea label="Verified public destinations (url | label | purpose | verifiedAt ISO)" name="verifiedDestinations" rows={4} defaultValue={destinationsToText(destinations)} />
      <TextArea label="Approved calls to action (one per line)" name="approvedCtas" rows={3} defaultValue={join(reality?.approvedCtas ?? [])} />
      <TextArea label="Trusted data sources (one per line)" name="trustedDataSources" rows={3} defaultValue={join(reality?.trustedDataSources ?? [])} />
      <TextArea label="Public participation notes" name="publicParticipationNotes" rows={3} defaultValue={reality?.publicParticipationNotes ?? ""} />
      <label className="flex items-center gap-2 text-sm text-[#d4d7d5] sm:col-span-2">
        <input type="checkbox" name="publicParticipationAvailable" defaultChecked={reality?.publicParticipationAvailable} className="rounded border-white/20 bg-transparent" />
        Public participation available (join / vote / play CTAs allowed only when checked and destinations verified)
      </label>
      <div className="sm:col-span-2"><TextArea label="Notes" name="notes" rows={3} defaultValue={reality?.notes ?? ""} /></div>
      <div><SubmitButton>{submitLabel}</SubmitButton></div>
    </form>
  );
}
