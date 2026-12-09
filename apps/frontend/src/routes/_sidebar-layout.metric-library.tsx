import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { MobileHeader } from '@/components/mobile-header';
import { MetricLibrarySection } from '@/components/settings/metric-library-section';
import { Empty } from '@/components/ui/empty';
import { SettingsCard, SettingsPageWrapper } from '@/components/ui/settings-card';
import { useLocale } from '@/contexts/locale.provider';
import { usePermissions } from '@/hooks/use-permissions';
import { trpc } from '@/main';

export const Route = createFileRoute('/_sidebar-layout/metric-library')({
	component: MetricLibraryPage,
});

function MetricLibraryPage() {
	const { t } = useLocale();
	const project = useQuery(trpc.project.getCurrent.queryOptions());
	const { isAdmin } = usePermissions();

	return (
		<div className='flex min-w-0 flex-1 flex-col overflow-hidden bg-panel'>
			<MobileHeader />
			<SettingsPageWrapper>
				<div className='flex flex-col gap-5'>
					{project.data ? (
						<MetricLibrarySection isAdmin={isAdmin} />
					) : (
						<SettingsCard>
							<Empty>
								{t('No project configured. Set NAO_DEFAULT_PROJECT_PATH environment variable.')}
							</Empty>
						</SettingsCard>
					)}
				</div>
			</SettingsPageWrapper>
		</div>
	);
}
