import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { removePotentialHarnessOptimization } from "./potentialHarnessOptimizations.mjs";

const repoRoot = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
const filePath = path.join(
	repoRoot,
	".agents",
	"potential-harness-optimizations.md",
);
const args = process.argv.slice(2);

if (args[0] === "--") {
	args.shift();
}

const [id, ...unexpectedArguments] = args;

if (id === undefined || unexpectedArguments.length > 0) {
	console.error(
		"Usage: npm run harness:optimization:remove -- <harness-optimization-id>",
	);
	process.exitCode = 2;
} else {
	try {
		const removed = await removePotentialHarnessOptimization({
			filePath,
			id,
		});

		if (removed) {
			process.stdout.write(`✓ Removed ${id}\n`);
		} else {
			console.error(`Harness optimization not found: ${id}`);
			process.exitCode = 1;
		}
	} catch (error) {
		console.error(error.message);
		process.exitCode = 2;
	}
}
