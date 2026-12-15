---
name: create-use-case
description: Create a backend use case of the Codely Atelier with its unit test and its registration in the container. Use it when a feature needs a new action on a backend module (create, find, list, confirm…), for example "add a use case to cancel an order".
---

# Create a backend use case

## 1. Name and place the use case

- Folder: `src/contexts/backend/<module>/application/<action>/`, with the action in kebab case (`create`, `find`, `list-mine`, `low-stock`).
- Class: the subject followed by the doer noun of the action, with one public method named after the verb.

| Action | Class | Method |
| --- | --- | --- |
| Create a review | `ProductReviewCreator` | `create` |
| Find an order | `OrderFinder` | `find` |
| Place an order | `OrderPlacer` | `place` |
| List the low stock | `LowStockLister` | `list` |

Read one use case of the same module before you write yours, and follow it.

## 2. Write the use case

- Receive every dependency in the constructor as a domain port (`<Aggregate>Repository`, `Clock`, `EventBus`…). Never import from `infrastructure/`.
- Receive primitives and create the value objects inside the use case.
- Read the current time from `Clock`, never with `new Date()` or `Date.now()` (`docs/architecture/domain-and-application-do-not-read-the-system-time.md`).
- Throw domain errors that extend `CodelyError` (`src/contexts/backend/<module>/domain/errors/`), never `new Error()`.
- If the aggregate records domain events, publish them after you save it:

```typescript
await this.repository.save(review);
await this.eventBus.publish(review.pullDomainEvents());
```

- Return a plain `<Name>Response` type for queries, never the aggregate.

## 3. Test it

Create `tests/backend/<module>/application/<action>/<ClassName>.spec.ts`:

- `describe("<ClassName> should", …)` and one `it` for each behavior, in present tense (`"save a review pending validation and publish that it was created"`).
- Create the ports with `Mock.create<Port>()` from `tests/shared/Mock.ts`, and use its helpers: `clock.nowShouldReturn(now)`, `repository.expectSaveToHaveBeenCalledWith(aggregate)`.
- Create the test data with the Object Mother of the module (`tests/backend/<module>/domain/<Aggregate>Mother.ts`). Create it if it does not exist yet.

## 4. Register it

Add a getter to `src/contexts/backend/shared/infrastructure/RetailContainer.ts` that creates the use case with the repositories and services of the container. Server actions in `src/app/actions/` call the use case through `retailContainer`.

## 5. Verify

```bash
npm run prep
```

It runs the type check, the linter and the unit tests. Fix every error before you finish.
