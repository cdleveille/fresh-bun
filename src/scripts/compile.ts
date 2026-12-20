// Runs `bun compile` with every uninstalled optional peer dependency marked external. Packages
// load these with `try { require(...) } catch {}`, so they're safe to skip, but the compiler
// would otherwise warn that it can't resolve them. Arguments are passed through to `bun compile`.

type LockPackage = [id: string, registry: string, meta?: { optionalPeers?: string[] }];

const lock = Bun.JSONC.parse(await Bun.file("bun.lock").text()) as {
  packages: Record<string, LockPackage>;
};
const packages = Object.values(lock.packages);

const installed = new Set(packages.map(([id]) => id.slice(0, id.lastIndexOf("@"))));
const missingOptionalPeers = new Set(
  packages.flatMap(([, , meta]) => meta?.optionalPeers ?? []).filter(name => !installed.has(name)),
);

const proc = Bun.spawn(
  [
    process.execPath,
    "compile",
    ...[...missingOptionalPeers].map(name => `--external=${name}`),
    ...process.argv.slice(2),
  ],
  { stdio: ["inherit", "inherit", "inherit"] },
);

process.exit(await proc.exited);
