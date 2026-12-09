import { parseDelimitedText } from '@/lib/delimited-text';

export type ImportedMetric = {
	name: string;
	aliases: string[];
	description: string;
	formula: string;
	dimensions: string[];
	filters: string[];
	unit: string | null;
	grain: string | null;
	sqlExpression: string | null;
	examples: string | null;
};

export type MetricImportSource = 'xlsx' | 'csv' | 'markdown' | 'text';
export type PreservedMetricDocumentSource = 'xlsx' | 'markdown';

export type PreservedMetricDocument = {
	sourceType: PreservedMetricDocumentSource;
	mimeType: string;
	originalContent: string;
	extractedText: string;
};

const FIELD_NAMES: Record<keyof ImportedMetric, string[]> = {
	name: ['name', 'metric', 'metric name', 'business metric', 'indicator', '指标', '指标名称', '指标名', '名称'],
	aliases: ['aliases', 'alias', '别名', '同义词', '关键词'],
	description: ['description', 'definition', '定义', '描述', '说明', '指标说明', '指标口径', '口径'],
	formula: ['formula', 'calculation', '计算公式', '计算方法', '计算逻辑', '指标公式', '公式', '计算口径'],
	dimensions: ['dimensions', 'dimension', '维度', '分析维度', '统计维度', '常用维度'],
	filters: ['filters', 'filter', '条件', '过滤条件', '筛选条件', '统计条件', '统计范围'],
	unit: ['unit', '单位'],
	grain: ['grain', 'granularity', '粒度', '统计粒度', '统计周期'],
	sqlExpression: ['sql', 'sql_expression', 'sql表达式', 'sql公式', '实现sql'],
	examples: ['examples', 'example', '示例', '例子'],
};

const FIELD_LABELS: Record<string, keyof ImportedMetric> = Object.fromEntries(
	Object.entries(FIELD_NAMES).flatMap(([field, aliases]) => aliases.map((alias) => [normalizeHeader(alias), field])),
) as Record<string, keyof ImportedMetric>;

/** 读取 Excel、CSV、Markdown 和文本文件，并转换为统一的指标结构。 */
export async function parseMetricImportFile(
	file: File,
): Promise<{ sourceType: MetricImportSource; metrics: ImportedMetric[] }> {
	if (file.size > 10 * 1024 * 1024) {
		throw new Error('单个文件不能超过 10 MB。');
	}
	const extension = file.name.split('.').pop()?.toLocaleLowerCase() ?? '';
	if (extension === 'xlsx') {
		const { default: readXlsxFile } = await import('read-excel-file/browser');
		const sheets = await readXlsxFile(file);
		return { sourceType: 'xlsx', metrics: sheets.flatMap(({ data }) => parseRows(data, file.name, true)) };
	}
	if (extension === 'csv') {
		return { sourceType: 'csv', metrics: parseRows(parseDelimitedText(await file.text()), file.name) };
	}
	if (extension === 'md' || extension === 'markdown') {
		return { sourceType: 'markdown', metrics: parseMarkdown(await file.text(), file.name) };
	}
	if (extension === 'txt' || extension === 'text') {
		return { sourceType: 'text', metrics: parsePlainText(await file.text(), file.name) };
	}
	throw new Error('支持的文件格式为 .xlsx、.csv、.md 和 .txt。');
}

