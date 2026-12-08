import { useState } from 'react';
import { ArrowUpRight, UserRound } from 'lucide-react';
import type { SyntheticEvent } from 'react';
import type { StoryVersionChange, StoryVersionVia } from '@nao/shared/types';

import { RotateCwFadingClock } from '@/components/icons/rotate-cw-fading-clock';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useOpenStoryChat } from '@/hooks/use-open-story-chat';
import { useLocale } from '@/contexts/locale.provider';
import { useSession } from '@/lib/auth-client';
import { cn } from '@/lib/utils';

export interface StoryVersionEntry {
	createdAt: string | Date;
	change?: StoryVersionChange | null;
}

export interface StoryVersionNavProps {
	storyId?: string | null;
	currentVersion: number;
	versions: StoryVersionEntry[];
	onSelectVersion: (version: number) => void;
	/** 在故事旁边打开快速提问；未提供时，快速提问会像普通对话一样单独打开页面。 */
	onOpenQuickQuestion?: (chatId: string) => void;
}

type NumberedVersion = StoryVersionEntry & { version: number };

const VERSION_DATE_FORMAT: Intl.DateTimeFormatOptions = {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
};

const VERSION_TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

const VERSION_DAY_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

const VERSION_LABEL_CLASS_NAME = 'h-6 shrink-0 gap-1 rounded-full px-2 text-xs font-normal tabular-nums';

const VIA_LABELS: Record<StoryVersionVia, string> = {
	original_chat: 'Original chat',
	quick_question: 'Quick question',
	chat: 'Another chat',
	agent: 'nao agent',
	editor: 'Manual edit',
	mcp: 'MCP',
	copy: 'Copied',
};

