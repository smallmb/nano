export interface TimeAgo {
	value: number;
	unit: 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';
	humanReadable: string;
}

export function getTimeAgo(timestamp: number, locale = getDocumentLocale()): TimeAgo {
	const now = Date.now();
	const diff = now - timestamp;

	const seconds = Math.floor(diff / 1000);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);
	const weeks = Math.floor(days / 7);
	const months = Math.floor(days / 30);
	const years = Math.floor(days / 365);

	if (years > 0) {
		return { value: years, unit: 'year', humanReadable: formatTimeAgo(years, 'year', locale) };
	}
	if (months > 0) {
		return { value: months, unit: 'month', humanReadable: formatTimeAgo(months, 'month', locale) };
	}
	if (weeks > 0) {
		return { value: weeks, unit: 'week', humanReadable: formatTimeAgo(weeks, 'week', locale) };
	}
	if (days > 0) {
		return { value: days, unit: 'day', humanReadable: formatTimeAgo(days, 'day', locale) };
	}
	if (hours > 0) {
		return { value: hours, unit: 'hour', humanReadable: formatTimeAgo(hours, 'hour', locale) };
	}
	if (minutes > 0) {
		return { value: minutes, unit: 'minute', humanReadable: formatTimeAgo(minutes, 'minute', locale) };
	}
	return { value: seconds, unit: 'second', humanReadable: locale.startsWith('zh') ? '刚刚' : 'Just now' };
}

/** 按当前页面语言生成相对时间；中文界面显示完整单位，其他语言保留简短英文格式。 */
function formatTimeAgo(value: number, unit: TimeAgo['unit'], locale: string): string {
	if (locale.startsWith('zh')) {
		const unitLabel: Record<TimeAgo['unit'], string> = {
			second: '秒',
			minute: '分钟',
			hour: '小时',
			day: '天',
			week: '周',
			month: '个月',
			year: '年',
		};
		return `${value} ${unitLabel[unit]}前`;
	}

	const shortUnit: Record<TimeAgo['unit'], string> = {
		second: 's',
		minute: 'm',
		hour: 'h',
		day: 'd',
		week: 'w',
		month: 'mo',
		year: 'y',
	};
	return `${value}${shortUnit[unit]} ago`;
}

function getDocumentLocale(): string {
	if (typeof window !== 'undefined') {
		try {
			const savedLocale = window.localStorage.getItem('nao-interface-language');
			if (savedLocale === 'en-US' || savedLocale === 'zh-CN') {
				return savedLocale;
			}
		} catch {
			// 浏览器不允许读取本地偏好时，继续使用页面语言。
		}
	}
	return typeof document === 'undefined' ? 'zh-CN' : document.documentElement.lang || 'zh-CN';
}

export function formatRelativeDate(date: Date, locale: string = getDocumentLocale()): string {
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffDays = Math.floor(diffMs / 86_400_000);
	const isChinese = locale.startsWith('zh');

	if (diffDays === 0) {
		return isChinese ? '今天' : 'Today';
	}
	if (diffDays === 1) {
		return isChinese ? '昨天' : 'Yesterday';
	}
	if (diffDays < 7) {
		return isChinese ? `${diffDays} 天前` : `${diffDays}d ago`;
	}
	if (diffDays < 30) {
		return isChinese ? `${Math.floor(diffDays / 7)} 周前` : `${Math.floor(diffDays / 7)}w ago`;
	}

	return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}
