import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: { description: 'The database connection string.' },
	PUBLIC_APP_URL: {
		public: true,
		description: 'Public base URL of the SIPERALAB application.',
		schema: (value: string | undefined) =>
			value && value.trim() ? value.trim() : 'http://localhost:5173'
	},
	APP_SIGNING_SECRET: {
		description: 'Secret key for HMAC-SHA256 QR signatures and borrower session cookies.',
		schema: (value: string | undefined) =>
			value && value.trim() ? value.trim() : 'siperalab-dev-signing-secret-change-in-production'
	},
	CRON_SECRET: {
		description: 'Bearer secret protecting internal cron endpoints.',
		schema: (value: string | undefined) => value?.trim() ?? ''
	},
	SMTP_HOST: {
		description: 'SMTP hostname (Mailpit localhost in development).',
		schema: (value: string | undefined) => (value && value.trim() ? value.trim() : 'localhost')
	},
	SMTP_PORT: {
		description: 'SMTP port (1025 for local Mailpit).',
		schema: (value: string | undefined) => {
			const parsed = Number(value || '1025');
			return Number.isFinite(parsed) && parsed > 0 ? parsed : 1025;
		}
	},
	SMTP_USER: {
		description: 'Optional SMTP username.',
		schema: (value: string | undefined) => value?.trim() ?? ''
	},
	SMTP_PASS: {
		description: 'Optional SMTP password.',
		schema: (value: string | undefined) => value?.trim() ?? ''
	},
	SMTP_FROM: {
		description: 'Default email sender header.',
		schema: (value: string | undefined) =>
			value && value.trim() ? value.trim() : 'SIPERALAB Informatika <noreply@siperalab.local>'
	}
});
