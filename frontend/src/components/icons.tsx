// Small inline SVG icons (stroke-based, inherit currentColor).
const base = {
  width: 16,
  height: 16,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg {...base} width={12} height={12} style={{ transform: open ? "rotate(90deg)" : undefined, transition: "transform .1s" }}>
    <path d="M6 4l4 4-4 4" />
  </svg>
);
export const FolderIcon = ({ open }: { open: boolean }) => (
  <svg {...base}>
    {open ? (
      <path d="M1.5 4.5v8h11l2-6h-11l-2 6M1.5 4.5v-1.5h4l1.5 1.5h5v2" />
    ) : (
      <path d="M1.5 3.5h4l1.5 1.5h7.5v8h-13z" />
    )}
  </svg>
);
export const FileIcon = () => (
  <svg {...base}>
    <path d="M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3" />
    <path d="M5.5 9.5l2-2 2 2 1.5-1.5" strokeWidth={1.1} />
  </svg>
);
export const NewFileIcon = () => (
  <svg {...base}>
    <path d="M3.5 1.5h6l3 3v4M9.5 1.5v3h3M3.5 1.5v13h5" />
    <path d="M12 10.5v4M10 12.5h4" />
  </svg>
);
export const NewFolderIcon = () => (
  <svg {...base}>
    <path d="M1.5 3.5h4l1.5 1.5h7.5v3M1.5 3.5v9h7" />
    <path d="M12 9.5v5M9.5 12h5" />
  </svg>
);
export const SidebarIcon = () => (
  <svg {...base}>
    <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
    <path d="M6 2.5v11" />
  </svg>
);
export const CloseIcon = () => (
  <svg {...base} width={12} height={12}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);
export const ExportIcon = () => (
  <svg {...base}>
    <path d="M8 10V1.5M5 4.5l3-3 3 3M2.5 9v5h11V9" />
  </svg>
);
export const TimerIcon = () => (
  <svg {...base}>
    <circle cx="8" cy="9" r="5.5" />
    <path d="M8 6v3l2 1.5M6.5 1.5h3" />
  </svg>
);
export const TemplateIcon = () => (
  <svg {...base}>
    <rect x="1.5" y="1.5" width="13" height="13" rx="1.5" />
    <path d="M1.5 6h13M6 6v8.5" />
  </svg>
);
export const GearIcon = () => (
  <svg {...base}>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
  </svg>
);
