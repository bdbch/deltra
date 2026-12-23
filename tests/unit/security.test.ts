import { test, expect } from "bun:test";
import { packageManagerEnv } from "../../src/ecosystems/javascript/packageManagerEnv.js";
import { nativeRegistry, sanitizeOutput } from "../../src/publish/registry.js";
import { readProject } from "../../src/ecosystems/javascript/readProject.js";
import { project } from "../project.js";

test("scope provider credentials to the provider while keeping registry and OIDC settings", () => {
  expect(
    packageManagerEnv({
      GH_TOKEN: "dummy",
      github_token: "dummy",
      GH_ENTERPRISE_TOKEN: "dummy-ghe",
      GITHUB_ENTERPRISE_TOKEN: "dummy-ghe-2",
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
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
    "package.json": { name: "example", version: "1.0.0", publishConfig: { registry } },
  });
  const p = readProject(root);
  await expect(nativeRegistry(p).inspect(p.packages[0]!)).rejects.toThrow(
    /^Use (HTTPS for the registry of|a registry URL without credentials for) example$/,
  );
});
test("sanitize command stderr without hiding registry errors", () => {
  const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJyZXBvOm9yZy9yZXBvIn0.signaturePayload12345";
  const raw =
    "\x1b[31mnpm error\x1b[0m code E403\n" +
    "Authorization: Bearer secret-bearer-token\n" +
    "Authorization: token secret-forge-token\n" +
    "token=npm_1234567890abcdef\n" +
    "oidc=" +
    jwt +
    "\n" +
    "https://user:pass@registry.npmjs.org/\n" +
    "https://inline-url-token@registry.npmjs.org/\n" +
    "//registry.npmjs.org/:_authToken=inline-secret\n" +
    "envSecret=my-env-oidc-token\n" +
    "npm error 403 Forbidden - trusted publisher workflow mismatch";
  const clean = sanitizeOutput(raw, {
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "my-env-oidc-token",
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.actions.githubusercontent.com/",
  });
  expect(clean).not.toContain("\x1b[");
  expect(clean).not.toContain("secret-bearer-token");
  expect(clean).not.toContain("secret-forge-token");
  expect(clean).not.toContain("npm_1234567890abcdef");
  expect(clean).not.toContain(jwt);
  expect(clean).not.toContain("user:pass");
  expect(clean).not.toContain("inline-url-token");
  expect(clean).not.toContain("inline-secret");
  expect(clean).not.toContain("my-env-oidc-token");
  expect(clean).toContain("npm error code E403");
  expect(clean).toContain("trusted publisher workflow mismatch");
});
