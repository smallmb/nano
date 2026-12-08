import { LocalizedText, useLocale } from '@/contexts/locale.provider';
import NaoLogoAnimated from '@/components/icons/nao-logo-animated';

export function StoryContentLoading() {
	const { t: translateVisible } = useLocale();
	return (
		<div className='flex flex-1 h-full items-center justify-center p-6 text-muted-foreground'>
			<div className='flex items-baseline justify-center gap-6'>
				<NaoLogoAnimated height={16} width={28} durationSeconds={2.2} title='' />
				<span className='font-medium text-foreground'>
					<LocalizedText text={translateVisible('Loading story content...')} />
				</span>
			</div>
		</div>
	);
}
