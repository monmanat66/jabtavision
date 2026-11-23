"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "../Icons";
export default function Modal({
  open,
  title,
  width = 560,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: ReactNode;
  width?: number;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    id = useId(),
    closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      const focused = document.activeElement as HTMLElement;
      const old = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      element.showModal();
      return () => {
        element.close();
        document.body.style.overflow = old;
        focused?.focus();
      };
    }
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="modal"
      style={{ width }}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        closeRef.current();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) {
          const rect = dialog.current.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            closeRef.current();
        }
      }}
    >
      <div className="modal-heading">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="ปิดหน้าต่าง"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <div className="modal-body">{open && children}</div>
      {footer && <div className="modal-footer">{footer}</div>}
    </dialog>
  );
}
