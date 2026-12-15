import {
  resolveCommandCenterRuntimeEnvironment,
  runtimeEnvironmentBadgeClasses,
} from "@/lib/command-center/runtime-environment";

export function CommandCenterEnvironmentBadge() {
  const env = resolveCommandCenterRuntimeEnvironment();
  return (
    <div className="flex flex-col items-end gap-1">
      <span
        className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${runtimeEnvironmentBadgeClasses(env.label)}`}
        title={`Resolved from ${env.source} · host class ${env.hostClass}`}
      >
        {env.label}
      </span>
      {env.mismatchWarning ? (
        <span className="max-w-[11rem] text-right text-[10px] leading-4 text-[#f0a39a]">
          Warning: label is not PRODUCTION but the database host is Production.
        </span>
      ) : null}
    </div>
  );
}
