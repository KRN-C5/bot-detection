import type { ComponentProps, ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

export default function OnDemandDialog({ title, description, close, restoreFocus, children, onKeyDown }: {
  title: string;
  description: string;
  close: () => void;
  restoreFocus: () => void;
  children: ReactNode;
  onKeyDown?: ComponentProps<typeof DialogContent>["onKeyDown"];
}) {
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent onKeyDown={onKeyDown} onCloseAutoFocus={e => { e.preventDefault(); restoreFocus(); }}>
      <DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription>{children}
    </DialogContent>
  </Dialog>;
}
