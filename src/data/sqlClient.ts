export type SqlParamType = "varchar" | "nvarchar" | "int" | "datetime2" | "bit";

export interface SqlParam {
  /** The name used in the SQL text, without the @. */
  name: string;
  type: SqlParamType;
  value: string | number | boolean | Date | null;
  /** Maximum length for varchar and nvarchar. */
  length?: number;
}

/** The small part of a SQL Server driver that the app needs. Tests use a fake one. */
export interface SqlClient {
  query<T>(text: string, params?: SqlParam[]): Promise<T[]>;
  transaction<R>(work: (tx: SqlClient) => Promise<R>): Promise<R>;
  close(): Promise<void>;
}
