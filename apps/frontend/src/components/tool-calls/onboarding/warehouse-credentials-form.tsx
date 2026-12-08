import { useForm } from '@tanstack/react-form';
import { useEffect } from 'react';

import {
	getClickHouseDefaultPort,
	getTrinoDefaultPort,
	getWarehouseCredentialsDefaults,
	SNOWFLAKE_AUTH_MODES,
} from './warehouse-credentials';
import { providerHasField, SQL_PROVIDER_SETTINGS } from './warehouse-provider-config';
import type { WarehouseCredentialsFormValues } from './warehouse-credentials';
import type { SqlProvider, WarehouseCredentialField } from './warehouse-provider-config';
import type { ComponentProps } from 'react';

import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/callout';
import { Checkbox } from '@/components/ui/checkbox';
import {
	PasswordField as BasePasswordField,
	TextareaField as BaseTextareaField,
	TextField as BaseTextField,
} from '@/components/ui/form-fields';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useLocale, LocalizedText } from '@/contexts/locale.provider';

interface WarehouseCredentialsFormProps {
	provider: SqlProvider;
	onSubmit: (values: WarehouseCredentialsFormValues) => Promise<void>;
	onCancel?: () => void;
	isValidating: boolean;
	isPending: boolean;
	error: { message: string } | null;
	initialValues?: WarehouseCredentialsFormValues;
	onValuesChange?: (values: WarehouseCredentialsFormValues) => void;
	schemaOptions?: string[];
	submitLabel?: string;
	pendingLabel?: string;
	allowStoredSecrets?: boolean;
	allowInvalidSubmit?: boolean;
}

