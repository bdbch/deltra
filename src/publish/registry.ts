import { packageManagerEnv } from "../ecosystems/javascript/packageManagerEnv.js";
import { spawn } from "cross-spawn";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { valid } from "semver";
import { z } from "zod";
import type { Project, Package } from "../ecosystems/javascript/readProject.js";

/** Redact credentials and bound command error output before surfacing it in CI logs. */
export function sanitizeOutput(text: string, env: NodeJS.ProcessEnv = process.env): string {
  let clean = stripVTControlCharacters(text).trim();
  if (!clean) return "";
  for (const [key, value] of Object.entries(env)) {
    if (
      !value ||
      value.length < 6 ||
      !/(token|secret|password|_auth)/i.test(key) ||
      /(url|path|file|type|dir|home|name)$/i.test(key)
    )
      continue;
    clean = clean.replaceAll(value, "[REDACTED]");
  }
  clean = clean
    .replace(/(https?:\/\/)[^/\s@]+@/gi, "$1[REDACTED]@")
    .replace(/(authorization\s*:\s*(?:bearer|basic|token)\s+)\S+/gi, "$1[REDACTED]")
    .replace(/(\bbearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, "$1[REDACTED]")
    .replace(/\bnpm_[A-Za-z0-9]{10,}/g, "[REDACTED]")
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,})/g, "[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED]")
    .replace(/((?:_authToken|_auth|npmAuthToken|authToken)\s*[:=]\s*)\S+/gi, "$1[REDACTED]");
  if (clean.length > 2000) return "...(truncated)\n" + clean.slice(-2000);
  return clean;
}

const metadata = z.object({
  versions: z.union([z.array(z.string()), z.string().transform((s) => [s])]),
  "dist-tags": z.record(z.string(), z.string()),
});
export type Registry = {
  inspect: (
    pkg: Package,
  ) => Promise<{ versions: string[]; tags: Record<string, string>; registry: string }>;
  write: (pkg: Package, registry: string, tag: string, retag: boolean) => Promise<void>;
};

