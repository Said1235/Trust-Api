/**
 * Database schema, applied in order on first use. Kept in code (not .sql files) so a serverless bundle
 * always carries it. Never edit a released entry: append a new one.
 * No review text is ever stored: only hashes and what is needed to verify a signed transaction.
 */
export const MIGRATIONS: { name: string; statements: string[] }[] = [
  {
    name: "001_init",
    statements: [
      `CREATE TABLE api_keys (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        environment   TEXT NOT NULL CHECK (environment IN ('test','live')),
        secret_hash   TEXT NOT NULL,
        scopes        TEXT NOT NULL,
        rate_read     INTEGER,
        rate_write    INTEGER,
        created_at    TEXT NOT NULL,
        expires_at    TEXT,
        revoked_at    TEXT,
        last_used_at  TEXT
      )`,
      `CREATE TABLE operations (
        id                TEXT PRIMARY KEY,
        api_key_id        TEXT NOT NULL REFERENCES api_keys(id),
        type              TEXT NOT NULL CHECK (type IN ('register_review','evaluate_review')),
        review_owner      TEXT NOT NULL,
        review_nonce      TEXT NOT NULL,
        status            TEXT NOT NULL,
        final             INTEGER NOT NULL DEFAULT 0,
        data_hash         TEXT NOT NULL,
        tx_value          TEXT NOT NULL,
        tx_nonce          INTEGER NOT NULL,
        gas               TEXT NOT NULL,
        gas_price         TEXT NOT NULL,
        valid_until       INTEGER NOT NULL,
        fees_json         TEXT NOT NULL,
        fee_method        TEXT NOT NULL,
        text_sha256       TEXT,
        transaction_id    TEXT UNIQUE,
        consensus_status  TEXT,
        execution_result  TEXT,
        result_available  INTEGER NOT NULL DEFAULT 0,
        error_code        TEXT,
        error_message     TEXT,
        created_at        TEXT NOT NULL,
        submitted_at      TEXT,
        updated_at        TEXT NOT NULL,
        checked_at        INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX operations_by_key ON operations (api_key_id, created_at DESC, id DESC)`,
      `CREATE INDEX operations_by_review ON operations (review_owner, review_nonce, type)`,
      `CREATE TABLE idempotency (
        api_key_id    TEXT NOT NULL,
        idem_key      TEXT NOT NULL,
        fingerprint   TEXT NOT NULL,
        operation_id  TEXT,
        created_at    INTEGER NOT NULL,
        expires_at    INTEGER NOT NULL,
        PRIMARY KEY (api_key_id, idem_key)
      )`,
      `CREATE TABLE rate_windows (
        subject       TEXT NOT NULL,
        window_start  INTEGER NOT NULL,
        count         INTEGER NOT NULL,
        PRIMARY KEY (subject, window_start)
      )`,
      `CREATE TABLE usage_daily (
        api_key_id  TEXT NOT NULL,
        day         TEXT NOT NULL,
        route       TEXT NOT NULL,
        requests    INTEGER NOT NULL DEFAULT 0,
        errors      INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (api_key_id, day, route)
      )`,
    ],
  },
];
