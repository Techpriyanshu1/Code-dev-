export function CodeDevLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Code Dev logo"
    >
      <rect width="40" height="40" rx="12" fill="var(--cd-accent)" />
      <path
        d="M15.5 14L9.5 20L15.5 26"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24.5 14L30.5 20L24.5 26"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="18.2" y="24.2" width="3.6" height="3.6" rx="1" fill="white" />
    </svg>
  );
}
