import { useState } from 'react';

const ICON_URL = '/src/assets/images/codedev_app_icon_1798208573866.jpg';

export function CodeDevLogo({
  className = 'w-9 h-9',
  elevated = false,
}: {
  className?: string;
  elevated?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} rounded-[26%] shrink-0`}
        aria-label="Code Dev icon"
      >
        <rect width="40" height="40" rx="11" fill="var(--cd-accent)" />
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
        <rect x="17.6" y="23.5" width="4.8" height="2.4" rx="1.2" fill="white" />
      </svg>
    );
  }

  return (
    <div
      className={`${className} relative overflow-hidden rounded-[27%] shrink-0 ${
        elevated ? 'shadow-[0_10px_28px_-8px_rgba(27,92,240,0.45)]' : 'shadow-sm'
      }`}
    >
      <img
        src={ICON_URL}
        alt="CODE DEV app icon"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover scale-[1.46] select-none pointer-events-none"
      />
    </div>
  );
}
