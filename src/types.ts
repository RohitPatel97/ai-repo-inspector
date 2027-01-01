export type ChangedFile = {
  path: string;
  status: "added" | "modified" | "deleted" | "untracked" | "renamed" | "copied" | "type-changed" | "unmerged";
  previousPath?: string;
};

export type ValidationResult = {
  command: string;
  status: "passed" | "failed" | "timed-out" | "output-limit" | "error";
  output: string;
  exitCode: number | null;
  signal: string | null;
  truncated: boolean;
  durationMs: number;
};

export type ReviewScope = "worktree" | "staged";

export type ReviewRequest = {
  scope?: ReviewScope;
  repositoryPath: string;
  baseRef?: string;
  validationCommands?: string[];
  format?: "markdown" | "json";
  timeoutMs?: number;
};

export type StagedFile = Omit<ChangedFile, "status"> & {
  status: Exclude<ChangedFile["status"], "untracked" | "unmerged">;
};

export type ReviewResult = {
  repositoryPath: string;
  baseRef: string;
  baseCommit: string | null;
} & (
  | { schemaVersion: 1; changedFiles: ChangedFile[]; validationResults: ValidationResult[]; success: boolean }
  | { schemaVersion: 2; scope: "staged"; changedFiles: StagedFile[]; validationResults: []; success: true }
);
