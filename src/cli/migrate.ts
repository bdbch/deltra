import { action, preview } from "./action.js";
import { migrate } from "../migration/migrate.js";
export const migrateCommand = action(
  "migrate",
  "Import pending Changesets or Bumpy releases.",
  { from: { type: "string", description: "changesets or bumpy." }, "dry-run": preview },
  (root, args) =>
    migrate(
      root,
      args.from,
      !!args["dry-run"],
      !!process.stdin.isTTY && !args.json && !process.env.CI,
    ),
);
