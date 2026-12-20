import {
  Box,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuPopup,
  Host,
  Text,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { fillMaxSize } from '@expo/ui/jetpack-compose/modifiers';
import { StyleSheet } from 'react-native';
import { useColorScheme } from 'nativewind';
import type { ConfirmationMenuProps } from './confirmation-menu.types';

const anchorModifiers = [fillMaxSize()];
const popupProperties = { clippingEnabled: false };

function DestructiveItem({ label, onConfirm }: Pick<ConfirmationMenuProps, 'label' | 'onConfirm'>) {
  const { error } = useMaterialColors();
  return (
    <DropdownMenuItem elementColors={{ textColor: error }} onClick={onConfirm}>
      <DropdownMenuItem.Text><Text>{label}</Text></DropdownMenuItem.Text>
    </DropdownMenuItem>
  );
}

export function ConfirmationMenu({ visible, label, onConfirm, onClose }: ConfirmationMenuProps) {
  const { colorScheme } = useColorScheme();
  if (!visible) return null;

  return (
    <Host style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]} colorScheme={colorScheme}>
      <Box modifiers={anchorModifiers}>
        <DropdownMenuPopup expanded onDismissRequest={onClose} properties={popupProperties}>
          <DropdownMenuGroup>
            <DestructiveItem label={label} onConfirm={onConfirm} />
          </DropdownMenuGroup>
        </DropdownMenuPopup>
      </Box>
    </Host>
  );
}