/** 保留原文件字节，并提取完整文本供指标库工具分段交给智能体读取。 */
export async function preserveMetricDocument(file: File): Promise<PreservedMetricDocument> {
	if (file.size > 10 * 1024 * 1024) {
		throw new Error('单个文件不能超过 10 MB。');
	}
	const extension = file.name.split('.').pop()?.toLocaleLowerCase() ?? '';
	let sourceType: PreservedMetricDocumentSource;
	let extractedText: string;
	let fallbackMimeType: string;
	if (extension === 'xlsx') {
		const { default: readXlsxFile } = await import('read-excel-file/browser');
		const sheets = await readXlsxFile(file);
		if (!sheets.some(({ data }) => data.some((row) => row.some((cell) => cell !== null && cell !== '')))) {
			throw new Error('Excel 文件中没有可读取的单元格内容。');
		}
		extractedText = sheets
			.map(({ sheet, data }) => {
				const rows = data.map((row) => row.map(formatSpreadsheetCell).join('\t')).join('\n');
				return `## ${sheet}\n\n${rows}`;
			})
			.join('\n\n');
		sourceType = 'xlsx';
		fallbackMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
	} else if (extension === 'md' || extension === 'markdown') {
		extractedText = await file.text();
		if (!extractedText.trim()) {
			throw new Error('Markdown 文件没有可读取的文本内容。');
		}
		sourceType = 'markdown';
		fallbackMimeType = 'text/markdown';
	} else {
		throw new Error('保留原格式目前支持 Excel（.xlsx）和 Markdown（.md）。');
	}
	if (new TextEncoder().encode(extractedText).byteLength > 10_000_000) {
		throw new Error('文件提取后的文本超过 10 MB，请拆分文件后重试。');
	}
	return {
		sourceType,
		mimeType: file.type || fallbackMimeType,
		originalContent: arrayBufferToBase64(await file.arrayBuffer()),
		extractedText,
	};
}

function formatSpreadsheetCell(value: unknown): string {
	const text = value instanceof Date ? value.toISOString() : String(value ?? '');
	return text.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\r?\n/g, '\\n');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	const chunks: string[] = [];
	for (let offset = 0; offset < bytes.length; offset += 0x8000) {
		chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
	}
	return btoa(chunks.join(''));
}

function parseRows(rows: unknown[][], fileName: string, ignoreUnknownSheet = false): ImportedMetric[] {
	const headerIndex = rows.findIndex((row) => row.some((cell) => String(cell ?? '').trim()));
	if (headerIndex < 0) {
		return [];
	}
	const headers = rows[headerIndex]!.map((cell) => FIELD_LABELS[normalizeHeader(String(cell ?? ''))]);
	if (!headers.includes('name')) {
		if (ignoreUnknownSheet) {
			return [];
		}
		throw new Error(`文件“${fileName}”缺少指标名称列，请将列名设为“指标名称”或 “name”。`);
	}
	return rows
		.slice(headerIndex + 1)
		.map((row) => {
			const fields: Partial<Record<keyof ImportedMetric, string>> = {};
			row.forEach((cell, index) => {
				const field = headers[index];
				if (field) {
					fields[field] = String(cell ?? '').trim();
				}
			});
			return toMetric(fields);
		})
		.filter((metric) => metric.name.length > 0);
}

function parseMarkdown(content: string, fileName: string): ImportedMetric[] {
	const tableMetrics = parseMarkdownTable(content, fileName);
	if (tableMetrics.length > 0) {
		return tableMetrics;
	}
	const sections: { name: string; lines: string[] }[] = [];
	let current: { name: string; lines: string[] } | null = null;
	for (const line of content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\r?\n/)) {
		const heading = line.match(/^#{1,3}\s+(.+?)\s*#*$/);
		if (heading) {
			current = { name: heading[1]!.trim(), lines: [] };
			sections.push(current);
		} else if (current) {
			current.lines.push(line);
		}
	}
	if (sections.length === 0) {
		return [parseLabeledBlock(content, fileNameWithoutExtension(fileName))].filter(
			(metric) => metric.name.length > 0,
		);
	}
	return sections
		.map(({ name, lines }) => parseLabeledBlock(lines.join('\n'), name))
		.filter((metric) => metric.name.length > 0);
}

