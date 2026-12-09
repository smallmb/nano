import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import JSZip from 'jszip';
import {
	Bold,
	ChevronLeft,
	ChevronRight,
	Download,
	FileSpreadsheet,
	Italic,
	List,
	ListOrdered,
	Loader2,
	Save,
	X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { MarkdownFileEditor } from '@/components/settings/markdown-file-editor';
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErrorMessage } from '@/components/ui/error-message';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useLocale } from '@/contexts/locale.provider';
import { trpc } from '@/main';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ROWS_PER_PAGE = 100;
const XMLNS_SPREADSHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const XMLNS_RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export interface MetricSourceDocument {
	id: string;
	fileName: string;
	sourceType: string;
	mimeType: string;
	fileSize: number;
	createdAt: Date;
}

interface WorkbookSheet {
	name: string;
	rows: unknown[][];
}

interface MetricDocumentViewerProps {
	sourceFile: MetricSourceDocument;
	isAdmin: boolean;
	onClose: () => void;
}

/** 在右侧面板查看或编辑指标库中的 Markdown 与 Excel 原始文件。 */
export function MetricDocumentViewer({ sourceFile, isAdmin, onClose }: MetricDocumentViewerProps) {
	const { t } = useLocale();
	const queryClient = useQueryClient();
	const fileQuery = useQuery(trpc.project.getMetricDocumentFile.queryOptions({ id: sourceFile.id }));
	const saveMutation = useMutation(trpc.project.updateMetricDocument.mutationOptions());
	const [originalContent, setOriginalContent] = useState('');
	const [markdownDraft, setMarkdownDraft] = useState('');
	const [savedMarkdown, setSavedMarkdown] = useState('');
	const [sheets, setSheets] = useState<WorkbookSheet[]>([]);
	const [cellEdits, setCellEdits] = useState<Map<string, string>>(() => new Map<string, string>());
	const [selectedSheet, setSelectedSheet] = useState(0);
	const [page, setPage] = useState(0);
	const [activeCell, setActiveCell] = useState<{ row: number; column: number; value: string } | null>(null);
	const [isReading, setIsReading] = useState(false);
	const [loadError, setLoadError] = useState('');
	const [saveError, setSaveError] = useState('');
	const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
	const isWorkbook = sourceFile.sourceType === 'xlsx';
	const isDirty = isWorkbook ? cellEdits.size > 0 : markdownDraft !== savedMarkdown;
	const sheet = sheets[selectedSheet];
	const columnCount = useMemo(() => Math.max(0, ...(sheet?.rows.map((row) => row.length) ?? [])), [sheet]);
	const pageCount = Math.max(1, Math.ceil((sheet?.rows.length ?? 0) / ROWS_PER_PAGE));
	const visibleRows = sheet?.rows.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE) ?? [];

	useEffect(() => {
		if (!fileQuery.data) {
			return;
		}
		let cancelled = false;
		setIsReading(true);
		setLoadError('');
		setSaveError('');
		setCellEdits(new Map<string, string>());
		setSelectedSheet(0);
		setPage(0);
		setOriginalContent(fileQuery.data.originalContent);
		void (async () => {
			try {
				const bytes = base64ToBytes(fileQuery.data.originalContent);
				if (sourceFile.sourceType === 'markdown') {
					const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
					if (!cancelled) {
						setMarkdownDraft(text);
						setSavedMarkdown(text);
					}
				} else {
					const { default: readXlsxFile } = await import('read-excel-file/browser');
					const workbook = await readXlsxFile(new Blob([toArrayBuffer(bytes)]));
					if (!workbook.length) {
						throw new Error('Excel 文件中没有工作表。');
					}
					const formulas = await readWorkbookFormulas(bytes);
					const parsedSheets = workbook.map(({ sheet: name, data }) => ({
						name,
						rows: data.map((row) => [...row]),
					}));
					for (const [key, formula] of formulas) {
						const [sheetIndex, rowIndex, columnIndex] = key.split(':').map(Number);
						const target = parsedSheets[sheetIndex]?.rows[rowIndex];
						if (target && target[columnIndex] == null) {
							target[columnIndex] = `=${formula}`;
						}
					}
					if (!cancelled) {
						setSheets(parsedSheets);
					}
				}
			} catch (error) {
				if (!cancelled) {
					setLoadError(error instanceof Error ? error.message : String(error));
				}
			} finally {
				if (!cancelled) {
					setIsReading(false);
				}
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [fileQuery.data, sourceFile.sourceType]);

	useEffect(() => {
		if (!isDirty) {
			return;
		}
		const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
			event.preventDefault();
			event.returnValue = '';
		};
		window.addEventListener('beforeunload', warnBeforeLeaving);
		return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
	}, [isDirty]);

	const requestClose = useCallback(() => {
		if (saveMutation.isPending) {
			return;
		}
		if (isDirty) {
			setConfirmCloseOpen(true);
			return;
		}
		onClose();
	}, [isDirty, onClose, saveMutation.isPending]);

	const saveFile = useCallback(async () => {
		if (!isAdmin || !isDirty || saveMutation.isPending || !fileQuery.data) {
			return;
		}
		setSaveError('');
		try {
			let nextBytes: Uint8Array;
			let extractedText: string;
			if (isWorkbook) {
				const baseBytes = base64ToBytes(originalContent);
				nextBytes = cellEdits.size > 0 ? await patchWorkbookCells(baseBytes, cellEdits) : baseBytes;
				extractedText = serializeWorkbookText(applyCellEdits(sheets, cellEdits));
			} else {
				nextBytes = new TextEncoder().encode(markdownDraft);
				extractedText = markdownDraft;
			}
			if (nextBytes.byteLength > MAX_FILE_BYTES) {
				throw new Error('保存后的文件超过 10 MB 限制。');
			}
			if (new TextEncoder().encode(extractedText).byteLength > 10_000_000) {
				throw new Error('文件提取后的文本超过 10 MB，请删减内容后重试。');
			}
			const nextBase64 = bytesToBase64(nextBytes);
			await saveMutation.mutateAsync({
				id: sourceFile.id,
				mimeType: fileQuery.data.mimeType,
				originalContent: nextBase64,
				extractedText,
			});
			queryClient.setQueryData(
				trpc.project.getMetricDocumentFile.queryOptions({ id: sourceFile.id }).queryKey,
				(previous) => (previous ? { ...previous, originalContent: nextBase64 } : previous),
			);
			setOriginalContent(nextBase64);
			if (isWorkbook) {
				setSheets((current) => applyCellEdits(current, cellEdits));
				setCellEdits(new Map<string, string>());
			} else {
				setSavedMarkdown(markdownDraft);
			}
			await queryClient.invalidateQueries({ queryKey: trpc.project.getMetricDocuments.queryKey() });
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error));
		}
	}, [
		cellEdits,
		fileQuery.data,
		isAdmin,
		isDirty,
		isWorkbook,
		markdownDraft,
		originalContent,
		queryClient,
		saveMutation,
		sheets,
		sourceFile.id,
	]);

	const downloadFile = useCallback(async () => {
		if (!fileQuery.data) {
			return;
		}
		try {
			const bytes = isWorkbook
				? cellEdits.size > 0
					? await patchWorkbookCells(base64ToBytes(originalContent), cellEdits)
					: base64ToBytes(originalContent)
				: new TextEncoder().encode(markdownDraft);
			downloadBytes(bytes, sourceFile.fileName, fileQuery.data.mimeType);
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : String(error));
		}
	}, [cellEdits, fileQuery.data, isWorkbook, markdownDraft, originalContent, sourceFile.fileName]);

	function requestCloseAfterDiscard() {
		setConfirmCloseOpen(false);
		onClose();
	}

	function beginCellEdit(row: number, column: number) {
		if (!isAdmin || !sheet) {
			return;
		}
		const key = cellEditKey(selectedSheet, row, column);
		const current = cellEdits.get(key) ?? cellToText(sheet.rows[row]?.[column]);
		setActiveCell({ row, column, value: current });
	}

	function commitCellEdit() {
		if (!activeCell || !sheet) {
			return;
		}
		const { row, column, value } = activeCell;
		const key = cellEditKey(selectedSheet, row, column);
		const initialValue = cellToText(sheet.rows[row]?.[column]);
		setCellEdits((current) => {
			const next = new Map(current);
			if (value === initialValue) {
				next.delete(key);
			} else {
				next.set(key, value);
			}
			return next;
		});
		setActiveCell(null);
	}

	return (
		<>
			<Dialog
				open
				onOpenChange={(open) => {
					if (!open) {
						requestClose();
					}
				}}
			>
				<DialogContent
					showCloseButton={false}
					className='fixed inset-y-0 right-0 left-auto top-0 grid h-dvh w-[min(1200px,96vw)] max-w-none translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)] gap-0 rounded-l-2xl p-0'
					onEscapeKeyDown={(event) => {
						event.preventDefault();
						requestClose();
					}}
					onPointerDownOutside={(event) => {
						event.preventDefault();
						requestClose();
					}}
				>
					<div className='flex min-w-0 items-center gap-3 border-b px-5 py-3'>
						<div className='flex size-8 shrink-0 items-center justify-center rounded-md bg-muted'>
							{isWorkbook ? <FileSpreadsheet className='size-4' /> : <FileTextIcon />}
						</div>
						<div className='min-w-0 flex-1'>
							<DialogHeader className='gap-1'>
								<DialogTitle className='truncate text-left text-sm'>{sourceFile.fileName}</DialogTitle>
								<DialogDescription className='sr-only'>
									{isWorkbook ? t('Excel workbook editor') : t('Markdown document editor')}
								</DialogDescription>
							</DialogHeader>
							{isDirty && <p className='mt-1 text-xs text-amber-500'>{t('Unsaved changes')}</p>}
						</div>
						<Button variant='outline' size='sm' onClick={() => void downloadFile()} disabled={isReading}>
							<Download />
							{t('Download')}
						</Button>
						{isAdmin && (
							<Button
								size='sm'
								onClick={() => void saveFile()}
								disabled={!isDirty || saveMutation.isPending}
							>
								{saveMutation.isPending ? <Loader2 className='animate-spin' /> : <Save />}
								{saveMutation.isPending ? t('Saving...') : t('Save')}
							</Button>
						)}
						<Button variant='ghost' size='icon-sm' aria-label={t('Close')} onClick={requestClose}>
							<X />
						</Button>
					</div>
					<div className='flex min-h-0 flex-col overflow-hidden'>
						{isReading || fileQuery.isLoading ? (
							<div className='flex flex-1 items-center justify-center'>
								<Spinner />
							</div>
						) : loadError || fileQuery.error ? (
							<div className='p-5'>
								<ErrorMessage
									message={loadError || fileQuery.error?.message || t('Failed to load file')}
								/>
							</div>
						) : (
							<>
								{saveError && (
									<div className='shrink-0 border-b p-3'>
										<ErrorMessage message={saveError} />
									</div>
								)}
								{isWorkbook ? (
									<WorkbookEditor
										sheets={sheets}
										selectedSheet={selectedSheet}
										setSelectedSheet={(index) => {
											setSelectedSheet(index);
											setPage(0);
											setActiveCell(null);
										}}
										columnCount={columnCount}
										rows={visibleRows}
										startRow={page * ROWS_PER_PAGE}
										page={page}
										pageCount={pageCount}
										isAdmin={isAdmin}
										activeCell={activeCell}
										onBeginEdit={beginCellEdit}
										onChangeCell={(value) =>
											setActiveCell((current) => current && { ...current, value })
										}
										onCommitCell={commitCellEdit}
										onCancelCell={() => setActiveCell(null)}
										onPageChange={setPage}
									/>
								) : (
									<MarkdownFileEditor
										value={markdownDraft}
										filePath={sourceFile.fileName}
										searchQuery=''
										onChange={setMarkdownDraft}
										onSave={() => void saveFile()}
										showToolbar={isAdmin}
										editable={isAdmin}
										fallback={
											<MarkdownSourceEditor
												value={markdownDraft}
												onChange={setMarkdownDraft}
												readOnly={!isAdmin}
											/>
										}
									/>
								)}
							</>
						)}
					</div>
				</DialogContent>
			</Dialog>

			<AlertDialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t('Discard unsaved changes?')}</AlertDialogTitle>
						<AlertDialogDescription>
							{t('Your changes have not been saved to the original file.')}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t('Keep editing')}</AlertDialogCancel>
						<AlertDialogAction
							variant='destructive'
							onClick={(event) => {
								event.preventDefault();
								requestCloseAfterDiscard();
							}}
						>
							{t('Discard changes')}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

