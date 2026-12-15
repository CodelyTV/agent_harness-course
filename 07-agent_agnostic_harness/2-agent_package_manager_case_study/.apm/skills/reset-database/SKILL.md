---
name: reset-database
description: Reset the local PostgreSQL database of the Codely Atelier to the schema and seed data. Use it when the local data is in an unexpected state, after a change to database/schema.sql or database/seed.sql, or when the integration tests need a clean retail_test database.
---

# Reset the local database

The database runs in Docker (`compose.yml`) on port `55432`. Every command below works only on that local container: never point them to another database.

## 1. Start PostgreSQL

```bash
npm run db:up
```

## 2. Reset the database that you need

| Database | When | Command |
| --- | --- | --- |
| `retail` (the app) | The local data is broken, or `schema.sql`/`seed.sql` changed | `npm run db:reset` |
| `retail_test` (integration tests) | Before `npm run test:integration`, or after a schema change | `npm run db:test:reset` |

`db:reset` drops every table, creates the schema again and loads `database/seed.sql`. The data that you created by hand is lost: tell the user before you run it if they did not ask for a reset.

## 3. Verify

```bash
docker compose exec -T postgres psql -U retail -d retail -c "select count(*) from products"
```

The seed loads 10 products. If the count is not 10, read the output of the reset: an error in `schema.sql` stops the seed.
