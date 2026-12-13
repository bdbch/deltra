import { packageManagerEnv } from "../ecosystems/javascript/packageManagerEnv.js";
import { spawn } from "cross-spawn";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { valid } from "semver";
import { z } from "zod";
import type { Project, Package } from "../ecosystems/javascript/readProject.js";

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
    return new Promise<{ ok: boolean; output: string }>((resolve, reject) => {
      const child = spawn(cmd, args, {
        cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 180000,
      });
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += chunk;
      });
      child.stderr.resume();
      child.on("error", () => reject(new Error("Cannot run " + cmd + ".")));
      child.on("close", (code) => resolve({ ok: code === 0, output: output.trim() }));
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
      const options = ["--tag", tag, "--registry", registry];
      const commands = {
        npm: ["publish", "./" + pkg.dir, "--tag", tag, ...route(pkg.name, registry)],
        pnpm: ["publish", "--no-git-checks", ...options],
        bun: ["publish", ...options],
        yarn:
          project.lock &&
          readFileSync(join(root, project.lock), "utf8").includes("yarn lockfile v1")
            ? ["publish", "--non-interactive", "--new-version", pkg.version, ...options]
            : ["npm", "publish", "--tag", tag],
      };
      const result = retag
        ? await run("npm", [
            "dist-tag",
            "add",
            pkg.name + "@" + pkg.version,
            tag,
            ...route(pkg.name, registry),
          ])
        : await run(tool, commands[tool], tool === "npm" ? root : cwd, {
            ...packageManagerEnv(),
            npm_config_registry: registry,
            YARN_NPM_PUBLISH_REGISTRY: registry,
          });
      if (!result.ok)
        throw new Error(
          "Could not " +
            (retag ? "set the dist-tag for " : "publish ") +
            pkg.name +
            "@" +
            pkg.version +
            ". Check permissions and rerun deltra publish.",
        );
    },
  };
}
