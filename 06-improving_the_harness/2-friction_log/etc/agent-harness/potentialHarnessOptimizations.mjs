import { createHash, randomUUID } from "node:crypto";
import {
	mkdir,
	readFile,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import { hostname } from "node:os";
import path from "node:path";
import process from "node:process";

export const queueHeader = `# Potential harness optimizations

This file is the shared queue of reproducible friction found by agents while working in this repository. Add entries with \`npm run harness:optimization:add -- --model "<model>" "What happened and what would prevent it"\`. Never include secrets, credentials, personal data, or raw environment dumps.

`;

const optimizationIdPattern = /^harness-opt-[a-f0-9]{12}$/;
const lockRetryDelayInMilliseconds = 25;
const lockRetryLimit = 80;
const staleLockAgeInMilliseconds = 30_000;
const currentHostname = hostname();

function normalizeDescription(description) {
	const normalizedDescription = description.replaceAll(/\s+/g, " ").trim();

	if (normalizedDescription.length < 20) {
		throw new Error(
			"Describe both the friction and what would prevent it using at least 20 characters.",
		);
	}

	if (normalizedDescription.length > 1_000) {
		throw new Error(
			"Keep the harness optimization description below 1,000 characters.",
		);
	}

	return normalizedDescription;
}

function normalizeMetadata(value, label) {
	const normalizedValue = value.replaceAll(/\s+/g, " ").trim();

	if (normalizedValue.length === 0) {
		throw new Error(`${label} cannot be empty.`);
	}

	if (normalizedValue.length > 100) {
		throw new Error(`${label} must be 100 characters or fewer.`);
	}

	return normalizedValue;
}

function createOptimizationId(description) {
	const digest = createHash("sha256")
		.update(description.toLocaleLowerCase("en"))
		.digest("hex")
		.slice(0, 12);

	return `harness-opt-${digest}`;
}

function escapeMarkdown(text) {
	return text.replaceAll("\\", "\\\\").replaceAll(/([`*_[\]<>])/g, "\\$1");
}

function renderOptimization({ id, detectedAt, model, user, description }) {
	return `<!-- potential-harness-optimization:start ${id} -->

## ${id}

${detectedAt} - ${escapeMarkdown(model)} - ${escapeMarkdown(user)}

${escapeMarkdown(description)}

<!-- potential-harness-optimization:end ${id} -->
`;
}

async function sleep(milliseconds) {
	await new Promise((resolve) => {
		setTimeout(resolve, milliseconds);
	});
}

function isLockOwner(value) {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof value.token === "string" &&
		value.token.length > 0 &&
		Number.isInteger(value.pid) &&
		value.pid > 0 &&
		typeof value.hostname === "string" &&
		value.hostname.length > 0 &&
		Number.isFinite(value.acquiredAt)
	);
}

function parseLockOwner(contents) {
	try {
		const owner = JSON.parse(contents);

		return isLockOwner(owner) ? owner : undefined;
	} catch (error) {
		if (error instanceof SyntaxError) {
			return undefined;
		}

		throw error;
	}
}

async function readLockSnapshot(lockFilePath) {
	try {
		const contents = await readFile(lockFilePath, "utf8");
		const lockStats = await stat(lockFilePath);

		return {
			exists: true,
			owner: parseLockOwner(contents),
			device: lockStats.dev,
			inode: lockStats.ino,
			modifiedAt: lockStats.mtimeMs,
		};
	} catch (error) {
		if (error.code === "ENOENT") {
			return { exists: false };
		}

		throw error;
	}
}

function isSameLock(firstSnapshot, secondSnapshot) {
	if (!firstSnapshot.exists || !secondSnapshot.exists) {
		return false;
	}

	if (
		firstSnapshot.owner !== undefined ||
		secondSnapshot.owner !== undefined
	) {
		return firstSnapshot.owner?.token === secondSnapshot.owner?.token;
	}

	return (
		firstSnapshot.device === secondSnapshot.device &&
		firstSnapshot.inode === secondSnapshot.inode &&
		firstSnapshot.modifiedAt === secondSnapshot.modifiedAt
	);
}

function isLockOwnerActive(owner) {
	if (owner.hostname !== currentHostname) {
		return true;
	}

	try {
		process.kill(owner.pid, 0);

		return true;
	} catch (error) {
		if (error.code === "ESRCH") {
			return false;
		}

		if (error.code === "EPERM") {
			return true;
		}

		throw error;
	}
}

export async function removeStaleLock(lockFilePath) {
	const observedLock = await readLockSnapshot(lockFilePath);

	if (!observedLock.exists) {
		return false;
	}

	const acquiredAt =
		observedLock.owner?.acquiredAt ?? observedLock.modifiedAt;

	if (Date.now() - acquiredAt <= staleLockAgeInMilliseconds) {
		return false;
	}

	if (
		observedLock.owner !== undefined &&
		isLockOwnerActive(observedLock.owner)
	) {
		return false;
	}

	const currentLock = await readLockSnapshot(lockFilePath);

	if (!isSameLock(observedLock, currentLock)) {
		return false;
	}

	if (
		currentLock.owner !== undefined &&
		isLockOwnerActive(currentLock.owner)
	) {
		return false;
	}

	try {
		await unlink(lockFilePath);

		return true;
	} catch (error) {
		if (error.code === "ENOENT") {
			return false;
		}

		throw error;
	}
}

async function acquireLock(lockFilePath, attemptsRemaining = lockRetryLimit) {
	const owner = {
		token: randomUUID(),
		pid: process.pid,
		hostname: currentHostname,
		acquiredAt: Date.now(),
	};

	try {
		await writeFile(lockFilePath, JSON.stringify(owner), {
			flag: "wx",
			mode: 0o600,
		});

		return owner;
	} catch (error) {
		if (error.code !== "EEXIST") {
			throw error;
		}

		if (attemptsRemaining <= 1) {
			throw new Error(
				`Could not acquire the harness optimizations lock at ${lockFilePath}.`,
				{ cause: error },
			);
		}

		await removeStaleLock(lockFilePath);
		await sleep(lockRetryDelayInMilliseconds);
	}

	return acquireLock(lockFilePath, attemptsRemaining - 1);
}

async function assertLockOwnership(lockFilePath, ownerToken) {
	const currentLock = await readLockSnapshot(lockFilePath);

	if (currentLock.owner?.token !== ownerToken) {
		throw new Error(
			`Lost ownership of the harness optimizations lock at ${lockFilePath}; queue write aborted.`,
		);
	}
}

async function writeQueueAtomically(filePath, queue, lockFilePath, ownerToken) {
	const temporaryFilePath = `${filePath}.${ownerToken}.tmp`;
	let operationError;

	try {
		await writeFile(temporaryFilePath, queue, { flag: "wx" });
		await assertLockOwnership(lockFilePath, ownerToken);
		await rename(temporaryFilePath, filePath);
	} catch (error) {
		operationError = error;
	}

	if (operationError === undefined) {
		return;
	}

	let cleanupError;

	try {
		await unlink(temporaryFilePath);
	} catch (error) {
		if (error.code !== "ENOENT") {
			cleanupError = error;
		}
	}

	if (cleanupError !== undefined) {
		throw new AggregateError(
			[operationError, cleanupError],
			`Could not atomically write the queue at ${filePath}.`,
			{
				cause: operationError,
			},
		);
	}

	throw operationError;
}

async function releaseLock(lockFilePath, ownerToken) {
	const currentLock = await readLockSnapshot(lockFilePath);

	if (!currentLock.exists) {
		return;
	}

	if (currentLock.owner?.token !== ownerToken) {
		throw new Error(
			`Cannot release a harness optimizations lock owned by another writer at ${lockFilePath}.`,
		);
	}

	await unlink(lockFilePath);
}

export async function withQueueLock(filePath, operation) {
	await mkdir(path.dirname(filePath), { recursive: true });

	const lockFilePath = `${filePath}.lock`;
	const lockOwner = await acquireLock(lockFilePath);
	let operationResult;
	let operationError;
	let cleanupError;

	try {
		operationResult = await operation({
			ownerToken: lockOwner.token,
			writeQueue: async (queue) =>
				writeQueueAtomically(
					filePath,
					queue,
					lockFilePath,
					lockOwner.token,
				),
		});
	} catch (error) {
		operationError = error;
	}

	try {
		await releaseLock(lockFilePath, lockOwner.token);
	} catch (error) {
		cleanupError = error;
	}

	if (operationError !== undefined) {
		throw operationError;
	}

	if (cleanupError !== undefined) {
		throw cleanupError;
	}

	return operationResult;
}

async function readQueue(filePath) {
	try {
		return await readFile(filePath, "utf8");
	} catch (error) {
		if (error.code === "ENOENT") {
			return queueHeader;
		}

		throw error;
	}
}

export async function addPotentialHarnessOptimization({
	filePath,
	description,
	model,
	user,
	now = new Date(),
}) {
	const normalizedDescription = normalizeDescription(description);
	const normalizedModel = normalizeMetadata(model, "Model");
	const normalizedUser = normalizeMetadata(user, "User");
	const id = createOptimizationId(normalizedDescription);
	const detectedAt = now.toISOString();

	return withQueueLock(filePath, async ({ writeQueue }) => {
		const queue = await readQueue(filePath);
		const startMarker = `<!-- potential-harness-optimization:start ${id} -->`;

		if (queue.includes(startMarker)) {
			return { added: false, id };
		}

		const entrySeparator = queue.endsWith("\n\n") ? "" : "\n";

		await writeQueue(
			`${queue}${entrySeparator}${renderOptimization({
				id,
				detectedAt,
				model: normalizedModel,
				user: normalizedUser,
				description: normalizedDescription,
			})}`,
		);

		return { added: true, id };
	});
}

export async function removePotentialHarnessOptimization({ filePath, id }) {
	if (!optimizationIdPattern.test(id)) {
		throw new Error(`Invalid harness optimization id: ${id}.`);
	}

	return withQueueLock(filePath, async ({ writeQueue }) => {
		const queue = await readQueue(filePath);
		const startMarker = `<!-- potential-harness-optimization:start ${id} -->`;
		const endMarker = `<!-- potential-harness-optimization:end ${id} -->`;
		const startIndex = queue.indexOf(startMarker);

		if (startIndex === -1) {
			return false;
		}

		const endMarkerIndex = queue.indexOf(endMarker, startIndex);

		if (endMarkerIndex === -1) {
			throw new Error(
				`Harness optimization ${id} has no closing marker.`,
			);
		}

		let endIndex = endMarkerIndex + endMarker.length;

		if (queue.slice(endIndex, endIndex + 2) === "\n\n") {
			endIndex += 2;
		} else if (queue[endIndex] === "\n") {
			endIndex += 1;
		}

		await writeQueue(
			`${queue.slice(0, startIndex)}${queue.slice(endIndex)}`,
		);

		return true;
	});
}
