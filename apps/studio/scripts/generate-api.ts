/**
 * Writes the API contract for the client: `openapi.json` (built from the server's contracts) and
 * `src/client/api/schema.gen.ts` (its TypeScript types). `src/server/http/openapi.test.ts`
 * fails while either is out of date; run `bun run generate:api` after changing a contract.
 */
import path from "node:path";
import openapiTS, { astToString } from "openapi-typescript";
import { buildContractDocument } from "../src/server/http/openapi";

export const OPENAPI_FILE = path.resolve(import.meta.dir, "../openapi.json");
export const SCHEMA_FILE = path.resolve(import.meta.dir, "../src/client/api/schema.gen.ts");

const HEADER = "// Generated from openapi.json by `bun run generate:api`. Do not edit.\n\n";

export function serializeDocument(): string {
  return `${JSON.stringify(buildContractDocument(), null, 2)}\n`;
}

export async function generateSchema(document: string): Promise<string> {
  const ast = await openapiTS(JSON.parse(document), { alphabetize: true });
  return HEADER + astToString(ast);
}

if (import.meta.main) {
  const document = serializeDocument();
  await Bun.write(OPENAPI_FILE, document);
  await Bun.write(SCHEMA_FILE, await generateSchema(document));
  console.log(
    `wrote ${path.relative(process.cwd(), OPENAPI_FILE)}, ${path.relative(process.cwd(), SCHEMA_FILE)}`,
  );
}
