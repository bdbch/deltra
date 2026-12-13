import { test, expect } from "bun:test";
import { packageManagerEnv } from "../../src/ecosystems/javascript/packageManagerEnv.js";
import { nativeRegistry } from "../../src/publish/registry.js";
import { readProject } from "../../src/ecosystems/javascript/readProject.js";
import { project } from "../project.js";

test("scope GitHub credentials to the provider while keeping registry and OIDC settings", () => {
  expect(
    packageManagerEnv({
      GH_TOKEN: "dummy",
      github_token: "dummy",
      NODE_AUTH_TOKEN: "npm",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "oidc",
    }),
  ).toEqual({ NODE_AUTH_TOKEN: "npm", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "oidc" });
});
test.each([
  "http://registry.invalid",
  "https://user:dummy@registry.invalid",
  "https://registry.invalid/?token=dummy",
])("reject unsafe registry URLs before lookup", async (registry) => {
  const { root } = project({
    "package.json": { name: "example", version: "1.0.0", publishConfig: { registry } },
  });
  const p = readProject(root);
  await expect(nativeRegistry(p).inspect(p.packages[0]!)).rejects.toThrow(
    /^Use (HTTPS for the registry of|a registry URL without credentials for) example$/,
  );
});
