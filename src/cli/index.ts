#!/usr/bin/env node
import { defineCommand, runMain } from "citty";
import manifest from "../../package.json" with { type: "json" };

const command = defineCommand({
  meta: { name: "deltra", description: manifest.description, version: manifest.version },
});

const args = process.argv.slice(2);
await runMain(command, { rawArgs: args.length > 0 ? args : ["--help"] });
