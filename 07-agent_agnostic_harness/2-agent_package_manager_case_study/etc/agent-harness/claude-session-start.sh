#!/usr/bin/env bash
set -euo pipefail

if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
	exit 0
fi

install_skills() {
	if ! command -v apm >/dev/null; then
		echo "[claude-session-start] Install APM to load the project skills." >&2
		return 0
	fi

	apm install --frozen --target claude >&2 ||
		echo "[claude-session-start] APM failed. Project skills may be missing or out of date." >&2
}

if [[ "${CLAUDE_CODE_REMOTE:-}" != "true" ]]; then
	if ! command -v jq >/dev/null; then
		echo "[claude-session-start] Install jq to locate the session worktree." >&2
		exit 0
	fi
	if ! session_directory="$(jq -er '.cwd | strings | select(length > 0)')" ||
		! repository_root="$(git -C "$session_directory" rev-parse --show-toplevel)"; then
		echo "[claude-session-start] Cannot locate the session worktree. Skipping skill installation." >&2
		exit 0
	fi
	cd "$repository_root"
	install_skills
	exit 0
fi

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

start_postgres() {
	if ! docker info >/dev/null 2>&1; then
		(dockerd >/tmp/dockerd.log 2>&1 &)
		for _ in $(seq 1 30); do
			docker info >/dev/null 2>&1 && break
			sleep 1
		done
	fi
	docker compose up postgres -d
	npm run db:reset
}

npm ci
install_skills
start_postgres || echo "[claude-session-start] PostgreSQL did not start: see /tmp/dockerd.log and run make db" >&2
