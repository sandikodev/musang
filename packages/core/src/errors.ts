/** Error domain murni: kode stabil untuk diterjemahkan permukaan (GUI/CLI/MCP). */
export type DomainErrorCode =
	'handoff-transition-invalid' | 'handoff-lease-expired' | 'handoff-lease-mismatch';

export class DomainError extends Error {
	readonly code: DomainErrorCode;

	constructor(code: DomainErrorCode, message: string) {
		super(message);
		this.name = 'DomainError';
		this.code = code;
	}
}
