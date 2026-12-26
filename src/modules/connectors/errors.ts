export type ConnectorErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'invalid_input'
  | 'provider_disabled'
  | 'connectors_disabled'
  | 'token_expired'
  | 'token_revoked'
  | 'scope_missing'
  | 'rate_limited'
  | 'provider_error'
  | 'invalid_url'
  | 'plan_limit';

export class ConnectorError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ConnectorErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ConnectorError';
  }
}
