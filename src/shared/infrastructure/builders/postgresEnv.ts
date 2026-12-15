import type { PostgresConnectionProps } from '../../domain/value-objects/ConnectionConfig.js';

// libpq waits for the OS TCP timeout (a minute or more) on a host that never answers
export const PG_CONNECT_TIMEOUT_SECONDS = 10;

export function postgresEnv(config: PostgresConnectionProps): Record<string, string> {
  return {
    PGCONNECT_TIMEOUT: String(PG_CONNECT_TIMEOUT_SECONDS),
    ...(config.password ? { PGPASSWORD: config.password } : {}),
  };
}
