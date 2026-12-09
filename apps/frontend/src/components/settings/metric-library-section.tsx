import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Download, FileText, FileUp, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';

import type { MetricSourceDocument } from '@/components/settings/metric-document-viewer';
import { MetricDocumentViewer } from '@/components/settings/metric-document-viewer';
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
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog';
import { ErrorMessage } from '@/components/ui/error-message';
import { Input } from '@/components/ui/input';
import { SettingsCard } from '@/components/ui/settings-card';
import { Textarea } from '@/components/ui/textarea';
import { useLocale } from '@/contexts/locale.provider';
import type { ImportedMetric } from '@/lib/metric-import';
import { parseMetricImportFile, preserveMetricDocument } from '@/lib/metric-import';
import { trpc } from '@/main';

type MetricDraft = {
	name: string;
	aliases: string;
	description: string;
	formula: string;
	dimensions: string;
	filters: string;
	unit: string;
	grain: string;
	sqlExpression: string;
	examples: string;
};

const EMPTY_DRAFT: MetricDraft = {
	name: '',
	aliases: '',
	description: '',
	formula: '',
	dimensions: '',
	filters: '',
	unit: '',
	grain: '',
	sqlExpression: '',
	examples: '',
};

/** 管理项目级指标定义，支持手动维护及常见文本表格文件导入。 */
export function MetricLibrarySection({ isAdmin }: { isAdmin: boolean }) {
	const { t } = useLocale();
	const queryClient = useQueryClient();
	const fileInput = useRef<HTMLInputElement>(null);
	const [search, setSearch] = useState('');
	const [dialogOpen, setDialogOpen] = useState(false);
	const [editing, setEditing] = useState<{ id: string } | null>(null);
	const [draft, setDraft] = useState<MetricDraft>(EMPTY_DRAFT);
	const [deleteTarget, setDeleteTarget] = useState<{ type: 'metric' | 'document'; id: string; name: string } | null>(
		null,
	);
	const [importMessage, setImportMessage] = useState('');
	const [importError, setImportError] = useState('');
	const [isImporting, setIsImporting] = useState(false);
	const [pendingImport, setPendingImport] = useState<{
		sourceType: 'xlsx' | 'csv' | 'markdown' | 'text';
		sourceFile: string;
		metrics: ImportedMetric[];
	} | null>(null);
	const [pendingSourceFile, setPendingSourceFile] = useState<{
		file: File;
		sourceType: 'xlsx' | 'markdown';
	} | null>(null);
	const [sourceChoiceOpen, setSourceChoiceOpen] = useState(false);
	const [downloadingDocumentId, setDownloadingDocumentId] = useState<string | null>(null);
	const [selectedSourceFile, setSelectedSourceFile] = useState<MetricSourceDocument | null>(null);

	const metricsQuery = useQuery(trpc.project.getMetrics.queryOptions());
	const documentsQuery = useQuery(trpc.project.getMetricDocuments.queryOptions());
	const refreshMetrics = async () => {
		await queryClient.invalidateQueries({ queryKey: trpc.project.getMetrics.queryKey() });
	};
	const refreshDocuments = async () => {
		await queryClient.invalidateQueries({ queryKey: trpc.project.getMetricDocuments.queryKey() });
	};
	const saveMutation = useMutation({
		...trpc.project.saveMetric.mutationOptions(),
		onSuccess: async () => {
			await refreshMetrics();
			setDialogOpen(false);
		},
	});
	const importMutation = useMutation(trpc.project.importMetrics.mutationOptions());
	const importDocumentMutation = useMutation(trpc.project.importMetricDocument.mutationOptions());
	const deleteMutation = useMutation({
		...trpc.project.deleteMetric.mutationOptions(),
		onSuccess: async () => {
			await refreshMetrics();
			setDeleteTarget(null);
		},
	});
	const deleteDocumentMutation = useMutation({
		...trpc.project.deleteMetricDocument.mutationOptions(),
		onSuccess: async () => {
			await refreshDocuments();
			setDeleteTarget(null);
		},
	});

	const filteredMetrics = useMemo(() => {
		const needle = search.trim().toLocaleLowerCase();
		const metrics = metricsQuery.data ?? [];
		return needle
			? metrics.filter((metric) =>
					[metric.name, ...metric.aliases, metric.description, metric.formula, ...metric.dimensions]
						.join(' ')
						.toLocaleLowerCase()
						.includes(needle),
				)
			: metrics;
	}, [metricsQuery.data, search]);

	function startNewMetric() {
		setEditing(null);
		setDraft(EMPTY_DRAFT);
		saveMutation.reset();
		setDialogOpen(true);
	}

	function startEditMetric(metric: NonNullable<typeof metricsQuery.data>[number]) {
		setEditing({ id: metric.id });
		setDraft({
			name: metric.name,
			aliases: metric.aliases.join(', '),
			description: metric.description,
			formula: metric.formula,
			dimensions: metric.dimensions.join(', '),
			filters: metric.filters.join(', '),
			unit: metric.unit ?? '',
			grain: metric.grain ?? '',
			sqlExpression: metric.sqlExpression ?? '',
			examples: metric.examples ?? '',
		});
		saveMutation.reset();
		setDialogOpen(true);
	}

	function saveMetric() {
		saveMutation.mutate({
			id: editing?.id,
			metric: {
				name: draft.name.trim(),
				aliases: splitList(draft.aliases),
				description: draft.description.trim(),
				formula: draft.formula.trim(),
				dimensions: splitList(draft.dimensions),
				filters: splitList(draft.filters),
				unit: nullable(draft.unit),
				grain: nullable(draft.grain),
				sqlExpression: nullable(draft.sqlExpression),
				examples: nullable(draft.examples),
			},
		});
	}

	async function importFile(file?: File) {
		if (!file) {
			return;
		}
		setIsImporting(true);
		setImportMessage('');
		setImportError('');
		setPendingImport(null);
		setPendingSourceFile(null);
		try {
			const extension = file.name.split('.').pop()?.toLocaleLowerCase();
			if (extension === 'xlsx' || extension === 'md' || extension === 'markdown') {
				setPendingSourceFile({
					file,
					sourceType: extension === 'xlsx' ? 'xlsx' : 'markdown',
				});
				setSourceChoiceOpen(true);
				return;
			}
			const parsed = await parseMetricImportFile(file);
			if (parsed.metrics.length === 0) {
				throw new Error('文件中没有可导入的指标记录。');
			}
			if (parsed.metrics.length > 500) {
				throw new Error('单次最多导入 500 条指标，请拆分文件后重试。');
			}
			setPendingImport({ sourceType: parsed.sourceType, sourceFile: file.name, metrics: parsed.metrics });
		} catch (error) {
			setImportError(error instanceof Error ? error.message : String(error));
		} finally {
			setIsImporting(false);
			if (fileInput.current) {
				fileInput.current.value = '';
			}
		}
	}

	async function parsePendingSourceFile() {
		if (!pendingSourceFile) {
			return;
		}
		setIsImporting(true);
		setImportError('');
		try {
			const parsed = await parseMetricImportFile(pendingSourceFile.file);
			if (parsed.metrics.length === 0) {
				throw new Error('文件中没有可导入的指标记录。');
			}
			if (parsed.metrics.length > 500) {
				throw new Error('单次最多导入 500 条指标，请拆分文件后重试。');
			}
			setPendingImport({
				sourceType: parsed.sourceType,
				sourceFile: pendingSourceFile.file.name,
				metrics: parsed.metrics,
			});
			setPendingSourceFile(null);
			setSourceChoiceOpen(false);
		} catch (error) {
			setImportError(error instanceof Error ? error.message : String(error));
		} finally {
			setIsImporting(false);
		}
	}

	async function preservePendingSourceFile() {
		if (!pendingSourceFile) {
			return;
		}
		setIsImporting(true);
		setImportError('');
		try {
			const preserved = await preserveMetricDocument(pendingSourceFile.file);
			await importDocumentMutation.mutateAsync({
				fileName: pendingSourceFile.file.name,
				sourceType: preserved.sourceType,
				mimeType: preserved.mimeType,
				originalContent: preserved.originalContent,
				extractedText: preserved.extractedText,
			});
			setImportMessage(
				t('Original file “{0}” was saved; its full content is available to the assistant.').replace(
					'{0}',
					pendingSourceFile.file.name,
				),
			);
			setPendingSourceFile(null);
			setSourceChoiceOpen(false);
			await refreshDocuments();
		} catch (error) {
			setImportError(error instanceof Error ? error.message : String(error));
		} finally {
			setIsImporting(false);
		}
	}

	async function downloadOriginalFile(id: string) {
		setDownloadingDocumentId(id);
		setImportError('');
		try {
			const file = await queryClient.fetchQuery(trpc.project.getMetricDocumentFile.queryOptions({ id }));
			const binary = atob(file.originalContent);
			const bytes = new Uint8Array(binary.length);
			for (let index = 0; index < binary.length; index += 1) {
				bytes[index] = binary.charCodeAt(index);
			}
			const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
			const url = URL.createObjectURL(new Blob([content], { type: file.mimeType }));
			const link = document.createElement('a');
			link.href = url;
			link.download = file.fileName;
			link.click();
			window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
		} catch (error) {
			setImportError(error instanceof Error ? error.message : String(error));
		} finally {
			setDownloadingDocumentId(null);
		}
	}

	async function confirmImport() {
		if (!pendingImport) {
			return;
		}
		setIsImporting(true);
		setImportError('');
		try {
			const result = await importMutation.mutateAsync(pendingImport);
			setImportMessage(
				t('Imported {0} metrics; skipped {1} existing or repeated names.')
					.replace('{0}', String(result.imported.length))
					.replace('{1}', String(result.skippedNames.length)),
			);
			if (result.skippedNames.length > 0) {
				setImportMessage((message) => `${message} ${t('Skipped')}: ${result.skippedNames.join(', ')}`);
			}
			setPendingImport(null);
			await refreshMetrics();
		} catch (error) {
			setImportError(error instanceof Error ? error.message : String(error));
		} finally {
			setIsImporting(false);
		}
	}

	return (
		<>
			<SettingsCard
				title={t('Metric library')}
				description={t('Approved business metric definitions used by the assistant during data analysis.')}
			>
				<div className='flex flex-wrap items-center justify-between gap-3'>
					<div className='flex items-center gap-2 text-sm text-muted-foreground'>
						<BookOpen className='size-4' />
						<span>{t('{0} metrics').replace('{0}', String(metricsQuery.data?.length ?? 0))}</span>
					</div>
					{isAdmin && (
						<div className='flex flex-wrap items-center gap-2'>
							<Button
								variant='outline'
								size='sm'
								disabled={isImporting}
								onClick={() => fileInput.current?.click()}
							>
								<FileUp />
								{isImporting ? t('Importing...') : t('Import file')}
							</Button>
							<input
								ref={fileInput}
								type='file'
								className='hidden'
								accept='.xlsx,.csv,.md,.markdown,.txt,.text'
								onChange={(event) => void importFile(event.currentTarget.files?.[0])}
							/>
							<Button size='sm' onClick={startNewMetric}>
								<Plus />
								{t('Add metric')}
							</Button>
						</div>
					)}
				</div>
				{isAdmin && (
					<p className='mt-2 text-xs text-muted-foreground'>
						{t('Supported imports: Excel (.xlsx), CSV, Markdown (.md), and plain text (.txt).')}
					</p>
				)}
				{isAdmin && importMessage && <p className='mt-3 text-sm text-foreground'>{importMessage}</p>}
				{isAdmin && importError && <ErrorMessage message={t(importError)} />}
				{pendingImport && (
					<div className='mt-3 rounded-lg border border-border p-3'>
						<div className='flex flex-wrap items-center justify-between gap-2'>
							<p className='text-sm font-medium'>
								{t('Preview {0} imported metrics from {1}')
									.replace('{0}', String(pendingImport.metrics.length))
									.replace('{1}', pendingImport.sourceFile)}
							</p>
							<div className='flex gap-2'>
								<Button
									size='sm'
									variant='ghost'
									disabled={isImporting}
									onClick={() => setPendingImport(null)}
								>
									{t('Cancel')}
								</Button>
								<Button size='sm' disabled={isImporting} onClick={() => void confirmImport()}>
									{isImporting ? t('Importing...') : t('Import metrics')}
								</Button>
							</div>
						</div>
						<ul className='mt-2 grid gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2'>
							{pendingImport.metrics.slice(0, 10).map((metric, index) => (
								<li key={`${metric.name}-${index}`} className='truncate'>
									{metric.name}
									{metric.formula ? ` · ${metric.formula}` : ''}
								</li>
							))}
						</ul>
						{pendingImport.metrics.length > 10 && (
							<p className='mt-1 text-xs text-muted-foreground'>
								{t('And {0} more...').replace('{0}', String(pendingImport.metrics.length - 10))}
							</p>
						)}
					</div>
				)}
				{metricsQuery.error && <ErrorMessage message={t(metricsQuery.error.message)} />}
				<div className='relative mt-4'>
					<Search className='absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
					<Input
						value={search}
						onChange={(event) => setSearch(event.currentTarget.value)}
						placeholder={t('Search metrics...')}
						className='pl-9'
					/>
				</div>
				{metricsQuery.isLoading ? (
					<p className='py-8 text-center text-sm text-muted-foreground'>{t('Loading metrics...')}</p>
				) : filteredMetrics.length === 0 ? (
					<p className='py-8 text-center text-sm text-muted-foreground'>
						{search
							? t('No metrics match this search.')
							: documentsQuery.data?.length
								? t('No structured metrics yet; preserved source files are listed below.')
								: t('No metrics yet. Add one or import a file.')}
					</p>
				) : (
					<div className='mt-4 flex max-h-[32rem] flex-col gap-3 overflow-y-auto pr-1'>
						{filteredMetrics.map((metric) => (
							<article key={metric.id} className='rounded-lg border border-border p-4'>
								<div className='flex items-start justify-between gap-4'>
									<div className='min-w-0'>
										<h3 className='font-medium text-foreground'>{metric.name}</h3>
										{metric.aliases.length > 0 && (
											<p className='mt-1 text-xs text-muted-foreground'>
												{t('Aliases')}: {metric.aliases.join('、')}
											</p>
										)}
										{metric.description && (
											<p className='mt-2 whitespace-pre-wrap text-sm'>{metric.description}</p>
										)}
										{metric.formula && (
											<p className='mt-2 text-sm'>
												<span className='text-muted-foreground'>{t('Formula')}: </span>
												<code className='whitespace-pre-wrap break-words'>
													{metric.formula}
												</code>
											</p>
										)}
										<MetricMetadata label={t('Dimensions')} values={metric.dimensions} />
										<MetricMetadata label={t('Filters')} values={metric.filters} />
										{(metric.unit || metric.grain) && (
											<p className='mt-2 text-xs text-muted-foreground'>
												{metric.unit && `${t('Unit')}: ${metric.unit}`}
												{metric.unit && metric.grain && ' · '}
												{metric.grain && `${t('Grain')}: ${metric.grain}`}
											</p>
										)}
										{metric.sqlExpression && (
											<p className='mt-2 break-words text-xs'>
												<span className='text-muted-foreground'>{t('SQL expression')}: </span>
												<code>{metric.sqlExpression}</code>
											</p>
										)}
										{metric.examples && (
											<p className='mt-2 whitespace-pre-wrap text-xs text-muted-foreground'>
												{metric.examples}
											</p>
										)}
									</div>
									{isAdmin && (
										<div className='flex shrink-0 items-center gap-1'>
											<Button
												variant='ghost'
												size='icon-sm'
												aria-label={t('Edit metric')}
												onClick={() => startEditMetric(metric)}
											>
												<Pencil />
											</Button>
											<Button
												variant='ghost'
												size='icon-sm'
												aria-label={t('Delete metric')}
												onClick={() =>
													setDeleteTarget({
														type: 'metric',
														id: metric.id,
														name: metric.name,
													})
												}
											>
												<Trash2 />
											</Button>
										</div>
									)}
								</div>
							</article>
						))}
					</div>
				)}
				{documentsQuery.error && <ErrorMessage message={t(documentsQuery.error.message)} />}
				{(documentsQuery.data?.length ?? 0) > 0 && (
					<div className='mt-6 border-t border-border pt-4'>
						<div className='mb-3 flex items-center justify-between gap-2'>
							<h3 className='text-sm font-medium'>
								{t('Original source files')} · {documentsQuery.data?.length ?? 0}
							</h3>
							<p className='text-xs text-muted-foreground'>
								{t('The assistant can read the full extracted content in sections.')}
							</p>
						</div>
						<div className='flex flex-col gap-2'>
							{documentsQuery.data?.map((sourceFile) => (
								<article
									key={sourceFile.id}
									className='flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2'
								>
									<button
										type='button'
										className='flex min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
										onClick={() => setSelectedSourceFile(sourceFile)}
									>
										<FileText className='size-4 shrink-0 text-muted-foreground' />
										<div className='min-w-0'>
											<p className='truncate text-sm font-medium'>{sourceFile.fileName}</p>
											<p className='text-xs text-muted-foreground'>
												{sourceFile.sourceType === 'xlsx'
													? t('Excel workbook')
													: t('Markdown source')}
												{' · '}
												{formatFileSize(sourceFile.fileSize)}
											</p>
										</div>
									</button>
									<div className='flex shrink-0 items-center gap-1'>
										<Button
											variant='ghost'
											size='icon-sm'
											aria-label={t('Download original file')}
											disabled={downloadingDocumentId === sourceFile.id}
											onClick={() => void downloadOriginalFile(sourceFile.id)}
										>
											<Download />
										</Button>
										{isAdmin && (
											<Button
												variant='ghost'
												size='icon-sm'
												aria-label={t('Delete source file')}
												onClick={() =>
													setDeleteTarget({
														type: 'document',
														id: sourceFile.id,
														name: sourceFile.fileName,
													})
												}
											>
												<Trash2 />
											</Button>
										)}
									</div>
								</article>
							))}
						</div>
					</div>
				)}
			</SettingsCard>

			{selectedSourceFile && (
				<MetricDocumentViewer
					key={selectedSourceFile.id}
					sourceFile={selectedSourceFile}
					isAdmin={isAdmin}
					onClose={() => setSelectedSourceFile(null)}
				/>
			)}

			<Dialog
				open={sourceChoiceOpen}
				onOpenChange={(open) => {
					setSourceChoiceOpen(open);
					if (!open) {
						setPendingSourceFile(null);
						setImportError('');
					}
				}}
			>
				<DialogContent className='max-w-lg'>
					<DialogHeader>
						<DialogTitle>{t('Choose how to import this file')}</DialogTitle>
						<DialogDescription>
							{t(
								'Do you want to parse this file and fill metric fields? The default is to keep the original format.',
							)}
						</DialogDescription>
					</DialogHeader>
					{pendingSourceFile && (
						<div className='rounded-lg border border-border p-3'>
							<p className='text-sm font-medium'>{pendingSourceFile.file.name}</p>
							<p className='mt-1 text-xs text-muted-foreground'>
								{pendingSourceFile.sourceType === 'xlsx' ? t('Excel workbook') : t('Markdown source')}
								{' · '}
								{formatFileSize(pendingSourceFile.file.size)}
							</p>
						</div>
					)}
					<div className='grid gap-3 text-sm'>
						<div>
							<p className='font-medium'>{t('Keep original format')}</p>
							<p className='text-muted-foreground'>
								{t(
									'Store the original file unchanged and make its full text available to the assistant.',
								)}
							</p>
						</div>
						<div>
							<p className='font-medium'>{t('Parse into metric fields')}</p>
							<p className='text-muted-foreground'>
								{t('Map detected columns or sections into structured metric entries for your review.')}
							</p>
						</div>
					</div>
					{importError && <ErrorMessage message={t(importError)} />}
					<DialogFooter className='flex-col-reverse sm:flex-row'>
						<Button
							variant='ghost'
							disabled={isImporting}
							onClick={() => {
								setSourceChoiceOpen(false);
								setPendingSourceFile(null);
							}}
						>
							{t('Cancel')}
						</Button>
						<Button variant='outline' disabled={isImporting} onClick={() => void parsePendingSourceFile()}>
							{t('Parse into metric fields')}
						</Button>
						<Button disabled={isImporting} onClick={() => void preservePendingSourceFile()}>
							{isImporting ? t('Importing...') : t('Keep original file')}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
				<DialogContent className='max-h-[90vh] max-w-3xl overflow-y-auto'>
					<DialogHeader>
						<DialogTitle>{editing ? t('Edit metric') : t('Add metric')}</DialogTitle>
						<DialogDescription>
							{t(
								'Enter the approved business definition. The assistant can read it, but cannot modify the library.',
							)}
						</DialogDescription>
					</DialogHeader>
					<div className='grid gap-4 sm:grid-cols-2'>
						<MetricField label={t('Metric name')}>
							<Input
								value={draft.name}
								onChange={(event) => updateDraft('name', event.currentTarget.value)}
								maxLength={150}
							/>
						</MetricField>
						<MetricField label={t('Aliases')}>
							<Input
								value={draft.aliases}
								onChange={(event) => updateDraft('aliases', event.currentTarget.value)}
								placeholder={t('Separate with commas')}
							/>
						</MetricField>
						<MetricField label={t('Description')} className='sm:col-span-2'>
							<Textarea
								value={draft.description}
								onChange={(event) => updateDraft('description', event.currentTarget.value)}
								rows={3}
							/>
						</MetricField>
						<MetricField label={t('Formula')} className='sm:col-span-2'>
							<Textarea
								value={draft.formula}
								onChange={(event) => updateDraft('formula', event.currentTarget.value)}
								rows={2}
							/>
						</MetricField>
						<MetricField label={t('Dimensions')}>
							<Input
								value={draft.dimensions}
								onChange={(event) => updateDraft('dimensions', event.currentTarget.value)}
								placeholder={t('Separate with commas')}
							/>
						</MetricField>
						<MetricField label={t('Filters')}>
							<Input
								value={draft.filters}
								onChange={(event) => updateDraft('filters', event.currentTarget.value)}
								placeholder={t('Separate with commas')}
							/>
						</MetricField>
						<MetricField label={t('Unit')}>
							<Input
								value={draft.unit}
								onChange={(event) => updateDraft('unit', event.currentTarget.value)}
							/>
						</MetricField>
						<MetricField label={t('Grain')}>
							<Input
								value={draft.grain}
								onChange={(event) => updateDraft('grain', event.currentTarget.value)}
							/>
						</MetricField>
						<MetricField label={t('SQL expression')} className='sm:col-span-2'>
							<Textarea
								value={draft.sqlExpression}
								onChange={(event) => updateDraft('sqlExpression', event.currentTarget.value)}
								rows={2}
							/>
						</MetricField>
						<MetricField label={t('Examples')} className='sm:col-span-2'>
							<Textarea
								value={draft.examples}
								onChange={(event) => updateDraft('examples', event.currentTarget.value)}
								rows={2}
							/>
						</MetricField>
					</div>
					{saveMutation.error && <ErrorMessage message={t(saveMutation.error.message)} />}
					<DialogFooter>
						<Button variant='ghost' onClick={() => setDialogOpen(false)} disabled={saveMutation.isPending}>
							{t('Cancel')}
						</Button>
						<Button onClick={saveMetric} disabled={!draft.name.trim() || saveMutation.isPending}>
							{t('Save')}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{deleteTarget?.type === 'document' ? t('Delete source file?') : t('Delete metric?')}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{deleteTarget?.type === 'document'
								? t(
										'This will permanently remove the original file “{name}” from the project metric library.',
									).replace('{name}', deleteTarget.name)
								: t('This will permanently remove “{name}” from the project metric library.').replace(
										'{name}',
										deleteTarget?.name ?? '',
									)}
						</AlertDialogDescription>
					</AlertDialogHeader>
					{deleteTarget?.type === 'metric' && deleteMutation.error && (
						<ErrorMessage message={t(deleteMutation.error.message)} />
					)}
					{deleteTarget?.type === 'document' && deleteDocumentMutation.error && (
						<ErrorMessage message={t(deleteDocumentMutation.error.message)} />
					)}
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleteMutation.isPending || deleteDocumentMutation.isPending}>
							{t('Cancel')}
						</AlertDialogCancel>
						<AlertDialogAction
							variant='destructive'
							isLoading={deleteMutation.isPending || deleteDocumentMutation.isPending}
							onClick={(event) => {
								event.preventDefault();
								if (deleteTarget) {
									if (deleteTarget.type === 'document') {
										deleteDocumentMutation.mutate({ id: deleteTarget.id });
									} else {
										deleteMutation.mutate({ id: deleteTarget.id });
									}
								}
							}}
						>
							{t('Delete')}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);

	function updateDraft(field: keyof MetricDraft, value: string) {
		setDraft((current) => ({ ...current, [field]: value }));
	}
}

function MetricField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
	return (
		<label className={`grid gap-1.5 text-sm font-medium ${className ?? ''}`}>
			<span>{label}</span>
			{children}
		</label>
	);
}

function MetricMetadata({ label, values }: { label: string; values: string[] }) {
	return values.length > 0 ? (
		<p className='mt-2 text-xs text-muted-foreground'>
			{label}: {values.join('、')}
		</p>
	) : null;
}

function splitList(value: string): string[] {
	return value
		.split(/[,，;；、|\n]+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function nullable(value: string): string | null {
	return value.trim() || null;
}

/** 将原始文件大小转换为设置页易读的单位。 */
function formatFileSize(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} B`;
	}
	if (bytes < 1024 * 1024) {
		return `${(bytes / 1024).toFixed(1)} KB`;
	}
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
