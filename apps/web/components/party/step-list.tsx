/** Progress through a few named steps. The current one is announced to screen readers. */
export function StepList<Step extends string>({
  steps,
  current,
}: {
  steps: { step: Step; label: string }[];
  current: Step;
}) {
  const at = steps.findIndex(({ step }) => step === current);
  return (
    <ol className="space-y-4">
      {steps.map(({ step, label }, i) => (
        <li
          key={step}
          aria-current={i === at ? "step" : undefined}
          className={`flex items-center gap-3 text-lg font-semibold ${i > at ? "opacity-45" : ""}`}
        >
          <span
            aria-hidden="true"
            className={`h-4 w-8 shrink-0 rounded-[3px] border-2 border-current ${
              i < at ? "bg-current" : i === at ? "animate-pulse bg-gold" : ""
            }`}
          />
          <span role={i === at ? "status" : undefined}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
