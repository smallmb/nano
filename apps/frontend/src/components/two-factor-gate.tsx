import { LocalizedText, useLocale } from '@/contexts/locale.provider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { TwoFactorSetupDialog } from '@/components/settings/two-factor-setup-dialog';
import { Button } from '@/components/ui/button';
import { clearLastSeen } from '@/hooks/use-last-seen';
import { chatDraftStore } from '@/stores/chat-drafts';
import { signOut, useSession } from '@/lib/auth-client';
import { trpc } from '@/main';

/** Replaces the app until a member whose organization requires two-factor authentication has set it up. */
export function TwoFactorGate({ children }: { children: React.ReactNode }) {
	const { t: translateVisible } = useLocale();
	const queryClient = useQueryClient();
	const session = useSession();
	const { data: status } = useQuery(
		trpc.account.getTwoFactorStatus.queryOptions(undefined, { enabled: !!session.data }),
	);
	const [isSettingUp, setIsSettingUp] = useState(false);

	/** The setup stays open after two-factor authentication is on, as it then shows the backup codes. */
	if (!session.data || !status || (!status.setupRequired && !isSettingUp)) {
		return children;
	}

	const handleSignOut = async () => {
		queryClient.clear();
		clearLastSeen();
		chatDraftStore.clear();
		await signOut();
	};

	return (
		<div className='flex flex-1 flex-col items-center justify-center gap-4 bg-background p-6 text-center'>
			<ShieldCheck className='size-10 text-primary' />
			<h1 className='text-lg font-semibold text-foreground'>
				<LocalizedText text={translateVisible('Set up two-factor authentication')} />
			</h1>
			<p className='max-w-sm text-sm text-muted-foreground'>
				<LocalizedText
					text={translateVisible(
						'Your organization requires a second step after your password. Set it up to keep using the app.',
					)}
				/>
			</p>
			<div className='flex gap-2'>
				<Button variant='outline' className='rounded-full' onClick={handleSignOut}>
					<LocalizedText text={translateVisible('Sign out')} />
				</Button>
				<Button
					className='rounded-full'
					onClick={() => {
						setIsSettingUp(true);
					}}
				>
					<LocalizedText text={translateVisible('Set up')} />
				</Button>
			</div>
			{isSettingUp && (
				<TwoFactorSetupDialog
					emailCodesAllowed={status.emailCodesAllowed}
					onClose={() => {
						setIsSettingUp(false);
					}}
				/>
			)}
		</div>
	);
}