function WorkbookEditor({
	sheets,
	selectedSheet,
	setSelectedSheet,
	columnCount,
	rows,
	startRow,
	page,
	pageCount,
	isAdmin,
	activeCell,
	onBeginEdit,
	onChangeCell,
	onCommitCell,
	onCancelCell,
	onPageChange,
}: {
	sheets: WorkbookSheet[];
	selectedSheet: number;
	setSelectedSheet: (index: number) => void;
	columnCount: number;
	rows: unknown[][];
	startRow: number;
	page: number;
	pageCount: number;
	isAdmin: boolean;
	activeCell: { row: number; column: number; value: string } | null;
	onBeginEdit: (row: number, column: number) => void;
	onChangeCell: (value: string) => void;
	onCommitCell: () => void;
	onCancelCell: () => void;
	onPageChange: (page: number) => void;
}) {
	const { t } = useLocale();
	const rowCount = sheets[selectedSheet]?.rows.length ?? 0;
	return (
		<div className='flex min-h-0 flex-1 flex-col'>
			<div className='flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3'>
				<div className='flex items-center gap-2 text-sm text-muted-foreground'>
					<FileSpreadsheet className='size-4' />
					<span>{t('Double-click a cell to edit it.')}</span>
				</div>
				{(sheets.length > 1 || sheets.length === 1) && (
					<Select value={String(selectedSheet)} onValueChange={(value) => setSelectedSheet(Number(value))}>
						<SelectTrigger aria-label={t('Worksheet')} className='min-w-40'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{sheets.map((item, index) => (
								<SelectItem key={`${item.name}-${index}`} value={String(index)}>
									{item.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
			</div>
			<div className='min-h-0 flex-1 overflow-auto'>
				<table className='w-full border-separate border-spacing-0 text-sm'>
					<thead className='sticky top-0 z-10 bg-muted text-muted-foreground'>
						<tr>
							<th className='sticky left-0 z-20 w-12 border-b border-r bg-muted px-2 py-2 text-center font-medium'>
								#
							</th>
							{Array.from({ length: columnCount }, (_, column) => (
								<th key={column} className='min-w-36 border-b border-r px-3 py-2 text-left font-medium'>
									{columnLabel(column)}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map((row, localIndex) => {
							const rowIndex = startRow + localIndex;
							return (
								<tr key={rowIndex} className='group'>
									<th className='sticky left-0 z-[1] w-12 border-b border-r bg-muted/70 px-2 py-1.5 text-center text-xs font-normal text-muted-foreground'>
										{rowIndex + 1}
									</th>
									{Array.from({ length: columnCount }, (_, column) => {
										const isEditing = activeCell?.row === rowIndex && activeCell.column === column;
										const value = row[column];
										return (
											<td
												key={column}
												onDoubleClick={() => onBeginEdit(rowIndex, column)}
												className={`max-w-96 border-b border-r px-3 py-1.5 align-middle ${isAdmin ? 'cursor-cell' : ''} ${isEditing ? 'bg-primary/10 p-0 outline outline-2 outline-primary' : 'group-hover:bg-muted/40'}`}
												title={isAdmin ? t('Double-click to edit') : cellToText(value)}
											>
												{isEditing ? (
													<Input
														autoFocus
														value={activeCell.value}
														onChange={(event) => onChangeCell(event.currentTarget.value)}
														onBlur={onCommitCell}
														onKeyDown={(event) => {
															if (event.key === 'Enter') {
																event.preventDefault();
																onCommitCell();
															} else if (event.key === 'Escape') {
																event.preventDefault();
																onCancelCell();
															}
														}}
														className='h-8 min-w-28 rounded-none border-0 bg-transparent px-2 shadow-none focus-visible:ring-0'
													/>
												) : (
													<span className='block min-h-6 whitespace-pre-wrap break-words'>
														{cellToText(value)}
													</span>
												)}
											</td>
										);
									})}
								</tr>
							);
						})}
						{rowCount === 0 && (
							<tr>
								<td
									colSpan={Math.max(columnCount + 1, 1)}
									className='p-8 text-center text-muted-foreground'
								>
									{t('This sheet is empty.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
			<div className='flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-xs text-muted-foreground'>
				<span>{t('{0} rows').replace('{0}', String(rowCount))}</span>
				<div className='flex items-center gap-2'>
					<span>
						{t('Page {0} of {1}')
							.replace('{0}', String(page + 1))
							.replace('{1}', String(pageCount))}
					</span>
					<Button
						variant='outline'
						size='icon-sm'
						aria-label={t('Previous page')}
						disabled={page <= 0}
						onClick={() => onPageChange(page - 1)}
					>
						<ChevronLeft />
					</Button>
					<Button
						variant='outline'
						size='icon-sm'
						aria-label={t('Next page')}
						disabled={page + 1 >= pageCount}
						onClick={() => onPageChange(page + 1)}
					>
						<ChevronRight />
					</Button>
				</div>
			</div>
		</div>
	);
}

function FileTextIcon() {
	return (
		<span aria-hidden='true' className='text-base leading-none'>
			MD
		</span>
	);
}

/** 在可视化编辑器不能安全保留特殊语法时，提供 Markdown 源码编辑和基础格式工具栏。 */
function MarkdownSourceEditor({
	value,
	onChange,
	readOnly,
}: {
	value: string;
	onChange: (value: string) => void;
	readOnly: boolean;
}) {
	const { t } = useLocale();
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	function replaceSelection(before: string, after = '') {
		const textarea = textareaRef.current;
		if (!textarea || readOnly) {
			return;
		}
		const start = textarea.selectionStart;
		const end = textarea.selectionEnd;
		const selected = value.slice(start, end);
		const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
		onChange(next);
		requestAnimationFrame(() => {
			textarea.focus();
			textarea.setSelectionRange(start + before.length, end + before.length);
		});
	}

	function prefixLines(prefix: string) {
		const textarea = textareaRef.current;
		if (!textarea || readOnly) {
			return;
		}
		const start = textarea.selectionStart;
		const end = textarea.selectionEnd;
		const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
		const lineEndIndex = value.indexOf('\n', end);
		const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
		const selectedLines = value.slice(lineStart, lineEnd);
		const prefixedLines = selectedLines
			.split('\n')
			.map((line) => `${prefix}${line}`)
			.join('\n');
		onChange(`${value.slice(0, lineStart)}${prefixedLines}${value.slice(lineEnd)}`);
		requestAnimationFrame(() => {
			textarea.focus();
			textarea.setSelectionRange(start + prefix.length, end + prefix.length * selectedLines.split('\n').length);
		});
	}

	return (
		<div className='flex h-full min-h-0 flex-col'>
			{!readOnly && (
				<div
					role='toolbar'
					aria-label={t('Markdown formatting')}
					className='flex shrink-0 items-center gap-1 border-b px-4 py-2'
				>
					<SourceFormattingButton label={t('Bold')} onClick={() => replaceSelection('**', '**')}>
						<Bold />
					</SourceFormattingButton>
					<SourceFormattingButton label={t('Italic')} onClick={() => replaceSelection('*', '*')}>
						<Italic />
					</SourceFormattingButton>
					<span aria-hidden='true' className='mx-1 h-5 w-px bg-border' />
					{([1, 2, 3] as const).map((level) => (
						<SourceFormattingButton
							key={level}
							label={t('Heading {0}').replace('{0}', String(level))}
							onClick={() => prefixLines(`${'#'.repeat(level)} `)}
						>
							H{level}
						</SourceFormattingButton>
					))}
					<span aria-hidden='true' className='mx-1 h-5 w-px bg-border' />
					<SourceFormattingButton label={t('Bulleted list')} onClick={() => prefixLines('- ')}>
						<List />
					</SourceFormattingButton>
					<SourceFormattingButton label={t('Numbered list')} onClick={() => prefixLines('1. ')}>
						<ListOrdered />
					</SourceFormattingButton>
				</div>
			)}
			<textarea
				ref={textareaRef}
				aria-label={t('Markdown source')}
				value={value}
				readOnly={readOnly}
				onChange={(event) => onChange(event.currentTarget.value)}
				className='min-h-0 flex-1 resize-none bg-background p-6 font-mono text-sm outline-none'
			/>
		</div>
	);
}

function SourceFormattingButton({
	label,
	onClick,
	children,
}: {
	label: string;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<Button
			type='button'
			variant='ghost'
			size='sm'
			aria-label={label}
			title={label}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
			className='min-w-8 px-2'
		>
			{children}
		</Button>
	);
}

/** 按表格坐标索引单元格的草稿修改值。 */
function cellEditKey(sheet: number, row: number, column: number): string {
	return `${sheet}:${row}:${column}`;
}

/** 将 Excel 单元格值转换为界面与指标全文共用的稳定文本。 */
function cellToText(value: unknown): string {
	return value instanceof Date ? value.toISOString() : String(value ?? '');
}

/** 把工作簿草稿序列化为按 sheet 分段的纯文本，供智能体读取。 */
function serializeWorkbookText(sheets: WorkbookSheet[]): string {
	return sheets
		.map(({ name, rows }) => {
			const content = rows.map((row) => row.map(formatCellForText).join('\t')).join('\n');
			return `## ${name}\n\n${content}`;
		})
		.join('\n\n');
}

function formatCellForText(value: unknown): string {
	return cellToText(value).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\r?\n/g, '\\n');
}

function applyCellEdits(sheets: WorkbookSheet[], edits: Map<string, string>): WorkbookSheet[] {
	const next = sheets.map(({ name, rows }) => ({ name, rows: rows.map((row) => [...row]) }));
	for (const [key, value] of edits) {
		const [sheetIndex, rowIndex, columnIndex] = key.split(':').map(Number);
		const sheet = next[sheetIndex];
		if (!sheet || rowIndex === undefined || columnIndex === undefined) {
			continue;
		}
		while (sheet.rows.length <= rowIndex) {
			sheet.rows.push([]);
		}
		while (sheet.rows[rowIndex]!.length <= columnIndex) {
			sheet.rows[rowIndex]!.push(null);
		}
		sheet.rows[rowIndex]![columnIndex] = value;
	}
	return next;
}

/** 保留工作簿其余文件，只在原始 sheet XML 中替换用户编辑过的单元格值。 */
async function patchWorkbookCells(bytes: Uint8Array, edits: Map<string, string>): Promise<Uint8Array> {
	const zip = await JSZip.loadAsync(bytes);
	const { workbookXml, sheetPaths } = await getWorksheetPaths(zip);
	const parsedSheets = new Map<number, XMLDocument>();
	for (const [key, value] of edits) {
		const [sheetIndex, rowIndex, columnIndex] = key.split(':').map(Number);
		const path = sheetPaths[sheetIndex];
		if (!path || rowIndex === undefined || columnIndex === undefined) {
			throw new Error('Excel 工作表坐标无效，请重新打开文件后再编辑。');
		}
		let xml = parsedSheets.get(sheetIndex);
		if (!xml) {
			const worksheet = zip.file(path);
			if (!worksheet) {
				throw new Error(`找不到工作表文件：${path}`);
			}
			xml = parseXml(await worksheet.async('string'));
			parsedSheets.set(sheetIndex, xml);
		}
		setWorksheetCell(xml, rowIndex + 1, columnIndex + 1, value);
	}
	if ([...edits.values()].some((value) => value.startsWith('='))) {
		const calculationProperties = Array.from(workbookXml.getElementsByTagNameNS('*', 'calcPr'))[0];
		const calcPr = calculationProperties ?? workbookXml.createElementNS(XMLNS_SPREADSHEET, 'calcPr');
		calcPr.setAttribute('calcMode', 'auto');
		calcPr.setAttribute('fullCalcOnLoad', '1');
		calcPr.setAttribute('forceFullCalc', '1');
		if (!calculationProperties) {
			insertBeforeExtensionList(workbookXml.documentElement, calcPr);
		}
		zip.file('xl/workbook.xml', new XMLSerializer().serializeToString(workbookXml));
	}
	for (const [sheetIndex, xml] of parsedSheets) {
		const path = sheetPaths[sheetIndex]!;
		zip.file(path, new XMLSerializer().serializeToString(xml));
	}
	return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

async function readWorkbookFormulas(bytes: Uint8Array): Promise<Map<string, string>> {
	const zip = await JSZip.loadAsync(bytes);
	const { sheetPaths } = await getWorksheetPaths(zip);
	const formulas = new Map<string, string>();
	for (const [sheetIndex, path] of sheetPaths.entries()) {
		if (!path) {
			continue;
		}
		const worksheet = zip.file(path);
		if (!worksheet) {
			continue;
		}
		const xml = parseXml(await worksheet.async('string'));
		for (const cell of Array.from(xml.getElementsByTagNameNS('*', 'c'))) {
			const formula = Array.from(cell.children).find((child) => localName(child) === 'f');
			const reference = parseCellReference(cell.getAttribute('r') ?? '');
			if (formula && reference) {
				formulas.set(
					cellEditKey(sheetIndex, reference.row - 1, reference.column - 1),
					formula.textContent ?? '',
				);
			}
		}
	}
	return formulas;
}

async function getWorksheetPaths(
	zip: JSZip,
): Promise<{ workbookXml: XMLDocument; sheetPaths: Array<string | undefined> }> {
	const workbookFile = zip.file('xl/workbook.xml');
	const relationshipsFile = zip.file('xl/_rels/workbook.xml.rels');
	if (!workbookFile || !relationshipsFile) {
		throw new Error('无法识别 Excel 工作簿结构。');
	}
	const workbookXml = parseXml(await workbookFile.async('string'));
	const relationshipsXml = parseXml(await relationshipsFile.async('string'));
	const relationshipTargets = new Map<string, string>();
	for (const relationship of Array.from(relationshipsXml.getElementsByTagNameNS('*', 'Relationship'))) {
		const id = relationship.getAttribute('Id');
		const target = relationship.getAttribute('Target');
		if (id && target) {
			relationshipTargets.set(id, resolveWorkbookTarget(target));
		}
	}
	const sheetPaths = Array.from(workbookXml.getElementsByTagNameNS('*', 'sheet')).map((element) => {
		const id = element.getAttributeNS(XMLNS_RELATIONSHIPS, 'id') ?? element.getAttribute('r:id');
		return id ? relationshipTargets.get(id) : undefined;
	});
	return { workbookXml, sheetPaths };
}

function parseXml(xml: string): XMLDocument {
	const documentXml = new DOMParser().parseFromString(xml, 'application/xml');
	if (documentXml.getElementsByTagName('parsererror').length > 0) {
		throw new Error('Excel 工作簿 XML 格式无效。');
	}
	return documentXml;
}

function resolveWorkbookTarget(target: string): string {
	const segments = (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/');
	const resolved: string[] = [];
	for (const segment of segments) {
		if (!segment || segment === '.') {
			continue;
		}
		if (segment === '..') {
			resolved.pop();
		} else {
			resolved.push(segment);
		}
	}
	return resolved.join('/');
}

function setWorksheetCell(documentXml: XMLDocument, rowNumber: number, columnNumber: number, value: string): void {
	const sheetData = Array.from(documentXml.getElementsByTagNameNS('*', 'sheetData'))[0];
	if (!sheetData) {
		throw new Error('Excel 工作表缺少单元格区域。');
	}
	const cellReference = `${columnLabel(columnNumber - 1)}${rowNumber}`;
	let row = Array.from(sheetData.children).find(
		(element) => localName(element) === 'row' && Number(element.getAttribute('r')) === rowNumber,
	);
	if (!row) {
		row = documentXml.createElementNS(XMLNS_SPREADSHEET, 'row');
		row.setAttribute('r', String(rowNumber));
		const nextRow = Array.from(sheetData.children).find(
			(element) => localName(element) === 'row' && Number(element.getAttribute('r')) > rowNumber,
		);
		sheetData.insertBefore(row, nextRow ?? null);
	}
	let cell = Array.from(row.children).find(
		(element) => localName(element) === 'c' && element.getAttribute('r') === cellReference,
	);
	if (!cell) {
		cell = documentXml.createElementNS(XMLNS_SPREADSHEET, 'c');
		cell.setAttribute('r', cellReference);
		const nextCell = Array.from(row.children).find(
			(element) =>
				localName(element) === 'c' && columnNumberFromReference(element.getAttribute('r') ?? '') > columnNumber,
		);
		row.insertBefore(cell, nextCell ?? null);
	}
	for (const child of Array.from(cell.children)) {
		if (['f', 'v', 'is'].includes(localName(child))) {
			cell.removeChild(child);
		}
	}
	if (value.startsWith('=')) {
		cell.removeAttribute('t');
		const formula = documentXml.createElementNS(XMLNS_SPREADSHEET, 'f');
		formula.textContent = value.slice(1);
		insertBeforeExtensionList(cell, formula);
		const cachedValue = documentXml.createElementNS(XMLNS_SPREADSHEET, 'v');
		insertBeforeExtensionList(cell, cachedValue);
	} else if (value.trim() && isSpreadsheetNumber(value)) {
		cell.removeAttribute('t');
		const numeric = documentXml.createElementNS(XMLNS_SPREADSHEET, 'v');
		numeric.textContent = String(Number(value));
		insertBeforeExtensionList(cell, numeric);
	} else if (value === 'TRUE' || value === 'FALSE') {
		cell.setAttribute('t', 'b');
		const booleanValue = documentXml.createElementNS(XMLNS_SPREADSHEET, 'v');
		booleanValue.textContent = value === 'TRUE' ? '1' : '0';
		insertBeforeExtensionList(cell, booleanValue);
	} else if (value.length > 0) {
		cell.setAttribute('t', 'inlineStr');
		const inlineString = documentXml.createElementNS(XMLNS_SPREADSHEET, 'is');
		const text = documentXml.createElementNS(XMLNS_SPREADSHEET, 't');
		text.textContent = value;
		if (/^\s|\s$/.test(value)) {
			text.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
		}
		inlineString.appendChild(text);
		insertBeforeExtensionList(cell, inlineString);
	} else {
		cell.setAttribute('t', 'str');
		const emptyValue = documentXml.createElementNS(XMLNS_SPREADSHEET, 'v');
		insertBeforeExtensionList(cell, emptyValue);
	}
	updateWorksheetDimension(documentXml, rowNumber, columnNumber);
}

function insertBeforeExtensionList(cell: Element, value: Element): void {
	const extensionList = Array.from(cell.children).find((element) => localName(element) === 'extLst');
	cell.insertBefore(value, extensionList ?? null);
}

function updateWorksheetDimension(documentXml: XMLDocument, rowNumber: number, columnNumber: number): void {
	const dimension = Array.from(documentXml.getElementsByTagNameNS('*', 'dimension'))[0];
	if (!dimension) {
		return;
	}
	const reference = dimension.getAttribute('ref');
	const bounds = reference?.split(':').map(parseCellReference);
	if (!bounds?.length || bounds.some((item) => !item)) {
		dimension.setAttribute('ref', `A1:${columnLabel(columnNumber - 1)}${rowNumber}`);
		return;
	}
	const first = bounds[0]!;
	const last = bounds[1] ?? first;
	const minRow = Math.min(first.row, rowNumber);
	const minColumn = Math.min(first.column, columnNumber);
	const maxRow = Math.max(last.row, rowNumber);
	const maxColumn = Math.max(last.column, columnNumber);
	const start = `${columnLabel(minColumn - 1)}${minRow}`;
	const end = `${columnLabel(maxColumn - 1)}${maxRow}`;
	dimension.setAttribute('ref', start === end ? start : `${start}:${end}`);
}

function parseCellReference(reference: string): { row: number; column: number } | null {
	const match = reference.replaceAll('$', '').match(/^([A-Z]+)(\d+)$/i);
	return match ? { column: columnNumberFromReference(match[1]!), row: Number(match[2]) } : null;
}

function columnNumberFromReference(reference: string): number {
	const letters = reference.replace(/\d/g, '').replaceAll('$', '').toUpperCase();
	let column = 0;
	for (const letter of letters) {
		column = column * 26 + letter.charCodeAt(0) - 64;
	}
	return column;
}

function isSpreadsheetNumber(value: string): boolean {
	return /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value));
}

function localName(element: Element): string {
	return element.localName || element.nodeName.split(':').pop() || element.nodeName;
}

function columnLabel(index: number): string {
	let current = index + 1;
	let label = '';
	while (current > 0) {
		const remainder = (current - 1) % 26;
		label = String.fromCharCode(65 + remainder) + label;
		current = Math.floor((current - 1) / 26);
	}
	return label;
}

function base64ToBytes(value: string): Uint8Array {
	const decoded = atob(value);
	const bytes = new Uint8Array(decoded.length);
	for (let index = 0; index < decoded.length; index += 1) {
		bytes[index] = decoded.charCodeAt(index);
	}
	return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
	const chunks: string[] = [];
	for (let index = 0; index < bytes.length; index += 0x8000) {
		chunks.push(String.fromCharCode(...bytes.subarray(index, index + 0x8000)));
	}
	return btoa(chunks.join(''));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function downloadBytes(bytes: Uint8Array, fileName: string, mimeType: string): void {
	const url = URL.createObjectURL(new Blob([toArrayBuffer(bytes)], { type: mimeType }));
	const link = document.createElement('a');
	link.href = url;
	link.download = fileName;
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
