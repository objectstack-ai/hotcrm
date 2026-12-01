---
---

Test only, nothing ships: the #673 timeline-actor test in `test/global-actions.test.ts` now runs each activity action on each target as its own case instead of 15 runs inside one, so a slow CI shard no longer pushes it past the 5-second test timeout (#2884).
