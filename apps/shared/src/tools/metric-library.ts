import z from 'zod/v3';

export const InputSchema = z.object({
	query: z
		.string()
		.trim()
		.max(200)
		.optional()
		.describe('A metric name, alias, business term, definition, formula, or preserved document content to search.'),
	documentId: z
		.string()
		.min(1)
		.optional()
		.describe('An original source document ID returned by a previous result, used to read the next content section.'),
	offset: z.number().int().min(0).optional().describe('Character offset for reading the next section of a source document.'),
});

export const MetricSchema = z.object({
	id: z.string(),
	name: z.string(),
	aliases: z.array(z.string()),
	description: z.string(),
	formula: z.string(),
	dimensions: z.array(z.string()),
	filters: z.array(z.string()),
	unit: z.string().nullable(),
	grain: z.string().nullable(),
	sqlExpression: z.string().nullable(),
	examples: z.string().nullable(),
	sourceType: z.string(),
	sourceFile: z.string().nullable(),
});

export const DocumentSchema = z.object({
	id: z.string(),
	fileName: z.string(),
	sourceType: z.string(),
	content: z.string(),
	offset: z.number(),
	nextOffset: z.number().nullable(),
	totalCharacters: z.number(),
	complete: z.boolean(),
});

export const OutputSchema = z.object({
	_version: z.literal('2'),
	query: z.string(),
	totalMatches: z.number(),
	totalDocuments: z.number(),
	truncated: z.boolean(),
	metrics: z.array(MetricSchema),
	documents: z.array(DocumentSchema),
});

export type Input = z.infer<typeof InputSchema>;
export type Metric = z.infer<typeof MetricSchema>;
export type Document = z.infer<typeof DocumentSchema>;
export type Output = z.infer<typeof OutputSchema>;
