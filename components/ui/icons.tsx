import type { ReactNode, SVGProps } from "react";

function Icon({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false" className="shrink-0" {...props}>
      {children}
    </svg>
  );
}
type P = SVGProps<SVGSVGElement>;
const line = { fill: "none", stroke: "currentColor", strokeWidth: 2.6 } as const;

export const CameraIcon = (p: P) => (
  <Icon {...p}>
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M8 4H16L18 7H22V20H2V7H6ZM12 8.5A5 5 0 1 0 12 18.5A5 5 0 1 0 12 8.5ZM12 10.8A2.7 2.7 0 1 1 12 16.2A2.7 2.7 0 1 1 12 10.8Z"
    />
  </Icon>
);
export const GalleryIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} strokeWidth={2} d="M3 4H21V20H3ZM3 17L9 11L14 16L17 13L21 17" />
    <circle cx="15.5" cy="8.5" r="1.6" fill="currentColor" />
  </Icon>
);
export const BackIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} d="M15 4L7 12L15 20" />
  </Icon>
);
export const PlusIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} strokeWidth={3} d="M12 4V20M4 12H20" />
  </Icon>
);
export const MinusIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} strokeWidth={3} d="M4 12H20" />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} strokeWidth={3.4} d="M4 13L10 19L20 6" />
  </Icon>
);
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} d="M5 5L19 19M19 5L5 19" />
  </Icon>
);
export const SettingsIcon = (p: P) => (
  <Icon {...p}>
    <path {...line} strokeWidth={2.4} d="M2 7H11M17 7H22M2 17H7M13 17H22M11 4H17V10H11ZM7 14H13V20H7Z" />
  </Icon>
);
export const ChatIcon = (p: P) => (
  <Icon {...p}>
    <path fill="currentColor" d="M3 3H21V17H11L5 22V17H3Z" />
  </Icon>
);
