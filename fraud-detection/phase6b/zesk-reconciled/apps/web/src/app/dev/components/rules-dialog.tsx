import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/dialog";

export default function RulesDialog({ onClose, restoreFocus }: { onClose: () => void; restoreFocus: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
      <DialogTitle>Campaign rules</DialogTitle>
      <DialogDescription>Publish one original post. Keep it public during the 30-day tracking period.</DialogDescription>
    </DialogContent>
  </Dialog>;
}
