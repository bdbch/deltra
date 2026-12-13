import { existsSync, readFileSync, realpathSync, lstatSync } from "node:fs";
import { join, resolve } from "node:path";
import { globSync } from "tinyglobby";
import { parse } from "yaml";
import { z } from "zod";
import { validateProjectRoot } from "./validateProjectRoot.js";

const patterns = z.array(z.string().min(1));
const deps = z.record(z.string(), z.string());
const manifest = z.looseObject({
  name: z.string().optional(),
  version: z.string().optional(),
  private: z.boolean().optional(),
  workspaces: z.union([patterns, z.looseObject({ packages: patterns })]).optional(),
  packageManager: z.string().optional(),
  publishConfig: z
    .looseObject({
      registry: z.string().optional(),
      tag: z.string().optional(),
      access: z.enum(["public", "restricted"]).optional(),
      provenance: z.boolean().optional(),
    })
    .optional(),
  dependencies: deps.optional(),
  optionalDependencies: deps.optional(),
  peerDependencies: deps.optional(),
  devDependencies: deps.optional(),
});

export function discover(root: string) {
  validateProjectRoot(root);
  function read(dir: string) {
    const path = join(root, dir, "package.json");
    if (
      lstatSync(path).isSymbolicLink() ||
      realpathSync(path) !== resolve(realpathSync(root), dir, "package.json")
    )
      throw new Error("Linked manifest: " + path);
    const source = readFileSync(path, "utf8");
    try {
      return { dir, source, data: manifest.parse(JSON.parse(source)) };
    } catch (error) {
      throw new Error(path + ": " + String(error));
    }
  }
  const rootPackage = existsSync(join(root, "package.json")) ? read(".") : undefined;
  const data = rootPackage?.data;
  const pnpm = join(root, "pnpm-workspace.yaml");
  const workspace = existsSync(pnpm)
    ? z
        .looseObject({ packages: patterns.optional() })
        .parse(parse(readFileSync(pnpm, "utf8")) ?? {})
    : undefined;
  const globs =
    workspace?.packages ??
    (Array.isArray(data?.workspaces) ? data.workspaces : data?.workspaces?.packages);
  const locks = {
    pnpm: "pnpm-lock.yaml",
    yarn: "yarn.lock",
    bun: existsSync(join(root, "bun.lockb")) ? "bun.lockb" : "bun.lock",
    npm: existsSync(join(root, "npm-shrinkwrap.json"))
      ? "npm-shrinkwrap.json"
      : "package-lock.json",
  };
  const manager =
    data?.packageManager?.split("@")[0] ??
    (workspace
      ? "pnpm"
      : (Object.keys(locks).find((k) => existsSync(join(root, locks[k as keyof typeof locks]))) ??
        "npm"));
  const tool = z.enum(["npm", "bun", "pnpm", "yarn"]).parse(manager);
  const lock = locks[tool];
  const paths = (globs ?? []).map((pattern) => {
    const value = pattern.replace(/^!/, "").replace(/^\.\//, "").replace(/\/+$/, "");
    if (value.startsWith("/") || value.includes("\\") || value.split("/").includes(".."))
      throw new Error("Invalid workspace path: " + pattern);
    return (pattern.startsWith("!") ? "!" : "") + value + "/package.json";
  });
  const files = paths.length
    ? globSync(paths, {
        cwd: root,
        ignore: ["**/node_modules/**", "**/.git/**", "**/.jj/**"],
        followSymbolicLinks: false,
        onlyFiles: true,
      })
    : [];
  const children = files
    .filter((path) => path !== "package.json")
    .sort()
    .map((path) => read(path.slice(0, -"/package.json".length)));
  return {
    rootPackage,
    children,
    monorepo: !!(workspace || globs),
    tool,
    lock: existsSync(join(root, lock)) ? lock : undefined,
  };
}
