interface StatusBadgeProps {
  tone: "neutral" | "success" | "warning" | "error";
  label: string;
}

const TONE_CLASSES: Record<StatusBadgeProps["tone"], string> = {
  neutral:
    "bg-light-surface-container text-light-on-surface-variant border-light-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant dark:border-dark-outline-variant",
  success:
    "bg-light-secondary-container text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container dark:border-dark-secondary/40",
  warning:
    "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700",
  error:
    "bg-light-error-container text-light-on-error-container border-light-error/30 dark:bg-dark-error-container dark:text-dark-on-error-container dark:border-dark-error/40",
};

export function StatusBadge({ tone, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
