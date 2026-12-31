// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Error {
			code?: string;
		}
		interface Locals {
			picUser: {
				id: string;
				name: string;
				nip: string;
				email: string;
				labName: string;
				role: 'SUPER_ADMIN' | 'LAB_PIC';
				isDemoAccount: boolean;
			} | null;
			picSessionId: string | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
