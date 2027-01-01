import { Ajv } from "ajv";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { reviewRepository } from "../src/core.js";

it("validates real Git changes against the published v1 consumer contract", async () => {
  const schema = JSON.parse(readFileSync(new URL("../schema/review-v1.json", import.meta.url), "utf8"));
  const valid = new Ajv().compile(schema);
  const root = mkdtempSync(join(tmpdir(), "inspector fixture "));
  const git = (...args: string[]) => execFileSync("git", args, {cwd:root});
  try {
    git("init", "-q");
    writeFileSync(join(root,"old name.txt"), "original\n");
    writeFileSync(join(root,"binary.bin"), Buffer.from([0,1,2]));
    git("add", ".");
    git("-c","user.name=Fixture","-c","user.email=fixture@example.invalid",
        "-c","commit.gpgsign=false","commit","-qm","fixture");
    git("mv","old name.txt","new name.txt");
    writeFileSync(join(root,"binary.bin"), Buffer.from([0,1,3]));
    writeFileSync(join(root,"large.txt"), "row\n".repeat(400000));
    git("add", "large.txt");
    const json = await reviewRepository({repositoryPath:root,format:"json"});
    const report = JSON.parse(json);
    expect(valid(report),JSON.stringify(valid.errors)).toBe(true);
    expect(report.changedFiles).toEqual([
      {path:"binary.bin",status:"modified"},
      {path:"large.txt",status:"added"},
      {path:"new name.txt",previousPath:"old name.txt",status:"renamed"},
    ]);
    expect(json.length).toBeLessThan(4096);
    expect(valid({...report,schemaVersion:2})).toBe(false);
    expect(valid({...report,changedFiles:[{path:"x",status:"unknown"}]})).toBe(false);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

it("reports staged changes on an unborn branch and keeps the worktree contract independent", async () => {
  const validator = (version: number) => new Ajv().compile(JSON.parse(
    readFileSync(new URL(`../schema/review-v${version}.json`, import.meta.url), "utf8"),
  ));
  const validV1 = validator(1);
  const validV2 = validator(2);
  const root = mkdtempSync(join(tmpdir(), "index fixture "));
  try {
    execFileSync("git", ["init", "-q", root]);
    writeFileSync(join(root, "local.txt"), "private draft");
    const request = { repositoryPath: root, format: "json" } as const;
    const staged = async () => JSON.parse(await reviewRepository({ ...request, scope: "staged" }));
    expect((await staged()).changedFiles).toEqual([]);
    execFileSync("git", ["-C", root, "add", "--intent-to-add", "local.txt"]);
    expect((await staged()).changedFiles).toEqual([]);
    writeFileSync(join(root, "new file.txt"), "staged");
    execFileSync("git", ["-C", root, "add", "new file.txt"]);
    const report = await staged();
    expect(validV2(report), JSON.stringify(validV2.errors)).toBe(true);
    expect(report.baseCommit).toBeNull();
    expect(report.changedFiles).toEqual([{ path: "new file.txt", status: "added" }]);
    expect(validV1(report)).toBe(false);
    expect(validV2({ ...report, changedFiles: [{ path: "draft", status: "untracked" }] })).toBe(false);
    const worktree = JSON.parse(await reviewRepository({ ...request, scope: "worktree" }));
    expect(validV1(worktree)).toBe(true);
    expect(worktree.changedFiles).toHaveLength(2);
    expect(validV2(worktree)).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
