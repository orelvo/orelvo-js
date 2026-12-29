---
"@orelvo/flow-core": patch
---

fix(flow-core): `projectFlow` keeps every branch of a condition. Branches told apart only by `sourceHandle` were merged into one when they led to the same node. Contracted edges always have their own id.
