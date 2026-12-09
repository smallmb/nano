import type { Editor } from '@tiptap/core';
import { Extension } from '@tiptap/core';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, List, ListOrdered } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { MarkdownOutline } from '@/components/settings/markdown-outline';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/contexts/locale.provider';
import { useMarkdownLinesReveal } from '@/hooks/use-markdown-lines-reveal';
import { usePreviewHighlights } from '@/hooks/use-preview-highlights';
import type { MarkdownLayout, MarkdownToken } from '@/lib/markdown-blocks';
import { containsTokenType, getMarkdownLayout, writeMarkdownBlocks } from '@/lib/markdown-blocks';
import { cn } from '@/lib/utils';

/** Blocks the editor turns back into the same Markdown; other blocks (HTML, link definitions, …) would be lost. */
const EDITABLE_BLOCK_TYPES = new Set(['heading', 'paragraph', 'list', 'blockquote', 'code', 'hr', 'table']);

interface MarkdownSource {
	markdown: string;
	layout: MarkdownLayout;
	canonicals: string[];
}

interface MarkdownFileEditorProps {
	value: string;
	/** The lines of the file before `value`, like its frontmatter. */
	lineOffset?: number;
	filePath: string;
	searchQuery: string;
	onChange: (markdown: string) => void;
	onSave: () => void;
	/** Shown instead of the editor when the file holds Markdown the editor could not write back. */
	fallback: ReactNode;
	fallbackHint?: string;
	/** Shown above the content and scrolling with it, like the properties of the file. */
	header?: ReactNode;
	/** 是否显示文档编辑工具栏。 */
	showToolbar?: boolean;
	/** 是否允许修改文档内容。 */
	editable?: boolean;
}

/**
 * Edits a Markdown file as it renders. Only the blocks the user changes are rewritten, so the rest of the file keeps
 * the exact Markdown it was written with.
 */
export function MarkdownFileEditor({
	value,
	lineOffset = 0,
	filePath,
	searchQuery,
	onChange,
	onSave,
	fallback,
	fallbackHint = SOURCE_VIEW_FALLBACK_HINT,
	header,
	showToolbar = false,
	editable = true,
}: MarkdownFileEditorProps) {
	const { t } = useLocale();
	const containerRef = useRef<HTMLDivElement>(null);
	const onChangeRef = useLatestRef(onChange);
	const onSaveRef = useLatestRef(onSave);
	const sourceRef = useRef<MarkdownSource | null>(null);
	const editorMarkdownRef = useRef<string | null>(null);
	const [isEditable, setIsEditable] = useState(true);
	const extensions = useMemo(() => createMarkdownExtensions(onSaveRef), [onSaveRef]);

	const adoptSource = useCallback((editor: Editor, markdown: string) => {
		const source = readMarkdownSource(editor, markdown);
		sourceRef.current = source;
		editorMarkdownRef.current = markdown;
		setIsEditable(source !== null);
	}, []);

	const editor = useEditor({
		extensions,
		content: value,
		contentType: 'markdown',
		editable,
		onCreate: ({ editor: createdEditor }) => adoptSource(createdEditor, value),
		onUpdate: ({ editor: updatedEditor }) => {
			const source = sourceRef.current;
			if (!source) {
				return;
			}
			const markdown = writeMarkdownBlocks(
				source.layout,
				source.canonicals,
				serializeTopLevelBlocks(updatedEditor),
			);
			editorMarkdownRef.current = markdown;
			onChangeRef.current(markdown);
		},
	});
	useEffect(() => {
		editor?.setEditable(editable);
	}, [editable, editor]);

	useEffect(() => {
		if (!editor || value === editorMarkdownRef.current) {
			return;
		}
		editor.commands.setContent(value, { emitUpdate: false, contentType: 'markdown' });
		adoptSource(editor, value);
	}, [adoptSource, editor, value]);

	usePreviewHighlights({ containerRef, content: value, filePath, searchQuery });
	const findBlocksRoot = useCallback(
		() => (editor ? containerRef.current?.querySelector('.ProseMirror') : null) ?? null,
		[editor],
	);
	const linesHighlight = useMarkdownLinesReveal({
		filePath,
		markdown: value,
		lineOffset,
		containerRef,
		findBlocksRoot,
	});

	if (!isEditable) {
		return (
			<div className='flex h-full min-h-0 flex-col'>
				<p className='shrink-0 border-b px-4 py-1.5 text-xs text-muted-foreground'>{t(fallbackHint)}</p>
				<div className='min-h-0 flex-1'>{fallback}</div>
			</div>
		);
	}

	return (
		<section aria-label={t('Markdown preview')} className='relative flex h-full min-h-0 flex-col'>
			{showToolbar && editable && editor && (
				<div
					role='toolbar'
					aria-label={t('Markdown formatting')}
					className='flex shrink-0 items-center gap-1 border-b px-4 py-2'
				>
					<FormattingButton
						label={t('Bold')}
						active={editor.isActive('bold')}
						onClick={() => editor.chain().focus().toggleBold().run()}
					>
						<Bold />
					</FormattingButton>
					<FormattingButton
						label={t('Italic')}
						active={editor.isActive('italic')}
						onClick={() => editor.chain().focus().toggleItalic().run()}
					>
						<Italic />
					</FormattingButton>
					<span aria-hidden='true' className='mx-1 h-5 w-px bg-border' />
					{([1, 2, 3] as const).map((level) => (
						<FormattingButton
							key={level}
							label={t('Heading {0}').replace('{0}', String(level))}
							active={editor.isActive('heading', { level })}
							onClick={() => editor.chain().focus().toggleHeading({ level }).run()}
						>
							H{level}
						</FormattingButton>
					))}
					<span aria-hidden='true' className='mx-1 h-5 w-px bg-border' />
					<FormattingButton
						label={t('Bulleted list')}
						active={editor.isActive('bulletList')}
						onClick={() => editor.chain().focus().toggleBulletList().run()}
					>
						<List />
					</FormattingButton>
					<FormattingButton
						label={t('Numbered list')}
						active={editor.isActive('orderedList')}
						onClick={() => editor.chain().focus().toggleOrderedList().run()}
					>
						<ListOrdered />
					</FormattingButton>
				</div>
			)}
			<MarkdownOutline editor={editor} scrollContainerRef={containerRef} />
			<div ref={containerRef} className='relative min-h-0 flex-1 overflow-auto'>
				{linesHighlight}
				{header && <div className='mx-auto max-w-3xl px-8 pt-6'>{header}</div>}
				<EditorContent
					editor={editor}
					aria-label={t('Markdown editor')}
					className={cn('markdown-file-editor mx-auto max-w-3xl px-8 py-6', header && 'pt-2')}
				/>
			</div>
		</section>
	);
}

