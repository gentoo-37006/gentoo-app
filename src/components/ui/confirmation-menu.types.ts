import type { DeleteTooltipAnchor } from '@/components/ui/delete-tooltip-portal';

export type ConfirmationMenuProps = {
  visible: boolean;
  anchor: DeleteTooltipAnchor | null;
  label: string;
  onConfirm: () => void;
  onClose: () => void;
};
