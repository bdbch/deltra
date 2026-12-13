import {
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join, dirname, relative, isAbsolute, resolve } from "node:path";

/** Compare every input before replacing files. Restore applied edits on failure. */
export class FileSet {
  private originals = new Map<string, Buffer | null>();
  private edits = new Map<string, Buffer | null>();
  constructor(private root: string) {
    this.root = resolve(root);
  }
  get paths() {
    return [...this.edits.keys()];
  }
  private current(path: string) {
    const full = join(this.root, path);
    const rel = relative(this.root, full);
    if (!rel || rel.startsWith("..") || isAbsolute(rel))
      throw new Error("Invalid project path: " + path);
    for (let dir = dirname(full); dir !== this.root; dir = dirname(dir)) {
      if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink())
        throw new Error("Linked directory: " + dir);
    }
    const stat = lstatSync(full, { throwIfNoEntry: false });
    if (!stat) return null;
    if (!stat.isFile()) throw new Error("Expected a file: " + path);
    return readFileSync(full);
  }
  read(path: string) {
    if (!this.originals.has(path)) this.originals.set(path, this.current(path));
    return this.originals.get(path)!;
  }
  get(path: string) {
    return this.edits.has(path) ? this.edits.get(path)! : this.read(path);
  }
  set(path: string, value: string | Buffer | null) {
    const original = this.read(path);
    const data = typeof value === "string" ? Buffer.from(value) : value;
    if (data === original || (original && data && original.equals(data))) this.edits.delete(path);
    else this.edits.set(path, data);
  }
  private verify(path: string, expected: Buffer | null) {
    const actual = this.current(path);
    if (expected === null ? actual !== null : !actual?.equals(expected))
      throw new Error("File changed during planning: " + path);
  }
  verifyInputs() {
    for (const [path, expected] of this.originals) this.verify(path, expected);
  }
  apply() {
    const applied: string[] = [];
    const created = new Set<string>();
    const replace = (path: string, data: Buffer | null) => {
      const full = join(this.root, path);
      if (data === null) return unlinkSync(full);
      const dir = dirname(full);
      if (mkdirSync(dir, { recursive: true })) created.add(dir);
      const temp = full + "." + randomUUID() + ".tmp";
      try {
        writeFileSync(temp, data, {
          flag: "wx",
          mode: lstatSync(full, { throwIfNoEntry: false })?.mode,
        });
        renameSync(temp, full);
      } finally {
        if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
      }
    };
    this.verifyInputs();
    try {
      for (const [path, data] of this.edits) {
        this.verify(path, this.originals.get(path)!);
        replace(path, data);
        applied.push(path);
      }
    } catch (error) {
      const failures = [];
      for (const path of applied.reverse()) {
        try {
          this.verify(path, this.edits.get(path)!);
          replace(path, this.originals.get(path)!);
        } catch {
          failures.push(path);
        }
      }
      for (const dir of created) {
        try {
          rmdirSync(dir);
        } catch {
          /* A concurrent writer may have added a file. */
        }
      }
      if (failures.length)
        throw new Error(
          "Could not restore " + failures.join(", ") + ". Check these files before retrying.",
        );
      throw error;
    }
  }
}
