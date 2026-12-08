import { useLocale } from '@/contexts/locale.provider';
import { Loader2Icon } from 'lucide-react';

import { cn } from '@/lib/utils';

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
	const { t: translateVisible } = useLocale();
	return (
		<Loader2Icon
			role='status'
			aria-label={translateVisible('Loading')}
			className={cn('size-4 animate-spin opacity-50', className)}
			{...props}
		/>
	);
}

export { Spinner };
