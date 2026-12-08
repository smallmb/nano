import { LocalizedText, useLocale } from '@/contexts/locale.provider';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CircleCheck, FlaskConical } from 'lucide-react';
import type { QueryClient } from '@tanstack/react-query';

import type { TestDraft } from '@/lib/test-draft';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErrorMessage } from '@/components/ui/error-message';
import { FormActions, TextareaField, TextField } from '@/components/ui/form-fields';
import { useSession } from '@/lib/auth-client';
import { trpc } from '@/main';

interface SaveAsTestDialogProps {
	draft: TestDraft;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function SaveAsTestDialog({ draft, open, onOpenChange }: SaveAsTestDialogProps) {
	const { t: translateVisible } = useLocale();
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent showCloseButton className='sm:max-w-2xl'>
				<DialogHeader>
					<DialogTitle className='flex items-center gap-2'>
						<FlaskConical className='size-4' />
						<LocalizedText text={translateVisible('Save as test')} />
					</DialogTitle>
					<DialogDescription>
						<LocalizedText
							text={translateVisible(
								'The test asks the question again and checks the agent gets the same data as the reference SQL. It is created as a change of your context, to commit or review like any other.',
							)}
						/>
					</DialogDescription>
				</DialogHeader>
				{open && <SaveAsTestForm draft={draft} onClose={() => onOpenChange(false)} />}
			</DialogContent>
		</Dialog>
	);
}

function SaveAsTestForm({ draft, onClose }: { draft: TestDraft; onClose: () => void }) {
	const { t: translateVisible } = useLocale();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const createTestFile = useMutation(
		trpc.testRun.createTestFile.mutationOptions({ onSuccess: () => refreshTestFiles(queryClient) }),
	);
	const form = useForm({
		defaultValues: {
			name: draft.name,
			prompt: draft.prompt,
			sql: draft.sql,
			tags: '',
			owner: session?.user.email ?? '',
		},
		onSubmit: async ({ value }) => {
			await createTestFile.mutateAsync({
				name: value.name,
				prompt: value.prompt,
				sql: value.sql.trim() || undefined,
				databaseId: draft.databaseId ?? undefined,
				tags: parseTags(value.tags),
				owner: value.owner.trim(),
			});
		},
	});

	if (createTestFile.data) {
		return <SavedTest path={createTestFile.data.path} onClose={onClose} />;
	}

	return (
		<form
			className='flex flex-col gap-4'
			onSubmit={(event) => {
				event.preventDefault();
				void form.handleSubmit();
			}}
		>
			<TextField form={form} name='name' label={translateVisible('Name')} required />
			<TextareaField form={form} name='prompt' label={translateVisible('Question')} rows={3} required />
			<TextareaField
				form={form}
				name='sql'
				label={translateVisible('Reference SQL')}
				hint={translateVisible('(expected data)')}
				rows={8}
			/>
			<div className='grid grid-cols-2 gap-4'>
				<TextField
					form={form}
					name='tags'
					label={translateVisible('Tags')}
					hint={translateVisible('(comma-separated)')}
					placeholder={translateVisible('finance, weekly')}
				/>
				<TextField
					form={form}
					name='owner'
					label={translateVisible('Owner')}
					placeholder='data-team@company.com'
				/>
			</div>
			{createTestFile.error && <ErrorMessage message={createTestFile.error.message} />}
			<FormActions
				form={form}
				submitText={translateVisible('Save test')}
				onCancel={onClose}
				isPending={createTestFile.isPending}
			/>
		</form>
	);
}

function SavedTest({ path, onClose }: { path: string; onClose: () => void }) {
	const { t: translateVisible } = useLocale();
	return (
		<div className='flex flex-col gap-4'>
			<p className='flex items-center gap-2 text-sm'>
				<CircleCheck className='size-4 text-emerald-600 dark:text-emerald-400' />
				<LocalizedText text={translateVisible('Test saved to ')} />
				<span className='font-mono'>{path}</span>
			</p>
			<p className='text-sm text-muted-foreground'>
				<LocalizedText
					text={translateVisible('Run it from the file, then commit it to add it to the production tests.')}
				/>
			</p>
			<div className='flex justify-end gap-2'>
				<Button variant='ghost' size='sm' onClick={onClose}>
					<LocalizedText text={translateVisible('Close')} />
				</Button>
				<Button size='sm' asChild>
					<Link to='/settings/context-explorer' search={{ path }}>
						<LocalizedText text={translateVisible('Open test')} />
					</Link>
				</Button>
			</div>
		</div>
	);
}

/** Shows the new test in the File Explorer, its changed files and the Tests drawer. */
function refreshTestFiles(queryClient: QueryClient) {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: trpc.contextExplorer.getFileTree.queryKey() }),
		queryClient.invalidateQueries({ queryKey: trpc.contextExplorer.getChangedFiles.queryKey() }),
		queryClient.invalidateQueries({ queryKey: trpc.testRun.getDraftContext.queryKey() }),
		queryClient.invalidateQueries({ queryKey: trpc.testRun.listTests.queryKey() }),
	]);
}

function parseTags(tags: string): string[] {
	return [
		...new Set(
			tags
				.split(',')
				.map((tag) => tag.trim())
				.filter(Boolean),
		),
	];
}
