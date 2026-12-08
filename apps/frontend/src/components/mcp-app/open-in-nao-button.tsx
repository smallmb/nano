import { LocalizedText, useLocale } from '@/contexts/locale.provider';
import { ExternalLink } from 'lucide-react';
import type { MouseEvent } from 'react';

import { Button } from '@/components/ui/button';

interface OpenInNaoButtonProps {
	url: string;
}

export function OpenInNaoButton({ url }: OpenInNaoButtonProps) {
	const { t: translateVisible } = useLocale();
	return (
		<Button variant='outline' size='sm' className='gap-1.5' asChild title={translateVisible('Open in nao')}>
			<a href={url} target='_blank' rel='noopener noreferrer' onClick={(e) => openLinkViaHost(e, url)}>
				<ExternalLink className='size-3.5' />
				<span className='hidden sm:inline'>
					<LocalizedText text={translateVisible('Open in nao')} />
				</span>
			</a>
		</Button>
	);
}

function openLinkViaHost(event: MouseEvent<HTMLAnchorElement>, url: string) {
	if (window.parent === window) {
		return;
	}
	event.preventDefault();
	window.parent.postMessage({ type: 'nao-open-link', url }, '*');
}