export function nativeRegistry(project: Project): Registry {
  const { root, publisher: tool } = project;
  function run(
    cmd: string,
    args: string[],
    cwd = root,
    env: NodeJS.ProcessEnv = packageManagerEnv(),
  ) {
    return new Promise<{ ok: boolean; output: string; error: string }>((resolve, reject) => {
      const child = spawn(cmd, args, {
        cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 180000,
      });
      let output = "";
      let error = "";
      child.stdout.on("data", (chunk) => {
        output += chunk;
      });
      child.stderr.on("data", (chunk) => {
        error += chunk;
        if (error.length > 65536) error = error.slice(-65536);
      });
      child.on("error", () => reject(new Error("Cannot run " + cmd + ".")));
      child.on("close", (code) =>
        resolve({ ok: code === 0, output: output.trim(), error: error.trim() }),
      );
    });
  }
  function route(name: string, registry: string) {
    const scope = name.startsWith("@") ? name.split("/")[0] : undefined;
    return ["--registry", registry, ...(scope ? ["--" + scope + ":registry=" + registry] : [])];
  }
  const configs = new Map<string, string>();
  async function config(key: string) {
    if (!configs.has(key)) {
      const result = await run("npm", ["config", "get", key]);
      if (!result.ok) throw new Error("Cannot read npm registry settings.");
      configs.set(key, result.output === "undefined" ? "" : result.output);
    }
    return configs.get(key)!;
  }
  return {
    async inspect(pkg) {
      const scope = pkg.name.startsWith("@") ? pkg.name.split("/")[0] : undefined;
      const scoped =
        scope && !pkg.data.publishConfig?.registry ? await config(scope + ":registry") : "";
      const registry = pkg.data.publishConfig?.registry || scoped || (await config("registry"));
      if (!URL.canParse(registry)) throw new Error("Invalid registry for " + pkg.name);
      const url = new URL(registry);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw new Error("Use a registry URL without credentials for " + pkg.name);
      if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        throw new Error("Use HTTPS for the registry of " + pkg.name);
      const flags = route(pkg.name, registry);
      const view = (name: string) =>
        run("npm", ["view", name, "versions", "dist-tags", "--json", "--prefer-online", ...flags]);
      let result = await view(pkg.name);
      // Without a latest dist-tag, npm view can exit successfully with empty output.
      if (result.ok && !result.output) {
        const tags = await run("npm", ["dist-tag", "ls", pkg.name, ...flags]);
        const version = tags.output
          .split("\n")
          .map((line) => line.split(": ")[1])
          .find((v) => v && valid(v));
        if (!tags.ok || !version) throw new Error("Cannot resolve published tags for " + pkg.name);
        result = await view(pkg.name + "@" + version);
        if (!result.ok) throw new Error("Cannot resolve published versions for " + pkg.name);
      }
      let value;
      try {
        value = JSON.parse(result.output);
      } catch {
        throw new Error("Invalid npm response for " + pkg.name + ". Check registry access.");
      }
      if (!result.ok) {
        if (
          value?.error?.code === "E404" &&
          !/no match|no matching|version not found/i.test(value.error.summary ?? "")
        )
          return { versions: [], tags: {}, registry };
        throw new Error(
          "Registry lookup failed for " + pkg.name + ". Check authentication and network access.",
        );
      }
      const info = metadata.safeParse(value);
      if (!info.success) throw new Error("Incomplete registry metadata for " + pkg.name);
      return { versions: info.data.versions, tags: info.data["dist-tags"], registry };
    },
    async write(pkg, registry, tag, retag) {
      const cwd = join(root, pkg.dir);
      if (readFileSync(join(cwd, "package.json"), "utf8") !== pkg.source)
        throw new Error("Manifest changed: " + pkg.name);
      if (retag) {
        const env = packageManagerEnv();
        const result = await run(
          "npm",
          ["dist-tag", "add", pkg.name + "@" + pkg.version, tag, ...route(pkg.name, registry)],
          root,
          env,
        );
        if (!result.ok) {
          const detail = sanitizeOutput(result.error || result.output, env);
          throw new Error(
            "Could not set the dist-tag for " +
              pkg.name +
              "@" +
              pkg.version +
              ". Check permissions and rerun deltra publish." +
              (detail ? "\n" + detail : ""),
          );
        }
        return;
      }
      const isYarnV1 =
        project.tool === "yarn" &&
        !!project.lock &&
        readFileSync(join(root, project.lock), "utf8").includes("yarn lockfile v1");
      const provenance = pkg.data.publishConfig?.provenance ?? project.config.publish?.provenance;
      const env: NodeJS.ProcessEnv = {
        ...packageManagerEnv(),
        npm_config_registry: registry,
        YARN_NPM_PUBLISH_REGISTRY: registry,
      };
      const provenanceFlags =
        provenance === true
          ? ["--provenance"]
          : provenance === false && tool === "npm"
            ? ["--no-provenance"]
            : [];
      if (provenance === false && tool === "pnpm") {
        delete env.NPM_CONFIG_PROVENANCE;
        env.npm_config_provenance = "false";
      }
      let result: { ok: boolean; output: string; error: string };
      if (tool === "npm" && project.tool !== "npm") {
        const packDir = mkdtempSync(join(tmpdir(), "deltra-pack-"));
        try {
          const ignoreScripts = /^true$/i.test(
            env.npm_config_ignore_scripts ?? env.NPM_CONFIG_IGNORE_SCRIPTS ?? "",
          );
          const packArgs =
            project.tool === "pnpm"
              ? ["pack", "--pack-destination", packDir]
              : project.tool === "bun"
                ? [
                    "pm",
                    "pack",
                    "--destination",
                    packDir,
                    ...(ignoreScripts ? ["--ignore-scripts"] : []),
                  ]
                : isYarnV1
                  ? ["pack", "--filename", join(packDir, "package.tgz")]
                  : ["pack", "--out", join(packDir, "package.tgz")];
          const packed = await run(project.tool, packArgs, cwd, env);
          if (!packed.ok) {
            const detail = sanitizeOutput(packed.error || packed.output, env);
            throw new Error(
              "Could not pack " +
                pkg.name +
                "@" +
                pkg.version +
                " with " +
                project.tool +
                "." +
                (detail ? "\n" + detail : ""),
            );
          }
          const archive = readdirSync(packDir).find((file) => file.endsWith(".tgz"));
          if (!archive)
            throw new Error(
              "Could not find packed archive for " + pkg.name + "@" + pkg.version + ".",
            );
          result = await run(
            "npm",
            [
              "publish",
              join(packDir, archive),
              "--tag",
              tag,
              ...provenanceFlags,
              ...route(pkg.name, registry),
            ],
            root,
            env,
          );
        } finally {
          rmSync(packDir, { recursive: true, force: true });
        }
      } else {
        const options = ["--tag", tag, "--registry", registry];
        const commands = {
          npm: [
            "publish",
            "./" + pkg.dir,
            "--tag",
            tag,
            ...provenanceFlags,
            ...route(pkg.name, registry),
          ],
          pnpm: ["publish", "--no-git-checks", ...options, ...provenanceFlags],
          bun: ["publish", ...options],
          yarn: isYarnV1
            ? ["publish", "--non-interactive", "--new-version", pkg.version, ...options]
            : ["npm", "publish", "--tag", tag],
        };
        result = await run(tool, commands[tool], tool === "npm" ? root : cwd, env);
      }
      if (!result.ok) {
        const detail = sanitizeOutput(result.error || result.output, env);
        throw new Error(
          "Could not publish " +
            pkg.name +
            "@" +
            pkg.version +
            ". Check permissions and rerun deltra publish." +
            (detail ? "\n" + detail : ""),
        );
      }
    },
  };
}