function FormattingButton({
	label,
	active,
	onClick,
	children,
}: {
	label: string;
	active: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<Button
			type='button'
			variant={active ? 'secondary' : 'ghost'}
			size='sm'
			aria-label={label}
			aria-pressed={active}
			title={label}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
			className='min-w-8 px-2'
		>
			{children}
		</Button>
	);
}

const SOURCE_VIEW_FALLBACK_HINT =
	'This file uses Markdown the visual editor cannot keep, like HTML or link definitions. Edit it in Source.';

function createMarkdownExtensions(onSaveRef: RefObject<() => void>) {
	return [
		StarterKit.configure({ link: { openOnClick: false } }),
		TableKit,
		Markdown.configure({ markedOptions: { gfm: true } }),
		Extension.create({
			name: 'saveShortcut',
			addKeyboardShortcuts: () => ({
				'Mod-s': () => {
					onSaveRef.current();
					return true;
				},
			}),
		}),
	];
}

/** The source as blocks, with each block as the editor writes it, or null when a block would not survive editing. */
function readMarkdownSource(editor: Editor, markdown: string): MarkdownSource | null {
	const markdownManager = editor.markdown;
	if (!markdownManager) {
		return null;
	}
	const tokens = markdownManager.instance.lexer(markdown) as MarkdownToken[];
	const layout = getMarkdownLayout(tokens);
	const canonicals = serializeTopLevelBlocks(editor);
	const isEditable =
		layout.blocks.every((block) => EDITABLE_BLOCK_TYPES.has(block.type)) &&
		!containsTokenType(tokens, 'html') &&
		canonicals.length === layout.blocks.length;
	return isEditable ? { markdown, layout, canonicals } : null;
}

const serializedBlocks = new WeakMap<ProseMirrorNode, string>();

/** Each non-empty top-level block of the editor as Markdown; unchanged blocks are cached by node identity. */
function serializeTopLevelBlocks(editor: Editor): string[] {
	const markdownManager = editor.markdown;
	if (!markdownManager) {
		return [];
	}
	const blocks: string[] = [];
	editor.state.doc.forEach((node) => {
		let block = serializedBlocks.get(node);
		if (block === undefined) {
			block = markdownManager.serialize({ type: 'doc', content: [node.toJSON()] }).trim();
			serializedBlocks.set(node, block);
		}
		if (block) {
			blocks.push(block);
		}
	});
	return blocks;
}

function useLatestRef<Value>(value: Value): RefObject<Value> {
	const ref = useRef(value);
	ref.current = value;
	return ref;
}
