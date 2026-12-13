/**
 * The deploy action's two steps (see `action.yml`):
 *
 * - `plan`: works out the plan, writes the summary, fails on a problem before anything is built,
 *   and hands `SITE_URL` and `CONTENT_ROOT` to the build steps.
 * - `deploy`: after the builds, deploys the site and, when enabled, the studio (its D1 database,
 *   migrations, configuration and secrets), then rewrites the summary with the outcome.
 *
 * Both work the plan out the same way from the same settings, so nothing is passed between them.
 * With `dry-run`, nothing reaches Cloudflare or GitHub; the configurations are still generated.
 */
import { appendFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Cloudflare } from "./cloudflare";
import { tokenReaches } from "./github";
import { type Plan, plan } from "./plan";
import { readSettings, type Settings } from "./settings";
import { type Outcome, summary } from "./summary";
import { CONFIG_FILE, siteConfig, studioConfig, WRANGLER } from "./wrangler";

const DRY_RUN_SUBDOMAIN = "dry-run";

function cloudflare(settings: Settings): Cloudflare {
  const { CLOUDFLARE_API_TOKEN = "", CLOUDFLARE_ACCOUNT_ID = "" } = settings.values;
  return new Cloudflare(CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID);
}

async function makePlan(settings: Settings): Promise<Plan> {
  const { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID } = settings.values;
  let subdomain: string | null = null;
  if (settings.dryRun) subdomain = DRY_RUN_SUBDOMAIN;
  else if (CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID) {
    subdomain = await cloudflare(settings).workersSubdomain();
  }
  return plan({ ...settings, subdomain });
}

/**
 * The run's summary, for the author of a real deploy. A dry run (this repository's CI) prints it
 * to the log only: on the run's page it would read as if something had been deployed.
 */
async function writeSummary(settings: Settings, current: Plan, outcome: Outcome): Promise<void> {
  const text = summary(current, outcome);
  if (settings.summaryFile && !settings.dryRun) await writeFile(settings.summaryFile, text);
  else console.log(text);
}

/** Runs a command with inherited output; throws when it fails. */
async function run(command: string[], cwd: string, env: Record<string, string>): Promise<void> {
  console.log(`$ ${command.join(" ")}`);
  const proc = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${command.slice(0, 4).join(" ")} exited with ${code}`);
}

async function planStep(settings: Settings): Promise<void> {
  const current = await makePlan(settings);
  await writeSummary(settings, current, { dryRun: settings.dryRun });
  if (current.problems.length > 0) {
    for (const problem of current.problems) console.error(`::error::${problem}`);
    process.exit(1);
  }
  const env = [`SITE_URL=${current.site.url}`, `CONTENT_ROOT=${settings.contentRoot}`];
  if (current.analyticsToken) env.push(`SITE_ANALYTICS_TOKEN=${current.analyticsToken}`);
  if (settings.envFile) await appendFile(settings.envFile, `${env.join("\n")}\n`);
  if (settings.outputFile) {
    await appendFile(settings.outputFile, `studio=${current.studio ? "true" : "false"}\n`);
  }
  console.log(`site: ${current.site.url}`);
  console.log(`studio: ${current.studio ? current.studio.url : "not enabled"}`);
}

async function deployStep(settings: Settings): Promise<void> {
  const current = await makePlan(settings);
  if (current.problems.length > 0) throw new Error("the plan has problems; see the plan step");
  const wrangler = (args: string[], app: "site" | "studio", extra: string[] = []) =>
    run(
      ["npx", "--yes", WRANGLER, ...args, "--config", CONFIG_FILE, ...extra],
      join(settings.codeRoot, "apps", app),
      {
        CLOUDFLARE_API_TOKEN: settings.values.CLOUDFLARE_API_TOKEN ?? "",
        CLOUDFLARE_ACCOUNT_ID: settings.values.CLOUDFLARE_ACCOUNT_ID ?? "",
      },
    );
  const write = (app: "site" | "studio", config: Record<string, unknown>) =>
    writeFile(
      join(settings.codeRoot, "apps", app, CONFIG_FILE),
      `${JSON.stringify(config, null, 2)}\n`,
    );

  const deployed = { site: false, studio: false };
  let reaches: boolean | null = null;
  try {
    await write("site", siteConfig(current.site));
    if (!settings.dryRun) await wrangler(["deploy"], "site");
    deployed.site = true;

    const { studio } = current;
    if (studio) {
      const database = settings.dryRun
        ? { id: "00000000-0000-0000-0000-000000000000", created: false }
        : await cloudflare(settings).ensureDatabase(studio.database);
      if (database.created) console.log(`created D1 database ${studio.database}`);
      await write("studio", studioConfig(studio, database.id));
      if (!settings.dryRun) {
        // Before the code that needs them; migrations only add, so the running Worker keeps working.
        await wrangler(["d1", "migrations", "apply", "DB", "--remote"], "studio");
        const secrets = Object.fromEntries(
          studio.secrets.map((name) => [name, settings.values[name] ?? ""]),
        );
        const secretsFile = join(settings.tempDir, "studio-secrets.json");
        await writeFile(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
        try {
          await wrangler(["deploy"], "studio", ["--secrets-file", secretsFile]);
        } finally {
          await rm(secretsFile, { force: true });
        }
        reaches = await tokenReaches(
          settings.values.STUDIO_CONTENT_TOKEN ?? "",
          settings.repository,
        );
      }
      deployed.studio = true;
    }
  } finally {
    await writeSummary(settings, current, {
      dryRun: settings.dryRun,
      deployed,
      tokenReaches: reaches,
    });
  }
}

const step = process.argv[2];
const settings = readSettings(process.env);
if (step === "plan") await planStep(settings);
else if (step === "deploy") await deployStep(settings);
else throw new Error(`unknown step "${step}": plan or deploy`);
