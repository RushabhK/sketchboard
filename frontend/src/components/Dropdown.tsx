import { useEffect, useRef, useState, type ReactNode } from "react";

export interface DropdownItem {
  label: string;
  shortcut?: string;
  onSelect: () => void;
  separatorBefore?: boolean;
}

export function Dropdown(props: { trigger: ReactNode; title: string; items: DropdownItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div className="dropdown-wrap" ref={ref}>
      <button className={`btn ${open ? "pressed" : ""}`} title={props.title} onClick={() => setOpen((o) => !o)}>
        {props.trigger}
      </button>
      {open && (
        <div className="dropdown" style={{ right: 0, top: 34 }}>
          {props.items.map((item) => (
            <div key={item.label}>
              {item.separatorBefore && <div className="menu-sep" />}
              <button
                className="menu-item"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