export function WarehouseCredentialsForm({
	provider,
	onSubmit,
	onCancel,
	isValidating,
	isPending,
	error,
	initialValues,
	onValuesChange,
	schemaOptions = [],
	submitLabel,
	pendingLabel,
	allowStoredSecrets = false,
	allowInvalidSubmit = false,
}: WarehouseCredentialsFormProps) {
	const { t } = useLocale();
	const settings = SQL_PROVIDER_SETTINGS[provider];
	const hasField = (field: WarehouseCredentialField) => providerHasField(provider, field);
	const form = useForm({
		defaultValues: initialValues ?? getWarehouseCredentialsDefaults(provider),
		onSubmit: async ({ value }) => {
			await onSubmit(value);
		},
	});
	const replaceDefaultPort = (currentDefault: number, nextDefault: number) => {
		if (form.getFieldValue('port') === String(currentDefault)) {
			form.setFieldValue('port', String(nextDefault));
		}
	};

	return (
		<form
			noValidate={allowInvalidSubmit}
			onSubmit={(event) => {
				event.preventDefault();
				form.handleSubmit();
			}}
			className='flex flex-col gap-4'
		>
			<form.Subscribe selector={(state) => state.values}>
				{(values) => <FormValuesObserver values={values} onChange={onValuesChange} />}
			</form.Subscribe>
			<fieldset disabled={isValidating || isPending}>
				<div className='grid gap-4 sm:grid-cols-2 [&>*]:min-w-0'>
					{provider === 'bigquery' && (
						<>
							<TextField
								form={form}
								name='gcpProjectId'
								label={t('GCP Project ID')}
								placeholder={t('Enter your GCP project ID')}
								required={true}
							/>
							<TextField
								form={form}
								name='datasetId'
								label={t('Dataset ID')}
								hint={t('(optional)')}
								placeholder={t('Enter your dataset ID')}
								required={false}
							/>
							<div className='sm:col-span-2 [&_textarea]:max-h-40 [&_textarea]:field-sizing-fixed [&_textarea]:overflow-y-auto [&_textarea]:font-sans [&_textarea]:text-sm'>
								<TextareaField
									form={form}
									name='serviceAccountJson'
									label={t('Service Account JSON')}
									placeholder={t('Enter your service account JSON')}
									required={!allowStoredSecrets}
									preserveExistingSecret={allowStoredSecrets}
									rows={6}
								/>
							</div>
							<TextField
								form={form}
								name='location'
								label={t('Location')}
								hint={t('(optional)')}
								placeholder={t('Enter your location')}
								required={false}
							/>
						</>
					)}
					{hasField('serverHostname') && (
						<TextField
							form={form}
							name='serverHostname'
							label={t('Server Hostname')}
							placeholder={t('Enter your server hostname')}
							required={true}
						/>
					)}
					{hasField('httpPath') && (
						<TextField
							form={form}
							name='httpPath'
							label={t('HTTP Path')}
							placeholder={t('Enter your HTTP path')}
							required={true}
						/>
					)}
					{hasField('accessToken') && (
						<PasswordField
							form={form}
							name='accessToken'
							label={t('Access Token')}
							placeholder={t('Enter your access token')}
							required={!allowStoredSecrets}
							preserveExistingSecret={allowStoredSecrets}
						/>
					)}
					{hasField('catalog') && (
						<TextField
							form={form}
							name='catalog'
							label={t('Catalog')}
							placeholder={t('Enter your catalog')}
							required={provider === 'trino'}
						/>
					)}
					{hasField('host') && (
						<TextField form={form} name='host' label={t('Host')} placeholder='localhost' required={true} />
					)}
					{hasField('port') && (
						<TextField
							form={form}
							name='port'
							label={t('Port')}
							type='number'
							placeholder={String(settings.defaultPort)}
							required={true}
						/>
					)}
					{hasField('httpScheme') && (
						<form.Field name='httpScheme'>
							{(field) => (
								<div className='grid gap-2'>
									<label htmlFor='warehouse-http-scheme' className='text-sm font-medium'>
										{t('HTTP Scheme')}
									</label>
									<Select
										value={field.state.value}
										onValueChange={(value) => {
											const nextScheme = value as 'http' | 'https';
											replaceDefaultPort(
												getTrinoDefaultPort(field.state.value),
												getTrinoDefaultPort(nextScheme),
											);
											field.handleChange(nextScheme);
										}}
									>
										<SelectTrigger id='warehouse-http-scheme'>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value='http'>
												<LocalizedText text={t('HTTP')} />
											</SelectItem>
											<SelectItem value='https'>
												<LocalizedText text={t('HTTPS')} />
											</SelectItem>
										</SelectContent>
									</Select>
								</div>
							)}
						</form.Field>
					)}
					{hasField('database') &&
						(provider === 'athena' && schemaOptions.length > 0 ? (
							<form.Field name='database'>
								{(field) => (
									<div className='grid gap-2'>
										<label htmlFor='warehouse-athena-database' className='text-sm font-medium'>
											{t('Athena Database / Glue Schema')}
										</label>
										<Select
											value={field.state.value || '__all__'}
											onValueChange={(value) =>
												field.handleChange(value === '__all__' ? '' : value)
											}
										>
											<SelectTrigger id='warehouse-athena-database'>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value='__all__'>{t('All schemas')}</SelectItem>
												{schemaOptions.map((schema) => (
													<SelectItem key={schema} value={schema}>
														{schema}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
								)}
							</form.Field>
						) : (
							<TextField
								form={form}
								name='database'
								label={t(provider === 'athena' ? 'Athena Database / Glue Schema' : 'Database Name')}
								placeholder={t('Enter your database name')}
								required={
									provider !== 'athena' && provider !== 'motherduck' && provider !== 'starrocks'
								}
							/>
						))}
					{hasField('user') && (
						<TextField
							form={form}
							name='user'
							label={t('Username')}
							placeholder={t('Enter your username')}
							required={true}
						/>
					)}
					{hasField('password') && (
						<PasswordField
							form={form}
							name='password'
							label={t('Password')}
							placeholder={t('Enter your password')}
							required={
								!allowStoredSecrets &&
								provider !== 'clickhouse' &&
								provider !== 'starrocks' &&
								provider !== 'trino'
							}
							preserveExistingSecret={allowStoredSecrets}
						/>
					)}
					{provider === 'snowflake' && (
						<>
							<form.Field name='authMode'>
								{(field) => (
									<div className='grid gap-2'>
										<label htmlFor='warehouse-auth-mode' className='text-sm font-medium'>
											{t('Authentication')}
										</label>
										<Select value={field.state.value} onValueChange={field.handleChange}>
											<SelectTrigger id='warehouse-auth-mode' className='w-full'>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												{SNOWFLAKE_AUTH_MODES.map((mode) => (
													<SelectItem key={mode.value} value={mode.value}>
														{t(mode.label)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</div>
								)}
							</form.Field>
							<form.Subscribe selector={(state) => state.values.authMode}>
								{(authMode) => (
									<>
										{authMode === 'password' && (
											<PasswordField
												form={form}
												name='password'
												label={t('Password')}
												placeholder={t('Enter your password')}
												required={!allowStoredSecrets}
												preserveExistingSecret={allowStoredSecrets}
											/>
										)}
										{authMode === 'private_key' && (
											<>
												<PasswordField
													form={form}
													name='privateKeyPassphrase'
													label={t('Private Key Passphrase')}
													hint={t('(optional)')}
													placeholder={t('Enter your key passphrase')}
													preserveExistingSecret={allowStoredSecrets}
												/>
												<div className='sm:col-span-2 [&_textarea]:max-h-40 [&_textarea]:field-sizing-fixed [&_textarea]:overflow-y-auto'>
													<TextareaField
														form={form}
														name='privateKey'
														label={t('Private Key')}
														placeholder={
															'-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----'
														}
														required={!allowStoredSecrets}
														preserveExistingSecret={allowStoredSecrets}
														rows={6}
													/>
												</div>
											</>
										)}
										{authMode === 'programmatic_access_token' && (
											<PasswordField
												form={form}
												name='accessToken'
												label={t('Programmatic Access Token')}
												placeholder={t('Enter your access token')}
												required={!allowStoredSecrets}
												preserveExistingSecret={allowStoredSecrets}
											/>
										)}
									</>
								)}
							</form.Subscribe>
						</>
					)}
					{hasField('role') && (
						<TextField
							form={form}
							name='role'
							label={t('Role')}
							hint={t('(optional, uses default role)')}
							placeholder={t('Enter your Snowflake role')}
							required={false}
						/>
					)}
					{hasField('schemaName') &&
						(schemaOptions.length > 0 ? (
							<form.Field name='schemaName'>
								{(field) => (
									<div className='grid gap-2'>
										<label htmlFor='warehouse-default-schema' className='text-sm font-medium'>
											{t('Default Schema')}
										</label>
										<Select
											value={field.state.value || '__all__'}
											onValueChange={(value) =>
												field.handleChange(value === '__all__' ? '' : value)
											}
										>
											<SelectTrigger id='warehouse-default-schema'>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value='__all__'>{t('All schemas')}</SelectItem>
												{schemaOptions.map((schema) => (
													<SelectItem key={schema} value={schema}>
														{schema}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										{settings.schemaHint && (
											<p className='text-xs text-muted-foreground'>{t(settings.schemaHint)}</p>
										)}
									</div>
								)}
							</form.Field>
						) : (
							<TextField
								form={form}
								name='schemaName'
								label={t('Default Schema')}
								hint={settings.schemaHint}
								placeholder={t('public')}
							/>
						))}
					{(provider === 'redshift' ||
						provider === 'postgres' ||
						provider === 'mysql' ||
						provider === 'mssql') && (
						<>
							<form.Field name='useSshTunnel'>
								{(field) => (
									<div className='flex items-center gap-2 sm:col-span-2'>
										<Switch
											id='warehouse-use-ssh-tunnel'
											checked={field.state.value}
											onCheckedChange={field.handleChange}
										/>
										<label htmlFor='warehouse-use-ssh-tunnel' className='text-sm font-medium'>
											{t('Connect through an SSH bastion')}
										</label>
									</div>
								)}
							</form.Field>
							<form.Subscribe selector={(state) => state.values.useSshTunnel}>
								{(enabled) =>
									enabled && (
										<>
											<TextField
												form={form}
												name='sshHost'
												label={t('Bastion Host')}
												placeholder='bastion.example.com'
												required={true}
											/>
											<TextField
												form={form}
												name='sshPort'
												label={t('Bastion Port')}
												type='number'
												placeholder='22'
												required={true}
											/>
											<TextField
												form={form}
												name='sshUsername'
												label={t('SSH Username')}
												placeholder='nao'
												required={true}
											/>
											<PasswordField
												form={form}
												name='sshPrivateKeyPassphrase'
												label={t('Private Key Passphrase')}
												hint={t('(optional)')}
												placeholder={t('Enter your key passphrase')}
												preserveExistingSecret={allowStoredSecrets}
											/>
											<div className='sm:col-span-2 [&_textarea]:max-h-40 [&_textarea]:field-sizing-fixed [&_textarea]:overflow-y-auto'>
												<TextareaField
													form={form}
													name='sshPrivateKey'
													label={t('SSH Private Key')}
													placeholder={
														'-----BEGIN OPENSSH PRIVATE KEY-----\n…\n-----END OPENSSH PRIVATE KEY-----'
													}
													required={!allowStoredSecrets}
													preserveExistingSecret={allowStoredSecrets}
													rows={6}
												/>
											</div>
											<div className='sm:col-span-2'>
												<TextField
													form={form}
													name='sshHostKey'
													label={t('Bastion Host Key')}
													hint={t("The bastion's public SSH host key")}
													placeholder='bastion.example.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA…'
													required={true}
												/>
											</div>
										</>
									)
								}
							</form.Subscribe>
						</>
					)}
					{provider === 'clickhouse' && (
						<>
							<form.Field name='protocol'>
								{(field) => (
									<div className='grid gap-2'>
										<label htmlFor='warehouse-protocol' className='text-sm font-medium'>
											{t('Protocol')}
										</label>
										<Select
											value={field.state.value}
											onValueChange={(value) => {
												const nextProtocol = value as 'http' | 'native';
												const secure = form.getFieldValue('secure');
												replaceDefaultPort(
													getClickHouseDefaultPort(field.state.value, secure),
													getClickHouseDefaultPort(nextProtocol, secure),
												);
												field.handleChange(nextProtocol);
											}}
										>
											<SelectTrigger id='warehouse-protocol'>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value='http'>
													<LocalizedText text={t('HTTP')} />
												</SelectItem>
												<SelectItem value='native'>{t('Native TCP')}</SelectItem>
											</SelectContent>
										</Select>
									</div>
								)}
							</form.Field>
							<form.Field name='secure'>
								{(field) => (
									<label className='flex items-center gap-2 text-sm font-medium'>
										<Checkbox
											checked={field.state.value}
											onCheckedChange={(checked) => {
												const nextSecure = checked === true;
												const protocol = form.getFieldValue('protocol');
												replaceDefaultPort(
													getClickHouseDefaultPort(protocol, field.state.value),
													getClickHouseDefaultPort(protocol, nextSecure),
												);
												field.handleChange(nextSecure);
											}}
										/>
										{t('Use secure connection')}
									</label>
								)}
							</form.Field>
						</>
					)}
					{provider === 'snowflake' && (
						<>
							<TextField
								form={form}
								name='warehouse'
								label={t('Warehouse')}
								placeholder={t('Enter your warehouse name')}
								required={false}
							/>
							<TextField
								form={form}
								name='accountId'
								label={t('Account Identifier')}
								placeholder={t('Enter your account ID')}
								required={true}
							/>
						</>
					)}
					{provider === 'fabric' && (
						<>
							<TextField
								form={form}
								name='clientId'
								label={t('Client ID')}
								placeholder={t('Enter your client ID')}
								required={true}
							/>
							<PasswordField
								form={form}
								name='clientSecret'
								label={t('Client Secret')}
								placeholder={t('Enter your client secret')}
								required={!allowStoredSecrets}
								preserveExistingSecret={allowStoredSecrets}
							/>
							<TextField
								form={form}
								name='tenantId'
								label={t('Tenant ID')}
								placeholder={t('Enter your tenant ID')}
								required={false}
							/>
						</>
					)}
					{hasField('driver') && (
						<TextField
							form={form}
							name='driver'
							label={t('Driver')}
							placeholder={t('Enter your driver')}
							required={false}
						/>
					)}
					{provider === 'athena' && (
						<>
							<TextField
								form={form}
								name='awsRegion'
								label={t('AWS Region')}
								placeholder={t('Enter your AWS region')}
								required={true}
							/>
							<TextField
								form={form}
								name='s3StagingDirectory'
								label={t('S3 Staging Directory')}
								placeholder={t('Enter your S3 staging directory')}
								required={true}
							/>
							<TextField
								form={form}
								name='workgroupName'
								label={t('Workgroup Name')}
								placeholder={t('Enter your workgroup name')}
								required={false}
							/>
							<PasswordField
								form={form}
								name='awsAccessKeyId'
								label={t('AWS Access Key ID')}
								placeholder={t('Enter your AWS access key ID')}
								required={!allowStoredSecrets}
								preserveExistingSecret={allowStoredSecrets}
							/>
							<PasswordField
								form={form}
								name='awsSecretAccessKey'
								label={t('AWS Secret Access Key')}
								placeholder={t('Enter your AWS secret access key')}
								required={!allowStoredSecrets}
								preserveExistingSecret={allowStoredSecrets}
							/>
							<PasswordField
								form={form}
								name='awsSessionToken'
								label={t('AWS Session Token')}
								placeholder={t('Enter your AWS session token')}
								required={false}
								preserveExistingSecret={allowStoredSecrets}
							/>
						</>
					)}
				</div>
			</fieldset>
			{error && (
				<Callout
					variant='destructive'
					role='alert'
					className='items-center rounded-lg border-destructive/15 bg-destructive/5 px-3 py-2.5 text-xs [&>svg]:mt-0'
				>
					{error.message}
				</Callout>
			)}
			<form.Subscribe selector={(state) => state.canSubmit}>
				{(canSubmit) => (
					<div className='flex justify-end gap-2'>
						{allowInvalidSubmit && !canSubmit && (
							<p className='mr-auto self-center text-xs text-muted-foreground' role='status'>
								{t('Complete the required fields before testing.')}
							</p>
						)}
						{onCancel && (
							<Button variant='ghost' size='sm' type='button' className='rounded-full' onClick={onCancel}>
								<LocalizedText text={t('Cancel')} />
							</Button>
						)}
						<Button
							size='sm'
							type='submit'
							className='rounded-full'
							disabled={(!canSubmit && !allowInvalidSubmit) || isValidating || isPending}
							isLoading={isValidating || isPending}
						>
							{isValidating
								? t('Checking connection…')
								: isPending
									? t(pendingLabel ?? 'Starting setup…')
									: t(submitLabel ?? 'Connect')}
						</Button>
					</div>
				)}
			</form.Subscribe>
		</form>
	);
}

function FormValuesObserver({
	values,
	onChange,
}: {
	values: WarehouseCredentialsFormValues;
	onChange?: (values: WarehouseCredentialsFormValues) => void;
}) {
	useEffect(() => {
		onChange?.(values);
	}, [onChange, values]);
	return null;
}

function TextField(props: ComponentProps<typeof BaseTextField>) {
	const { t } = useLocale();
	return (
		<BaseTextField
			{...props}
			label={typeof props.label === 'string' ? t(props.label) : props.label}
			placeholder={typeof props.placeholder === 'string' ? t(props.placeholder) : props.placeholder}
			hint={typeof props.hint === 'string' ? t(props.hint) : props.hint}
			errorPlacement='label'
		/>
	);
}

type StoredSecretFieldProps = { preserveExistingSecret?: boolean };

function PasswordField({
	preserveExistingSecret = false,
	...props
}: ComponentProps<typeof BasePasswordField> & StoredSecretFieldProps) {
	const { t } = useLocale();
	return (
		<BasePasswordField
			{...props}
			label={typeof props.label === 'string' ? t(props.label) : props.label}
			placeholder={
				preserveExistingSecret
					? t('Leave blank to keep the saved value')
					: typeof props.placeholder === 'string'
						? t(props.placeholder)
						: props.placeholder
			}
			hint={typeof props.hint === 'string' ? t(props.hint) : props.hint}
			errorPlacement='label'
		/>
	);
}

function TextareaField({
	preserveExistingSecret = false,
	...props
}: ComponentProps<typeof BaseTextareaField> & StoredSecretFieldProps) {
	const { t } = useLocale();
	return (
		<BaseTextareaField
			{...props}
			label={typeof props.label === 'string' ? t(props.label) : props.label}
			placeholder={
				preserveExistingSecret
					? t('Leave blank to keep the saved value')
					: typeof props.placeholder === 'string'
						? t(props.placeholder)
						: props.placeholder
			}
			hint={typeof props.hint === 'string' ? t(props.hint) : props.hint}
			errorPlacement='label'
		/>
	);
}
