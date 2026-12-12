import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, readdir, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../", import.meta.url)), execute = promisify(execFile);
let directory: string, production: any, routed: any, staging: any;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("NODE_") && !key.startsWith("STAGING_")));
async function compose(files: string[], credentials = true) {
  return execute(process.env.CHOREQUEST_TEST_DOCKER || "docker", ["compose", "--profile", "tools", "--project-name", "chorequest-phase8b-static", "--env-file", resolve(directory, "empty.env"),
    ...files.flatMap(file => ["-f", resolve(root, file)]), "config", "--format", "json"], { cwd: directory, windowsHide: true, timeout: 15000, env: {
      ...env, ...(credentials ? { NODE_SECRET_KEY: "production-static-fixture-only", NODE_VAPID_CONTACT: "mailto:fixture@example.invalid", STAGING_SECRET_KEY: "staging-static-fixture-only", STAGING_ADMIN_PASSWORD: "FixturePassword42" } : {}),
    } });
}
beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), "chorequest-phase8b-static-"));
  await writeFile(resolve(directory, "empty.env"), "", { mode: 0o600 });
  production = JSON.parse((await compose(["docker-compose.yml"])).stdout);
  routed = JSON.parse((await compose(["docker-compose.yml", "server/compose.production-proxy.yml"])).stdout);
  staging = JSON.parse((await compose(["server/compose.staging.yml"])).stdout);
}, 45000);
afterAll(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

it("builds staging and production from the same canonical Node runtime/provisioner targets", () => {
  for (const config of [production, staging]) {
    expect(resolve(config.services.app.build.context)).toBe(resolve(root));
    expect(config.services.app.build).toMatchObject({ dockerfile: "Dockerfile", target: "runtime" });
    expect(config.services.provision.build.target).toBe("provisioner");
    expect(config.services.provision.build.dockerfile).toBe("Dockerfile");
    expect(config.services.app.entrypoint ?? null).toBeNull();
    expect(config.services.app.command ?? null).toBeNull();
  }
});
it("uses private named production storage and loopback 8124 without inheriting Python or staging state", () => {
  const app = production.services.app;
  expect(app.ports).toEqual([expect.objectContaining({ host_ip: "127.0.0.1", target: 8122, published: "8124", protocol: "tcp" })]);
  expect(app.container_name).toBeUndefined();
  expect(app.volumes.map((v: any) => [v.type, v.source, v.target])).toEqual([["volume", "database", "/app/data"], ["volume", "uploads", "/app/data/uploads"]]);
  for (const config of [production, staging]) {
    expect(config.services.app).toMatchObject({ read_only: true, init: true, cap_drop: ["ALL"], security_opt: ["no-new-privileges:true"] });
    expect(config.services.provision).toMatchObject({ profiles: ["tools"], network_mode: "none" });
    for (const v of Object.values(config.volumes) as any[]) expect(v.external ?? false).toBe(false);
  }
  expect(production.networks.application.external ?? false).toBe(false);
  expect(production.networks).not.toHaveProperty("proxy");
  expect(app.environment).toMatchObject({ DATABASE_URL: "file:/app/data/chorequest.db", COOKIE_SECURE: "true", INITIAL_ADMIN_PASSWORD: "", INITIAL_ADMIN_USERNAME: "Admin" });
  expect(app.environment).not.toHaveProperty("PYTHONPATH");
});
it("keeps external proxy attachment opt-in with a unique new upstream identity", () => {
  expect(routed.networks.proxy).toMatchObject({ external: true, name: "proxy" });
  expect(routed.services.app.networks.proxy.aliases).toContain("chorequest-node-production-app");
  expect(routed.services.app.volumes).toEqual(production.services.app.volumes);
  expect(routed.services.app.environment).toEqual(production.services.app.environment);
  expect(routed.services.app.ports).toEqual(production.services.app.ports);
});
it("refuses canonical production configuration without its required private settings", async () => {
  await expect(compose(["docker-compose.yml"], false)).rejects.toMatchObject({ code: 1 });
});
it("prevents reintroduction of a Python application, stale static bundle or second Docker build", async () => {
  for (const path of ["backend/main.py", "backend/auth.py", "requirements.txt", "tests/test_initial_admin_setup.py", "static/index.html", "server/Dockerfile.node", "server/Dockerfile.node.dockerignore"])
    await expect(access(resolve(root, path))).rejects.toThrow();
  let legacy: string[] = [];
  try { legacy = await readdir(resolve(root, "backend"), { recursive: true }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  expect(legacy.filter(path => path.endsWith(".py"))).toEqual([]);
  const dockerfile = await readFile(resolve(root, "Dockerfile"), "utf8"), ignore = await readFile(resolve(root, ".dockerignore"), "utf8");
  const stages = [...dockerfile.matchAll(/^FROM (.+)$/gm)].map(m => m[1]);
  expect(stages.filter(s => !s.startsWith("server-build ")).every(s => s.startsWith("node:22-bookworm-slim "))).toBe(true);
  expect(dockerfile).not.toMatch(/pip install|uvicorn|COPY backend|FROM python/);
  expect(dockerfile).toContain('CMD ["node", "server/dist/server.js"]');
  expect(dockerfile).toContain("COPY --from=frontend-build --chown=node:node /build/frontend/dist ./static/");
  expect(dockerfile).toContain("USER node"); expect(dockerfile).toContain("HEALTHCHECK");
  expect(ignore.startsWith("#")).toBe(true); expect(ignore).toMatch(/^\*\*\r?$/m);
  for (const path of [".venv", "data", "backups", "staging-private", "**/*.diff", "**/.env", "**/*.db"]) expect(ignore).toContain(path);
  expect(ignore).not.toMatch(/^!.*(?:backend|tests|legacy_python|\.env|data|backups)/m);
  expect((await readdir(resolve(root, "server/tests/fixtures/legacy_python"))).filter(p => p.endsWith(".py")).sort()).toEqual(["__init__.py", "maintenance.py", "models.py", "schemas.py"]);
  const manifest = await readFile(resolve(root, "server/tests/fixtures/legacy_python/requirements.txt"), "utf8");
  expect(manifest).not.toMatch(/fastapi|uvicorn|pydantic-settings|pywebpush/i);
});
it("retains frozen contract provenance and CI coverage for both deployment configurations", async () => {
  const fixtures = resolve(root, "server/tests/fixtures"), provenance = JSON.parse(await readFile(resolve(fixtures, "legacy_python/provenance.json"), "utf8"));
  expect(provenance.commit).toBe("1c6ec8fcb7abe7a0b18194dd6750860b4b83c943");
  expect(Object.keys(provenance.original_sha256)).toHaveLength(44);
  expect(JSON.parse(await readFile(resolve(fixtures, "legacy-business-contracts.json"), "utf8")).length).toBeGreaterThan(90);
  const workflow = await readFile(resolve(root, ".github/workflows/node-migration.yml"), "utf8");
  expect(workflow).toContain("deployment: [staging, production]");
  expect(workflow).toContain("tests/fixtures/legacy_python/requirements.txt");
  expect(workflow).not.toContain("../requirements.txt");
  expect(workflow).toContain('"backend/**", "static/**", "requirements.txt"');
  const smoke = await readFile(resolve(root, "server/scripts/docker-smoke.mjs"), "utf8");
  expect(smoke).toContain("['python','python3','uvicorn']");
  expect(smoke).toContain("await assert.rejects(access('/app/backend'))");
});
