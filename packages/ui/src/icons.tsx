import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function createIcon(
  paths: (props: SVGProps<SVGSVGElement>) => React.ReactNode,
  displayName: string,
) {
  const Comp = ({ size = 16, className = "", ...props }: IconProps) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    >
      {paths(props)}
    </svg>
  );
  Comp.displayName = displayName;
  return Comp;
}

export const IconHome = createIcon(
  () => (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V20a1 1 0 0 0 1 1h4v-6h3v6h4a1 1 0 0 0 1-1V9.5" />
    </>
  ),
  "IconHome",
);

export const IconClapper = createIcon(
  () => (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 10h18" />
      <path d="m7.5 5 2 5" />
      <path d="m14.5 5 2 5" />
    </>
  ),
  "IconClapper",
);

export const IconFolder = createIcon(
  () => (
    <path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.5.7L12.3 7.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  ),
  "IconFolder",
);

export const IconSettings = createIcon(
  () => (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </>
  ),
  "IconSettings",
);

export const IconHelp = createIcon(
  () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.25a2.5 2.5 0 0 1 4.8.9c0 1.5-2.3 2-2.3 3.35" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  "IconHelp",
);

export const IconSearch = createIcon(
  () => (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.8-3.8" />
    </>
  ),
  "IconSearch",
);

export const IconGlobe = createIcon(
  () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
      <path d="M12 3a13.5 13.5 0 0 1 0 18 13.5 13.5 0 0 1 0-18Z" />
    </>
  ),
  "IconGlobe",
);

export const IconSun = createIcon(
  () => (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </>
  ),
  "IconSun",
);

export const IconMoon = createIcon(
  () => <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11Z" />,
  "IconMoon",
);

export const IconSparkles = createIcon(
  () => (
    <>
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      <path d="M19 3v3M20.5 4.5h-3M5 17v2.5M6.25 18.25h-2.5" />
    </>
  ),
  "IconSparkles",
);

export const IconUndo = createIcon(
  () => (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  "IconUndo",
);

export const IconRedo = createIcon(
  () => (
    <>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </>
  ),
  "IconRedo",
);

export const IconScript = createIcon(
  () => (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </>
  ),
  "IconScript",
);

export const IconMic = createIcon(
  () => (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21M9 21h6" />
    </>
  ),
  "IconMic",
);

export const IconExport = createIcon(
  () => (
    <>
      <path d="M12 3v12" />
      <path d="m7.5 7.5 4.5-4.5 4.5 4.5" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </>
  ),
  "IconExport",
);

export const IconSplit = createIcon(
  () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M12 4v16" />
    </>
  ),
  "IconSplit",
);

export const IconCpu = createIcon(
  () => (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" />
      <path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5" />
    </>
  ),
  "IconCpu",
);

export const IconWave = createIcon(
  () => (
    <>
      <path d="M3 12h2.5M7.5 8v8M12 4.5v15M16.5 8v8M18.5 12H21" />
    </>
  ),
  "IconWave",
);

export const IconServer = createIcon(
  () => (
    <>
      <rect x="3" y="4" width="18" height="6.5" rx="1.8" />
      <rect x="3" y="13.5" width="18" height="6.5" rx="1.8" />
      <circle cx="7" cy="7.25" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="7" cy="16.75" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  "IconServer",
);

export const IconKeyboard = createIcon(
  () => (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M6.5 10h1M10.5 10h1M14.5 10h1M17.5 10h.5M7 14h10" />
    </>
  ),
  "IconKeyboard",
);

export const IconZap = createIcon(
  () => <path d="M13 2 4.5 13.5H12L11 22l8.5-11.5H12L13 2Z" />,
  "IconZap",
);

export const IconArrowRight = createIcon(
  () => (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  "IconArrowRight",
);

export const IconSave = createIcon(
  () => (
    <>
      <path d="M17 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
      <path d="M17 21v-7H7v7M7 3v5h8" />
    </>
  ),
  "IconSave",
);

export const IconFilm = createIcon(
  () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 8h4M3 16h4M17 8h4M17 16h4" />
    </>
  ),
  "IconFilm",
);

export const IconLayers = createIcon(
  () => (
    <>
      <path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z" />
      <path d="m3 12.2 9 4.8 9-4.8" />
      <path d="m3 16.6 9 4.8 9-4.8" />
    </>
  ),
  "IconLayers",
);

export const IconScissors = createIcon(
  () => (
    <>
      <circle cx="6" cy="7" r="2.5" />
      <circle cx="6" cy="17" r="2.5" />
      <path d="M8.1 8.5 20 17M8.1 15.5 20 7" />
    </>
  ),
  "IconScissors",
);

export const IconPlay = createIcon(
  () => <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none" />,
  "IconPlay",
);

export const IconPause = createIcon(
  () => (
    <>
      <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
      <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  "IconPause",
);

export const IconShield = createIcon(
  () => <path d="M12 3 4.5 6.2V11.5c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6.2L12 3Z" />,
  "IconShield",
);

export const IconTrash = createIcon(
  () => (
    <>
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M9 7V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V7" />
    </>
  ),
  "IconTrash",
);

export const IconPlus = createIcon(
  () => (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  "IconPlus",
);

export const IconCheck = createIcon(
  () => <path d="m5 12.5 4.2 4.2L19 7" />,
  "IconCheck",
);
