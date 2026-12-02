import { userInfo } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { addPotentialHarnessOptimization } from "./potentialHarnessOptimizations.mjs";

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

function extractOption(name) {
	const optionIndex = args.indexOf(name);

	if (optionIndex === -1) {
		return undefined;
	}

	const value = args[optionIndex + 1];

	if (value === undefined || value.startsWith("--")) {
		throw new Error(`Missing value for ${name}.`);
	}

	args.splice(optionIndex, 2);

	return value;
}

let model;
let user;

try {
	model = extractOption("--model");
	user = extractOption("--user") ?? userInfo().username;
} catch (error) {
	console.error(error.message);
	process.exitCode = 2;
}

const description = args.join(" ");

if (process.exitCode === undefined) {
	if (
		model === undefined ||
		args.some((argument) => argument.startsWith("--"))
	) {
		console.error(
			'Usage: npm run harness:optimization:add -- --model "<model>" [--user "<user>"] "<what happened and what would prevent it>"',
		);
		process.exitCode = 2;
	} else {
		try {
			const result = await addPotentialHarnessOptimization({
				filePath,
				description,
				model,
				user,
			});

			process.stdout.write(
				`${result.added ? "✓ Added" : "Already present:"} ${result.id}\n`,
			);
		} catch (error) {
			console.error(error.message);
			process.exitCode = 2;
		}
	}
}
