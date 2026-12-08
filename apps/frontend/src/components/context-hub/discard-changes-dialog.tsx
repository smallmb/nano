import { LocalizedText, useLocale } from '@/contexts/locale.provider';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** Asks before leaving an editor whose edits are not saved yet. */
export function DiscardChangesDialog({
	open,
	onKeepEditing,
	onDiscard,
}: {
	open: boolean;
	onKeepEditing: () => void;
	onDiscard: () => void;
}) {
	const { t: translateVisible } = useLocale();
	return (
		<AlertDialog open={open} onOpenChange={(nextOpen) => !nextOpen && onKeepEditing()}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						<LocalizedText text={translateVisible('Discard unsaved changes?')} />
					</AlertDialogTitle>
					<AlertDialogDescription>
						<LocalizedText
							text={translateVisible(
								'You have edits that are not saved yet. Continuing will discard them.',
							)}
						/>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>
						<LocalizedText text={translateVisible('Keep editing')} />
					</AlertDialogCancel>
					<AlertDialogAction
						variant='destructive'
						onClick={(event) => {
							event.preventDefault();
							onDiscard();
						}}
					>
						<LocalizedText text={translateVisible('Discard changes')} />
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
