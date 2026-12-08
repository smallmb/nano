import { useEffect, useReducer } from 'react';
import type { TimeAgo } from '@/lib/time-ago';
import { getTimeAgo } from '@/lib/time-ago';
import { useLocale } from '@/contexts/locale.provider';

/** 计算时间戳距离当前的时长，并按时间单位定时刷新显示。 */
export const useTimeAgo = (timestamp: number): TimeAgo => {
	const { locale } = useLocale();
	const [, refresh] = useReducer((value: number) => value + 1, 0);
	const timeAgo = getTimeAgo(timestamp, locale);

	useEffect(() => {
		let intervalTime = 0;

		if (timeAgo.unit === 'second' || timeAgo.unit === 'minute') {
			intervalTime = 1000 * 60;
		} else if (timeAgo.unit === 'hour') {
			intervalTime = 1000 * 60 * 60;
		} else if (timeAgo.unit === 'day') {
			intervalTime = 1000 * 60 * 60 * 24;
		}
		// 超过一周的对话无需继续定时刷新。

		if (intervalTime > 0) {
			const timeout = setTimeout(() => {
				refresh();
			}, intervalTime);
			return () => clearTimeout(timeout);
		}
	}, [timeAgo.unit, timestamp]);

	return timeAgo;
};