function parseMarkdownTable(content: string, fileName: string): ImportedMetric[] {
	const rows = content
		.split(/\r?\n/)
		.filter((line) => line.trim().startsWith('|'))
		.map((line) =>
			line
				.trim()
				.replace(/^\|/, '')
				.replace(/\|$/, '')
				.split(/(?<!\\)\|/)
				.map((cell) => cell.trim().replace(/\\\|/g, '|')),
		);
	const headerIndex = rows.findIndex((row) =>
		row.some((cell) => FIELD_LABELS[normalizeHeader(stripMarkdown(cell))] === 'name'),
	);
	if (headerIndex < 0) {
		return [];
	}
	const headers = rows[headerIndex]!.map((cell) => FIELD_LABELS[normalizeHeader(stripMarkdown(cell))]);
	return rows
		.slice(headerIndex + 1)
		.filter((row) => !row.every((cell) => /^:?-{3,}:?$/.test(cell)))
		.map((row) => {
			const fields: Partial<Record<keyof ImportedMetric, string>> = {};
			row.forEach((cell, index) => {
				const field = headers[index];
				if (field) {
					fields[field] = stripMarkdown(cell);
				}
			});
			return toMetric(fields);
		})
		.filter((metric) => metric.name.length > 0)
		.map((metric) => ({ ...metric, description: metric.description || `导入自 ${fileName}` }));
}

function parsePlainText(content: string, fileName: string): ImportedMetric[] {
	const blocks = content
		.split(/\r?\n\s*\r?\n+/)
		.map((block) => block.trim())
		.filter(Boolean);
	if (blocks.length === 0) {
		return [];
	}
	return blocks
		.map((block, index) =>
			parseLabeledBlock(
				block,
				blocks.length === 1
					? fileNameWithoutExtension(fileName)
					: `${fileNameWithoutExtension(fileName)}-${index + 1}`,
			),
		)
		.filter((metric) => metric.name.length > 0);
}

function parseLabeledBlock(block: string, fallbackName: string): ImportedMetric {
	const fields: Partial<Record<keyof ImportedMetric, string>> = {};
	const descriptionLines: string[] = [];
	for (const line of block.split(/\r?\n/)) {
		const match = line.trim().match(/^(?:[-*]\s*)?(?:\*\*)?([^:：]+?)(?:\*\*)?\s*[:：]\s*(.*)$/);
		const field = match ? FIELD_LABELS[normalizeHeader(match[1]!)] : undefined;
		if (match && field) {
			fields[field] = [fields[field], match[2]!.trim()].filter(Boolean).join('\n');
		} else if (line.trim()) {
			descriptionLines.push(line.trim());
		}
	}
	if (!fields.name && descriptionLines.length > 0) {
		fields.name = descriptionLines
			.shift()!
			.replace(/^#+\s*/, '')
			.replace(/^[-*]\s*/, '')
			.trim();
	}
	if (!fields.description && descriptionLines.length > 0) {
		fields.description = descriptionLines.join('\n');
	}
	return toMetric(fields, fallbackName);
}

function toMetric(fields: Partial<Record<keyof ImportedMetric, string>>, fallbackName = ''): ImportedMetric {
	return {
		name: (fields.name ?? fallbackName).trim(),
		aliases: splitList(fields.aliases),
		description: fields.description?.trim() ?? '',
		formula: fields.formula?.trim() ?? '',
		dimensions: splitList(fields.dimensions),
		filters: splitList(fields.filters),
		unit: nullableString(fields.unit),
		grain: nullableString(fields.grain),
		sqlExpression: nullableString(fields.sqlExpression),
		examples: nullableString(fields.examples),
	};
}

function splitList(value?: string): string[] {
	return (value ?? '')
		.split(/[,，;；、|\n]+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function nullableString(value?: string): string | null {
	return value?.trim() || null;
}

function normalizeHeader(value: string): string {
	return value
		.normalize('NFKC')
		.toLocaleLowerCase()
		.replace(/[\s_-]+/g, '');
}

function fileNameWithoutExtension(fileName: string): string {
	return fileName.replace(/\.[^.]+$/, '').trim();
}

function stripMarkdown(value: string): string {
	return value
		.replace(/`([^`]+)`/g, '$1')
		.replace(/\*\*(.*?)\*\*/g, '$1')
		.replace(/\*(.*?)\*/g, '$1')
		.trim();
}
