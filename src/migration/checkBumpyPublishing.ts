import { z } from "zod";
import type { Project } from "../ecosystems/javascript/readProject.js";

const options = z.record(z.string(), z.unknown());

/** Bumpy lets ** cross a scope separator even within a pattern segment. */
export function checkBumpyPublishing(project: Project, source: string, warnings: string[]) {
  const { packages } = z
    .object({ packages: z.record(z.string(), options).default({}) })
    .parse(JSON.parse(source));
  const rules = Object.entries(packages).map(([pattern, value]) => {
    const expression = pattern
      .split(/(\*\*|\*)/)
      .map((piece) =>
        piece === "**" ? ".*" : piece === "*" ? "[^/]*" : piece.replace(/[^\w-]/g, "\\$&"),
      )
      .join("");
    return { match: new RegExp("^" + expression + "$"), value };
  });
  const blocked: string[] = [];
  for (const pkg of project.packages) {
    const rule = Object.hasOwn(packages, pkg.name)
      ? packages[pkg.name]
      : rules.find((r) => r.match.test(pkg.name))?.value;
    const config = { ...rule, ...options.optional().parse(pkg.data.bumpy) };
    if (pkg.publishable && (config.skipNpmPublish || config.publishCommand)) blocked.push(pkg.name);
    if (Object.keys(config).length)
      warnings.push(
        "Review Bumpy settings for " + pkg.name + ": " + Object.keys(config).join(", "),
      );
  }
  if (blocked.length)
    throw new Error(
      "Bumpy disables default npm publishing for " +
        blocked.join(", ") +
        ". Add these packages to publish.exclude in deltra.yaml before migrating.",
    );
}
