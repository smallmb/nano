import { useLocale } from '@/contexts/locale.provider';
import { useEffect, useRef } from 'react';
import { OnboardingStatusLine } from './onboarding-status-line';
import type { ToolCallComponentProps } from '..';

import { useAgentContext } from '@/contexts/agent.provider';
import { useStartNewOnboarding } from '@/contexts/onboarding/onboarding-restart';

export function RestartOnboardingToolCall({ toolPart }: ToolCallComponentProps<'restart_onboarding'>) {
	const { t: translateVisible } = useLocale();
	const { isRunning } = useAgentContext();
	const startNewOnboarding = useStartNewOnboarding();
	const hasRestarted = toolPart.state === 'output-available';
	const restartedLiveRef = useRef(!hasRestarted);

	useEffect(() => {
		if (!restartedLiveRef.current || !hasRestarted || isRunning) {
			return;
		}
		restartedLiveRef.current = false;
		startNewOnboarding().catch(console.error);
	}, [hasRestarted, isRunning, startNewOnboarding]);

	if (toolPart.errorText) {
		return (
			<OnboardingStatusLine
				tone='error'
				label={translateVisible('Could not restart the onboarding')}
				detail={toolPart.errorText}
			/>
		);
	}
	return hasRestarted ? (
		<OnboardingStatusLine tone='restarted' label={translateVisible('Onboarding restarted in a new conversation')} />
	) : (
		<OnboardingStatusLine tone='running' label={translateVisible('Restarting the onboarding')} />
	);
}