export function StoryVersionNav({
	storyId,
	currentVersion,
	versions,
	onSelectVersion,
	onOpenQuickQuestion,
}: StoryVersionNavProps) {
	const { locale, t } = useLocale();
	const [isOpen, setIsOpen] = useState(false);
	const currentVersionDate = versions[currentVersion - 1]?.createdAt;

	if (versions.length === 0) {
		return null;
	}

	return (
		<DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
			<DropdownMenuTrigger asChild>
				<Button
					variant='ghost-muted'
					size='sm'
					className={cn('text-foreground', VERSION_LABEL_CLASS_NAME)}
					aria-label={t('Version history')}
					title={currentVersionDate ? formatVersionDate(currentVersionDate, locale) : undefined}
				>
					<RotateCwFadingClock className='size-3.5' strokeWidth={2.25} />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align='center' className='max-h-96 w-80 overflow-y-auto'>
				<VersionHistory
					storyId={storyId}
					currentVersion={currentVersion}
					versions={versions}
					onSelectVersion={onSelectVersion}
					onOpenQuickQuestion={onOpenQuickQuestion}
					onClose={() => setIsOpen(false)}
					locale={locale}
					t={t}
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function describeViewedVersion(
	versionDate: string | Date | null | undefined,
	currentVersion: number,
	locale = 'en-US',
): string {
	return versionDate
		? `Viewing the version from ${formatVersionDate(versionDate, locale)}`
		: `Viewing version ${currentVersion}`;
}

function VersionHistory({
	storyId,
	currentVersion,
	versions,
	onSelectVersion,
	onOpenQuickQuestion,
	onClose,
	locale,
	t,
}: StoryVersionNavProps & { onClose: () => void; locale: string; t: (text: string) => string }) {
	const { data: session } = useSession();
	const { openChat, isReady } = useOpenStoryChat(storyId ?? null);
	const numberedVersions = versions.map((entry, index) => {
		return { ...entry, version: index + 1 };
	});
	const days = groupByDay(numberedVersions.reverse(), locale, t);

	return (
		<DropdownMenuRadioGroup
			value={String(currentVersion)}
			onValueChange={(value) => onSelectVersion(Number(value))}
		>
			{days.map((day, index) => (
				<DropdownMenuGroup key={day.label}>
					<DropdownMenuLabel
						className={cn('pb-0.5 text-[11px] uppercase tracking-wide', index > 0 && 'pt-2.5')}
					>
						{day.label}
					</DropdownMenuLabel>
					{day.versions.map((entry) => (
						<VersionItem
							key={entry.version}
							entry={entry}
							viewerId={session?.user.id}
							canOpenChat={isReady || !storyId}
							locale={locale}
							t={t}
							onOpenChat={(chatId) => {
								onClose();
								if (onOpenQuickQuestion && entry.change?.via === 'quick_question') {
									onOpenQuickQuestion(chatId);
									return;
								}
								void openChat(chatId);
							}}
						/>
					))}
				</DropdownMenuGroup>
			))}
		</DropdownMenuRadioGroup>
	);
}

function VersionItem({
	entry,
	viewerId,
	canOpenChat,
	onOpenChat,
	locale,
	t,
}: {
	entry: NumberedVersion;
	viewerId: string | undefined;
	canOpenChat: boolean;
	onOpenChat: (chatId: string) => void;
	locale: string;
	t: (text: string) => string;
}) {
	const { change } = entry;
	const chat = canOpenChat ? (change?.chat ?? null) : null;

	return (
		<DropdownMenuRadioItem
			value={String(entry.version)}
			indicator='check'
			onSelect={(event) => event.preventDefault()}
			className={cn(
				'group gap-2 py-1.5 pr-8 text-xs',
				chat && 'data-[highlighted]:[&>span:first-child]:invisible',
			)}
		>
			<VersionAuthorAvatar author={change?.author ?? null} />
			<VersionDescription change={change ?? null} viewerId={viewerId} t={t} />
			<span className='flex shrink-0 tabular-nums text-muted-foreground'>
				<span className={cn(chat && 'group-data-[highlighted]:hidden')}>
					{formatVersionTime(entry.createdAt, locale)}
				</span>
				{chat && <OpenChatButton onOpen={() => onOpenChat(chat.id)} t={t} />}
			</span>
		</DropdownMenuRadioItem>
	);
}

/** 尚未记录作者的旧版本只显示其生成方式。 */
function VersionDescription({
	change,
	viewerId,
	t,
}: {
	change: StoryVersionChange | null;
	viewerId: string | undefined;
	t: (text: string) => string;
}) {
	if (!change?.author) {
		return <span className='min-w-0 flex-1 truncate font-medium'>{describeVia(change, t)}</span>;
	}
	return (
		<span className='flex min-w-0 flex-1 items-center gap-1.5'>
			<span className='shrink-0 font-medium'>{describeAuthor(change.author, viewerId, t)}</span>
			<span className='truncate text-muted-foreground'>{describeVia(change, t)}</span>
		</span>
	);
}

/** 点击按钮会让 Chrome 中的行失去焦点，因此需要阻止按钮显示前被隐藏。 */
function OpenChatButton({ onOpen, t }: { onOpen: () => void; t: (text: string) => string }) {
	const keepFromRow = (event: SyntheticEvent) => {
		event.stopPropagation();
	};
	return (
		<button
			type='button'
			className='-my-0.5 -mr-6.5 hidden items-center gap-1 whitespace-nowrap rounded-md px-1 py-0.5 text-muted-foreground hover:bg-background hover:text-foreground hover:shadow-xs group-data-[highlighted]:flex'
			onMouseDown={(event) => event.preventDefault()}
			onPointerDown={keepFromRow}
			onPointerUp={keepFromRow}
			onKeyDown={keepFromRow}
			onClick={(event) => {
				event.stopPropagation();
				onOpen();
			}}
		>
			<span>{t('Open chat')}</span>
			<ArrowUpRight className='size-3.5 text-current' />
		</button>
	);
}

function VersionAuthorAvatar({ author }: { author: StoryVersionChange['author'] }) {
	if (!author) {
		return (
			<span className='flex size-4 shrink-0 items-center justify-center rounded-full bg-muted'>
				<UserRound className='size-2.5' />
			</span>
		);
	}
	return <Avatar username={author.name} size='sm' className='size-4 shrink-0 text-[8px]' />;
}

function describeAuthor(
	author: { id: string; name: string },
	viewerId: string | undefined,
	t: (text: string) => string,
): string {
	return author.id === viewerId ? t('You') : author.name;
}

function describeVia(change: StoryVersionChange | null, t: (text: string) => string): string {
	const label = VIA_LABELS[change?.via ?? 'agent'];
	return change?.chat?.title || t(label);
}

function groupByDay(
	versions: NumberedVersion[],
	locale: string,
	t: (text: string) => string,
): { label: string; versions: NumberedVersion[] }[] {
	const days: { label: string; versions: NumberedVersion[] }[] = [];
	for (const entry of versions) {
		const label = formatVersionDay(entry.createdAt, locale, t);
		const day = days.at(-1);
		if (day?.label === label) {
			day.versions.push(entry);
		} else {
			days.push({ label, versions: [entry] });
		}
	}
	return days;
}

function formatVersionDay(date: string | Date, locale: string, t: (text: string) => string): string {
	const versionDate = new Date(date);
	const today = new Date();
	const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
	if (versionDate.toDateString() === today.toDateString()) {
		return t('Today');
	}
	if (versionDate.toDateString() === yesterday.toDateString()) {
		return t('Yesterday');
	}
	const isThisYear = versionDate.getFullYear() === today.getFullYear();
	return versionDate.toLocaleDateString(locale, {
		...VERSION_DAY_FORMAT,
		...(!isThisYear && { year: 'numeric' }),
	});
}

function formatVersionTime(date: string | Date, locale: string): string {
	return new Date(date).toLocaleTimeString(locale, VERSION_TIME_FORMAT);
}

function formatVersionDate(date: string | Date, locale: string): string {
	return new Date(date).toLocaleString(locale, VERSION_DATE_FORMAT);
}
