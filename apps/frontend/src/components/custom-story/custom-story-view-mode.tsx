import { Code, Eye, Save, SquareMousePointer } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import type { IconSegmentedToggleOption } from '@/components/ui/icon-segmented-toggle';
import { Button } from '@/components/ui/button';
import { IconSegmentedToggle } from '@/components/ui/icon-segmented-toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatLocaleText, useLocale } from '@/contexts/locale.provider';
import { cn } from '@/lib/utils';

export type CustomStoryViewMode = 'app' | 'files';

export interface CustomStoryUnsavedFiles {
	count: number;
	onSave: () => void;
	onDiscard: () => void;
	isSaving?: boolean;
	canSave?: boolean;
	saveError?: string | null;
}

export interface CustomStoryViewModeControls {
	viewMode: CustomStoryViewMode;
	onViewModeChange: (mode: CustomStoryViewMode) => void;
	elementSelection?: CustomStoryElementSelection;
	unsavedFiles?: CustomStoryUnsavedFiles;
}

export interface CustomStoryElementSelection {
	isSelecting: boolean;
	onSelectingChange: (isSelecting: boolean) => void;
	/** 选择功能不可用时仍保留标题栏按钮，避免相邻图标位置变化。 */
	disabled?: boolean;
}

const VIEW_MODES: readonly IconSegmentedToggleOption<CustomStoryViewMode>[] = [
	{ value: 'app', label: 'App', icon: Eye },
	{ value: 'files', label: 'Files', icon: Code },
];

export function isCustomStoryViewMode(mode: string): mode is CustomStoryViewMode {
	return VIEW_MODES.some((entry) => entry.value === mode);
}

export function CustomStoryViewModeToggle({ viewMode, onViewModeChange }: CustomStoryViewModeControls) {
	return <IconSegmentedToggle options={VIEW_MODES} value={viewMode} onValueChange={onViewModeChange} />;
}

export function CustomStoryUnsavedFilesBar({ unsavedFiles }: { unsavedFiles: CustomStoryUnsavedFiles }) {
	const { t } = useLocale();
	const { count, onSave, onDiscard, isSaving = false, canSave = true, saveError } = unsavedFiles;
	const unsavedCountLabel = count === 1 ? t('1 unsaved file') : formatLocaleText(t, '{0} unsaved files', [count]);
	return (
		<div className='flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2 md:px-6'>
			{saveError ? (
				<span className='text-xs text-destructive'>{t(saveError)}</span>
			) : (
				<span className='text-xs text-muted-foreground'>{unsavedCountLabel}</span>
			)}
			<div className='flex items-center gap-2'>
				<Button variant='outline' size='sm' onClick={onDiscard} disabled={isSaving}>
					{t('Discard')}
				</Button>
				<Button
					variant='primary-gradient'
					size='sm'
					onClick={onSave}
					disabled={!canSave || count === 0 || isSaving}
					isLoading={isSaving}
					className='gap-1.5'
				>
					<Save className='size-3' strokeWidth={2.25} />
					<span>{t('Save & publish')}</span>
				</Button>
			</div>
		</div>
	);
}

/** 仅在应用视图且故事支持针对页面元素提问时显示。 */
export function CustomStoryElementSelectionToggle({ viewMode, elementSelection }: CustomStoryViewModeControls) {
	if (!elementSelection || viewMode !== 'app') {
		return null;
	}
	return <ElementSelectionToggle {...elementSelection} />;
}

export function ElementSelectionToggle({
	isSelecting,
	onSelectingChange,
	disabled = false,
}: CustomStoryElementSelection) {
	const { t } = useLocale();
	const label = t(isSelecting ? 'Stop selecting elements' : 'Select an element to ask about');
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					variant='ghost'
					size='icon-sm'
					className={cn('hover:rounded-full', isSelecting && 'rounded-full bg-accent text-primary')}
					onClick={() => onSelectingChange(!isSelecting)}
					disabled={disabled}
					aria-label={label}
					aria-pressed={isSelecting}
				>
					<SquareMousePointer className='size-3.5' strokeWidth={2.25} />
				</Button>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

interface CustomStoryViewLayersProps {
	viewMode: CustomStoryViewMode;
	app: ReactNode;
	files: ReactNode;
}

export function CustomStoryViewLayers({ viewMode, app, files }: CustomStoryViewLayersProps) {
	const [hasOpenedFiles, setHasOpenedFiles] = useState(viewMode === 'files');
	if (viewMode === 'files' && !hasOpenedFiles) {
		setHasOpenedFiles(true);
	}
	return (
		<div className='relative min-h-0 flex-1'>
			<div
				className={cn('absolute inset-0 flex flex-col', viewMode === 'files' && 'invisible')}
				aria-hidden={viewMode === 'files'}
			>
				{app}
			</div>
			{hasOpenedFiles && (
				<div
					className={cn('absolute inset-0 bg-background', viewMode !== 'files' && 'invisible')}
					aria-hidden={viewMode !== 'files'}
				>
					{files}
				</div>
			)}
		</div>
	);
}
