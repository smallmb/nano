import { LocalizedText, useLocale } from '@/contexts/locale.provider';
import { ToolCallWrapper } from './tool-call-wrapper';
import type { ToolCallComponentProps } from '.';
import { Badge } from '@/components/ui/badge';
import { useToolCallContext } from '@/contexts/tool-call';

interface RecommendationInsight {
	signalType: string;
	metric: string;
	count: number;
	triggerRefs?: { chatId: string; targetId?: string }[];
	snippet?: string;
}

interface RecordRecommendationInput {
	suggestedFile?: string;
	subjectKey?: string;
	title?: string;
	summary?: string;
	suggestedAction?: string;
	insights?: RecommendationInsight[];
}

export const RecordRecommendationToolCall = ({ toolPart }: ToolCallComponentProps) => {
	const { t: translateVisible } = useLocale();
	const { isSettled } = useToolCallContext();

	const input = toolPart.input as RecordRecommendationInput | undefined;
	const insights = input?.insights ?? [];

	return (
		<ToolCallWrapper
			defaultExpanded={false}
			title={
				<span>
					<LocalizedText text={translateVisible('Recommendation')} />{' '}
					<span className='text-xs font-normal truncate'>{input?.title ?? input?.subjectKey}</span>
				</span>
			}
		>
			{isSettled && input ? (
				<div className='flex flex-col gap-2 p-3 text-sm'>
					{input.summary && <p className='text-foreground/70'>{input.summary}</p>}
					{input.suggestedAction && (
						<p>
							<span className='font-medium'>
								<LocalizedText text={translateVisible('Fix:')} />
							</span>{' '}
							{input.suggestedAction}
						</p>
					)}
					{input.suggestedFile && (
						<p className='text-xs text-foreground/50'>
							<LocalizedText text={translateVisible('File: ')} />
							<code className='bg-background/50 px-1 py-0.5 rounded'>{input.suggestedFile}</code>
						</p>
					)}
					{insights.length > 0 && (
						<div className='flex flex-col gap-1'>
							{insights.map((insight, index) => (
								<div key={index} className='flex items-center gap-2 text-xs text-foreground/60'>
									<Badge variant='outline'>{insight.signalType}</Badge>
									<span className='truncate'>{insight.metric}</span>
									<span className='text-foreground/40'>×{insight.count}</span>
								</div>
							))}
						</div>
					)}
				</div>
			) : (
				<div className='p-4 text-center text-foreground/50 text-sm'>
					<LocalizedText text={translateVisible('Recording recommendation...')} />
				</div>
			)}
		</ToolCallWrapper>
	);
};
