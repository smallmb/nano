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
import { Button } from '@/components/ui/button';

export interface StoryUnsavedChangesDialogProps {
	open: boolean;
	canSave: boolean;
	isSaving: boolean;
	saveFailed: boolean;
	onKeepEditing: () => void;
	onSaveAndContinue: () => void;
	onLeaveWithoutSaving: () => void;
}

export function StoryUnsavedChangesDialog({
	open,
	canSave,
	isSaving,
	saveFailed,
	onKeepEditing,
	onSaveAndContinue,
	onLeaveWithoutSaving,
}: StoryUnsavedChangesDialogProps) {
	const { t: translateVisible } = useLocale();
	return (
		<AlertDialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen && !isSaving) {
					onKeepEditing();
				}
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						<LocalizedText text={translateVisible('Save Story changes?')} />
					</AlertDialogTitle>
					<AlertDialogDescription>
						<LocalizedText
							text={translateVisible(
								'You have unsaved changes. Save them before continuing, or leave without saving.',
							)}
						/>
					</AlertDialogDescription>
					{saveFailed && (
						<p className='text-sm text-destructive'>
							<LocalizedText text={translateVisible('Could not save your changes. Please try again.')} />
						</p>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isSaving}>
						<LocalizedText text={translateVisible('Keep editing')} />
					</AlertDialogCancel>
					<AlertDialogAction
						variant='destructive'
						disabled={isSaving}
						onClick={(event) => {
							event.preventDefault();
							onLeaveWithoutSaving();
						}}
					>
						<LocalizedText text={translateVisible('Leave without saving')} />
					</AlertDialogAction>
					<Button onClick={onSaveAndContinue} disabled={!canSave || isSaving} isLoading={isSaving}>
						<LocalizedText text={translateVisible('Save and continue')} />
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
