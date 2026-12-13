## Grundentscheidung

TypeScript-first, Bun-powered, Node-compatible. Eine Codebase, zwei Distributionswege. Bun für Entwicklung, Package Management, Bundling und Binary-Compilation. Der Core verwendet Node.js-kompatible APIs. Die ursprüngliche Rust-Implementierung wird nicht weiterverfolgt.

## Technologie-Stack

| Bereich | Empfehlung |
| --- | --- |
| Sprache | TypeScript |
| Entwicklung und Package Manager | Bun |
| Runtime | Node.js oder Bun |
| Bundling und Compilation | bun build |
| CLI | citty |
| Prompts | @clack/prompts |
| Config | Zod, yaml |
| Versioning | semver |
| Globs | tinyglobby |
| Subprocesses | execa |
| GitHub | Octokit |
| Tests | Bun Test |
| Type Checking | tsc |
| Linting und Formatting | Oxlint, Oxfmt |
| CI | GitHub Actions |

Libraries sind Kandidaten; Kompatibilität und Maintenance prüfen.

## Distribution

### 1. npm-Package

Normales JavaScript-Package mit bin-Eintrag und Node-Shebang. Keine plattformspezifischen npm-Packages, keine Binary-Wrapper und keine Postinstall-Scripts notwendig.

```bash
bun build src/cli/index.ts --target=node --outfile=dist/cli.js
```

Installation über npm, pnpm, Yarn oder Bun. Nutzer benötigen eine unterstützte JS-Runtime.

### 2. Standalone-Binaries

```bash
bun build src/cli/index.ts --compile --outfile=dist/delt
bun build src/cli/index.ts --compile --target=bun-linux-x64 --outfile=dist/delt-linux
```

GitHub Releases stellt Executables mit eingebetteter Bun-Runtime bereit. Keine separate Node.js- oder Bun-Installation notwendig. Zielplattformen Windows, macOS und Linux; x64/ARM64 und GNU/musl entsprechend den tatsächlich unterstützten Bun-Targets validieren.

Beide Distributionen stehen allen Nutzern offen. PHP/Composer und Rust/Cargo sind spätere Ecosystem-Adapter, keine Implementierungssprachen von Delt. Externe Ecosystem-Tools bleiben für entsprechende Operationen erforderlich.

## Referenzen

- Bun Standalone Executables
- Bun Bundler
- Changesets und semantic-release als Referenzen für Release Management in TypeScript/JavaScript.

## Eigene Formatter

Built-in-Formatter in TypeScript. Eigene JS/TS-Formatter über eine versionierte API laden, ohne separate sprachübergreifende Runtime-Bridge. Externe Module, TypeScript-Loading und Dry-Run-Isolation in beiden Distributionen testen. Keine unkontrollierte Plugin-Ausführung bei garantiert nichtmutierenden Dry-Runs.

## Repository-Struktur

```
delt/
  src/
    cli/
    core/
    config/
    ecosystems/
      javascript/
    providers/
      github/
    changelog/
    migration/
  tests/
    fixtures/
    compatibility/
    e2e/
  docs/
  .github/
  package.json
  bun.lock
  tsconfig.json
```

Zunächst ein Package mit klaren Modulgrenzen. Weitere Workspace-Packages erst bei Bedarf, etwa für die öffentliche Formatter-API.

## Developer Experience

Bun für lokale Entwicklung und Tests, tsc für Type Checking, Oxlint und Oxfmt. Golden Fixtures, Snapshot- und Property-based Tests für die Release-Engine. CI testet sowohl Node.js als auch Bun; Standalone-Binaries erhalten eigene Smoke Tests.

## Abnahmekriterien

- npm-Package funktioniert unter Node.js und Bun.
- npx delt und pnpm exec delt starten die CLI ohne plattformspezifische Wrapper.
- Standalone-Binary läuft ohne separat installierte JS-Runtime.
- Beide Distributionen erzeugen identische Release-Pläne.
- Installation mit npm, pnpm, Yarn und Bun testen.
- Unterstützte Plattformen und Architekturen explizit dokumentieren.
- Eigene Formatter und Dry-Run-Garantien in beiden Distributionen validieren.

## Offene Entscheidungen

Minimale Node.js-Version, konkrete Bun-Targets, Binary-Größe und Startzeit, externe Formatter-Auflösung, Plugin-Isolation und npm-Paketname. Die Implementierung in TypeScript mit Bun und die zwei Distributionswege sind entschieden; konkrete Library-Auswahl und Plattformmatrix bleiben zu validieren.
