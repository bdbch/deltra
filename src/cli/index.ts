#!/usr/bin/env node
import { defineCommand, runMain } from "citty";
import manifest from "../../package.json" with { type: "json" };
import { status } from "./status.js";
import { version } from "./version.js";
import { publishCommand } from "./publish.js";
import { releasePr } from "./releasePr.js";
import { migrateCommand } from "./migrate.js";
import { add } from "./add.js";
import { check } from "./check.js";
import { init } from "./init.js";

const command = defineCommand({
  meta: { name: "deltra", description: manifest.description, version: manifest.version },
  subCommands: {
    init,
    migrate: migrateCommand,
    check,
    add,
    status,
    version,
    publish: publishCommand,
    "release-pr": releasePr,
  },
});

const args = process.argv.slice(2);
if (args.includes("--no-color")) process.env.NO_COLOR = "1";
// Citty only forwards flags after the command name to subcommands.
const commandIndex = args.findIndex((arg) => !arg.startsWith("-"));
if (commandIndex > 0) args.unshift(...args.splice(commandIndex, 1));
await runMain(command, { rawArgs: args.length > 0 ? args : ["--help"] });
