import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 14, children, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const WaveLogoIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M1.5 11h2.5V5h3v6h3V5h3v6h1.5" />
  </Icon>
);

export const PointerIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 2l9.5 5.2-4.4 1.3-1.6 4.5L3 2z" />
  </Icon>
);

export const BitWaveIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M1.5 11.5h3v-7h5v7h5" />
  </Icon>
);

export const ClockIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M1.5 11h2.5V5h3v6h3V5h3v6h1.5" />
  </Icon>
);

export const BusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M1.5 5h3l2 6h3l2-6h3M1.5 11h3l2-6h3l2 6h3" />
  </Icon>
);

export const ArrowUpIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 13V3M4.5 6.5L8 3l3.5 3.5" />
  </Icon>
);

export const ArrowDownIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 3v10M4.5 9.5L8 13l3.5-3.5" />
  </Icon>
);

export const EraserIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 13h7M3 9.5l5.5-5.5 4.5 4.5-4.5 4.5H5.5L3 10.5v-1z" />
  </Icon>
);

export const DimensionIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 3v10M13.5 3v10M3 8h10M5.5 5.5L3 8l2.5 2.5M10.5 5.5L13 8l-2.5 2.5" />
  </Icon>
);

export const CausalArrowIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 4.5C6.5 4.5 7 11.5 13 11.5M10.2 9l2.8 2.5-2.8 2.5" />
  </Icon>
);

export const CursorIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 2v12M5 2h6M5 14h6" strokeDasharray="2 2" />
    <path d="M5 2h6" strokeDasharray="none" />
  </Icon>
);

export const UndoIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 6.5h6.5a3.5 3.5 0 1 1 0 7H7M5.5 4L3 6.5 5.5 9" />
  </Icon>
);

export const RedoIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M13 6.5H6.5a3.5 3.5 0 1 0 0 7H9M10.5 4L13 6.5 10.5 9" />
  </Icon>
);

export const ZoomInIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14M7 5v4M5 7h4" />
  </Icon>
);

export const ZoomOutIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14M5 7h4" />
  </Icon>
);

export const FitIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 5.5V2.5h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" />
  </Icon>
);

export const SunIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="8" r="3" />
    <path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3" />
  </Icon>
);

export const MoonIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6z" />
  </Icon>
);

export const DownloadIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 2.5v8M5 7.5l3 3 3-3M2.5 13h11" />
  </Icon>
);

export const FolderIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12V4.5z" />
  </Icon>
);

export const EyeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4-6.5-4-6.5-4z" />
    <circle cx="8" cy="8" r="1.7" />
  </Icon>
);

export const EyeOffIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 2l12 12M6.5 4.2A6.5 6.5 0 0 1 14.5 8s-1.2 2-3.2 3.1M4.7 5.5C2.8 6.6 1.5 8 1.5 8s2.5 4 6.5 4c.9 0 1.7-.2 2.4-.5" />
  </Icon>
);

export const CopyIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
    <path d="M10.5 5.5V3a.5.5 0 0 0-.5-.5H3a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5h2.5" />
  </Icon>
);

export const TrashIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
  </Icon>
);

export const GripIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="6" cy="4.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="10" cy="4.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="6" cy="8" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="10" cy="8" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="6" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="10" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
  </Icon>
);

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);

export const CloseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Icon>
);

export const PanelLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
    <path d="M6 2.5v11" />
  </Icon>
);

export const PanelRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
    <path d="M10 2.5v11" />
  </Icon>
);

export const LockIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </Icon>
);

export const GapBreakIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.2 2.5C4.2 5.5 8.2 10.5 6.2 13.5M10.2 2.5C8.2 5.5 12.2 10.5 10.2 13.5" />
  </Icon>
);

export const GridIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2.5" y="2.5" width="4.2" height="4.2" rx="0.6" />
    <rect x="9.3" y="2.5" width="4.2" height="4.2" rx="0.6" />
    <rect x="2.5" y="9.3" width="4.2" height="4.2" rx="0.6" />
    <rect x="9.3" y="9.3" width="4.2" height="4.2" rx="0.6" />
  </Icon>
);

export const RegisterIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="1.8" y="4.5" width="12.4" height="7" rx="1" />
    <path d="M6 4.5v7M10 4.5v7" />
  </Icon>
);

export const SaveIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 2.5h8.2L13.5 5v8.5H3V2.5z" />
    <path d="M5.5 2.5v3.5h4.5V2.5M5.5 13.5v-4h5v4" />
  </Icon>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 6.5L8 10l3.5-3.5" />
  </Icon>
);

export const SplitIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2" y="4" width="4.5" height="8" rx="0.8" />
    <rect x="9.5" y="4" width="4.5" height="8" rx="0.8" />
    <path d="M8 2.5v11" strokeDasharray="2 2" />
  </Icon>
);

