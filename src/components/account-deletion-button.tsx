import * as React from 'react';
import { View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { ConfirmationButton } from '@/components/ui/delete-button';
import { Text } from '@/components/ui/text';
import { deleteOwnAccount } from '@/lib/queries/profiles';

export function AccountDeletionButton({ className }: { className?: string }) {
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const onDelete = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteOwnAccount();
    } catch {
      setDeleteError('Could not delete your account. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <View className="gap-2">
      <ConfirmationButton
        variant="destructive"
        label="Delete my account"
        icon={Trash2}
        confirmationAction="delete"
        loading={deleting}
        disabled={deleting}
        onPress={onDelete}
        onDesktopPress={() => {
          if (window.confirm('Delete your account permanently? This cannot be undone.')) void onDelete();
        }}
        className={className}
      />
      {deleteError ? <Text className="text-destructive">{deleteError}</Text> : null}
    </View>
  );
}
