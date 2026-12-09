import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';

import type { DBProjectMetric, DBProjectMetricDocument } from '../db/abstractSchema';
import s from '../db/abstractSchema';
import { db } from '../db/db';

export type ProjectMetricInput = Pick<
	DBProjectMetric,
	| 'name'
	| 'aliases'
	| 'description'
	| 'formula'
	| 'dimensions'
	| 'filters'
	| 'unit'
	| 'grain'
	| 'sqlExpression'
	| 'examples'
>;

export type ProjectMetricDocumentMetadata = Pick<
	DBProjectMetricDocument,
	'id' | 'fileName' | 'sourceType' | 'mimeType' | 'fileSize' | 'createdAt'
>;

/** 统一指标名称的大小写与空格，避免同一项目重复创建同名指标。 */
export function metricNameKey(name: string): string {
	return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 按项目列出指标；搜索同时匹配名称、别名、定义和公式。 */
export async function listProjectMetrics(projectId: string, query?: string): Promise<DBProjectMetric[]> {
	const metrics = await db
		.select()
		.from(s.projectMetric)
		.where(eq(s.projectMetric.projectId, projectId))
		.orderBy(asc(s.projectMetric.name))
		.execute();
	const needle = query?.trim().toLowerCase();
	if (!needle) {
		return metrics;
	}
	return metrics.filter((metric) =>
		[metric.name, ...metric.aliases, metric.description, metric.formula, ...metric.dimensions, ...metric.filters]
			.join(' ')
			.toLowerCase()
			.includes(needle),
	);
}

/** 新增一个项目指标，并以规范化名称保证项目内不重复。 */
export async function createProjectMetric(
	projectId: string,
	userId: string,
	input: ProjectMetricInput,
	source: { type: string; file?: string },
): Promise<DBProjectMetric> {
	const nameKey = metricNameKey(input.name);
	const [existing] = await db
		.select({ id: s.projectMetric.id })
		.from(s.projectMetric)
		.where(and(eq(s.projectMetric.projectId, projectId), eq(s.projectMetric.nameKey, nameKey)))
		.limit(1)
		.execute();
	if (existing) {
		throw new Error(`指标“${input.name}”已存在。`);
	}
	const [metric] = await db
		.insert(s.projectMetric)
		.values({
			...input,
			projectId,
			nameKey,
			sourceType: source.type,
			sourceFile: source.file ?? null,
			createdBy: userId,
			updatedBy: userId,
		})
		.returning()
		.execute();
	return metric;
}

/** 修改已有指标，只允许调用方传入当前项目中的记录 ID。 */
export async function updateProjectMetric(
	projectId: string,
	userId: string,
	id: string,
	input: ProjectMetricInput,
): Promise<DBProjectMetric | null> {
	const nameKey = metricNameKey(input.name);
	const [duplicate] = await db
		.select({ id: s.projectMetric.id })
		.from(s.projectMetric)
		.where(
			and(
				eq(s.projectMetric.projectId, projectId),
				eq(s.projectMetric.nameKey, nameKey),
				ne(s.projectMetric.id, id),
			),
		)
		.limit(1)
		.execute();
	if (duplicate) {
		throw new Error(`指标“${input.name}”已存在。`);
	}
	const [metric] = await db
		.update(s.projectMetric)
		.set({ ...input, nameKey, updatedBy: userId })
		.where(and(eq(s.projectMetric.projectId, projectId), eq(s.projectMetric.id, id)))
		.returning()
		.execute();
	return metric ?? null;
}

/** 导入时只新增新名称，重复项保持原值，避免文件覆盖已审核的指标口径。 */
export async function importProjectMetrics(
	projectId: string,
	userId: string,
	metrics: ProjectMetricInput[],
	source: { type: string; file: string },
): Promise<{ imported: DBProjectMetric[]; skippedNames: string[] }> {
	const uniqueInputs = new Map<string, ProjectMetricInput>();
	for (const input of metrics) {
		const key = metricNameKey(input.name);
		if (!uniqueInputs.has(key)) {
			uniqueInputs.set(key, input);
		}
	}
	const currentMetrics = await listProjectMetrics(projectId);
	const existingKeys = new Set(currentMetrics.map((metric) => metric.nameKey));
	const inserts = [...uniqueInputs.entries()].filter(([key]) => !existingKeys.has(key));
	const skippedNames = [...uniqueInputs.entries()]
		.filter(([key]) => existingKeys.has(key))
		.map(([, input]) => input.name);
	if (inserts.length === 0) {
		return { imported: [], skippedNames };
	}
	const imported = await db
		.insert(s.projectMetric)
		.values(
			inserts.map(([nameKey, input]) => ({
				...input,
				projectId,
				nameKey,
				sourceType: source.type,
				sourceFile: source.file,
				createdBy: userId,
				updatedBy: userId,
			})),
		)
		.onConflictDoNothing({ target: [s.projectMetric.projectId, s.projectMetric.nameKey] })
		.returning()
		.execute();
	const insertedKeys = new Set(imported.map((metric) => metric.nameKey));
	return {
		imported,
		skippedNames: [
			...skippedNames,
			...inserts.filter(([key]) => !insertedKeys.has(key)).map(([, input]) => input.name),
		],
	};
}

/** 删除项目内的一条指标记录。 */
export async function deleteProjectMetric(projectId: string, id: string): Promise<boolean> {
	const deleted = await db
		.delete(s.projectMetric)
		.where(and(eq(s.projectMetric.projectId, projectId), eq(s.projectMetric.id, id)))
		.returning({ id: s.projectMetric.id })
		.execute();
	return deleted.length > 0;
}

/** 列出项目中保留原格式的指标资料，但不向设置页返回文件正文。 */
export async function listProjectMetricDocuments(projectId: string): Promise<ProjectMetricDocumentMetadata[]> {
	return db
		.select({
			id: s.projectMetricDocument.id,
			fileName: s.projectMetricDocument.fileName,
			sourceType: s.projectMetricDocument.sourceType,
			mimeType: s.projectMetricDocument.mimeType,
			fileSize: s.projectMetricDocument.fileSize,
			createdAt: s.projectMetricDocument.createdAt,
		})
		.from(s.projectMetricDocument)
		.where(eq(s.projectMetricDocument.projectId, projectId))
		.orderBy(desc(s.projectMetricDocument.createdAt))
		.execute();
}

/** 保存文件原始 Base64 内容和供智能体阅读的完整文本。 */
export async function createProjectMetricDocument(
	projectId: string,
	userId: string,
	input: {
		fileName: string;
		sourceType: 'xlsx' | 'markdown';
		mimeType: string;
		fileSize: number;
		originalContent: string;
		extractedText: string;
	},
): Promise<ProjectMetricDocumentMetadata> {
	const [document] = await db
		.insert(s.projectMetricDocument)
		.values({ ...input, projectId, createdBy: userId })
		.returning({
			id: s.projectMetricDocument.id,
			fileName: s.projectMetricDocument.fileName,
			sourceType: s.projectMetricDocument.sourceType,
			mimeType: s.projectMetricDocument.mimeType,
			fileSize: s.projectMetricDocument.fileSize,
			createdAt: s.projectMetricDocument.createdAt,
		})
		.execute();
	return document!;
}

/** 按项目边界读取一份资料的原始文件和全文，供下载或智能体分段读取。 */
export async function getProjectMetricDocument(projectId: string, id: string) {
	const [document] = await db
		.select()
		.from(s.projectMetricDocument)
		.where(and(eq(s.projectMetricDocument.projectId, projectId), eq(s.projectMetricDocument.id, id)))
		.limit(1)
		.execute();
	return document ?? null;
}

/** 更新项目内原始指标资料及其可供智能体检索的全文。 */
export async function updateProjectMetricDocument(
	projectId: string,
	id: string,
	input: Pick<DBProjectMetricDocument, 'mimeType' | 'fileSize' | 'originalContent' | 'extractedText'>,
): Promise<ProjectMetricDocumentMetadata | null> {
	const [document] = await db
		.update(s.projectMetricDocument)
		.set(input)
		.where(and(eq(s.projectMetricDocument.projectId, projectId), eq(s.projectMetricDocument.id, id)))
		.returning({
			id: s.projectMetricDocument.id,
			fileName: s.projectMetricDocument.fileName,
			sourceType: s.projectMetricDocument.sourceType,
			mimeType: s.projectMetricDocument.mimeType,
			fileSize: s.projectMetricDocument.fileSize,
			createdAt: s.projectMetricDocument.createdAt,
		})
		.execute();
	return document ?? null;
}

/** 为智能体查找资料正文；每次最多读取最新或匹配度最高的 3 份，避免加载过多文件。 */
export async function searchProjectMetricDocuments(projectId: string, query?: string) {
	const projectFilter = eq(s.projectMetricDocument.projectId, projectId);
	const needle = query?.normalize('NFKC').trim().toLocaleLowerCase();
	const searchFilter = needle
		? and(
				projectFilter,
				sql`(lower(${s.projectMetricDocument.fileName}) like ${`%${needle}%`} or lower(${s.projectMetricDocument.extractedText}) like ${`%${needle}%`})`,
			)
		: projectFilter;
	if (needle) {
		const [{ value: matchCount }] = await db
			.select({ value: count() })
			.from(s.projectMetricDocument)
			.where(searchFilter)
			.execute();
		if (matchCount > 0) {
			const documents = await db
				.select({
					id: s.projectMetricDocument.id,
					fileName: s.projectMetricDocument.fileName,
					sourceType: s.projectMetricDocument.sourceType,
					extractedText: s.projectMetricDocument.extractedText,
				})
				.from(s.projectMetricDocument)
				.where(searchFilter)
				.orderBy(desc(s.projectMetricDocument.createdAt))
				.limit(3)
				.execute();
			return { documents, totalDocuments: matchCount, truncated: matchCount > documents.length };
		}
	}
	const [{ value: totalDocuments }] = await db
		.select({ value: count() })
		.from(s.projectMetricDocument)
		.where(projectFilter)
		.execute();
	const documents = await db
		.select({
			id: s.projectMetricDocument.id,
			fileName: s.projectMetricDocument.fileName,
			sourceType: s.projectMetricDocument.sourceType,
			extractedText: s.projectMetricDocument.extractedText,
		})
		.from(s.projectMetricDocument)
		.where(projectFilter)
		.orderBy(desc(s.projectMetricDocument.createdAt))
		.limit(3)
		.execute();
	return { documents, totalDocuments, truncated: totalDocuments > documents.length };
}

/** 仅取智能体需要的文件正文，避免读取数据库里的原始 Base64 文件副本。 */
export async function getProjectMetricDocumentText(projectId: string, id: string) {
	const [document] = await db
		.select({
			id: s.projectMetricDocument.id,
			fileName: s.projectMetricDocument.fileName,
			sourceType: s.projectMetricDocument.sourceType,
			extractedText: s.projectMetricDocument.extractedText,
		})
		.from(s.projectMetricDocument)
		.where(and(eq(s.projectMetricDocument.projectId, projectId), eq(s.projectMetricDocument.id, id)))
		.limit(1)
		.execute();
	return document ?? null;
}

/** 删除项目内保留原格式的一份指标资料。 */
export async function deleteProjectMetricDocument(projectId: string, id: string): Promise<boolean> {
	const deleted = await db
		.delete(s.projectMetricDocument)
		.where(and(eq(s.projectMetricDocument.projectId, projectId), eq(s.projectMetricDocument.id, id)))
		.returning({ id: s.projectMetricDocument.id })
		.execute();
	return deleted.length > 0;
}
