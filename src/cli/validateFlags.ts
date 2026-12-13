/** Citty accepts unknown flags, including misspelled dry-run options. */
export function validateFlags(command: string, flags: object, rawArgs: string[]): void {
  for (const arg of rawArgs) {
    if (!arg.startsWith("--") || !Object.hasOwn(flags, arg.slice(2))) {
      throw new Error(`Unexpected argument '${arg}'. Run deltra ${command} --help.`);
    }
  }
}
