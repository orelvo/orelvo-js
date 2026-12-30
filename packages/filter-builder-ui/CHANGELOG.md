# @rfjs/filter-builder-ui

## 0.0.8

### Patch Changes

- Updated dependencies [c4b5650]
- Updated dependencies [c4b5650]
- Updated dependencies [d0366a5]
- Updated dependencies [ce1ae1b]
  - @orelvo/filter-builder@0.3.0

## 0.0.7

### Patch Changes

- 65177fd: fix(filter-builder-ui): decimals and negative numbers can be typed into numeric value and range inputs; the typed text is kept until the field loses focus. Only finite numbers reach the tree. Text that is not a number gives no value (`""`) instead of a string, and is not added to a numeric list. Emptying the minimum of a range no longer turns the maximum into the minimum. A number that JavaScript would round (an integer beyond 2^53, or too many digits) and a range with more than two parts give no value as well. Text left in a list input no longer moves to another field or operator, and Enter or comma during IME composition does not add a list item. `ValueEditor` drops rejected text when its `dataType` or `arity` changes.

## 0.0.6

### Patch Changes

- @orelvo/filter-builder@0.2.4

## 0.0.5

### Patch Changes

- @orelvo/filter-builder@0.2.3

## 0.0.4

### Patch Changes

- @orelvo/filter-builder@0.2.2

## 0.0.3

### Patch Changes

- @orelvo/filter-builder@0.2.1

## 0.0.2

### Patch Changes

- Updated dependencies [78451a2]
- Updated dependencies [78451a2]
  - @rfjs/filter-builder@0.2.0

## 0.0.1

### Patch Changes

- 11a5caa: Add the missing `"use client"` directive to the React hook modules (`useFilterTree`, `useConfigBuilder`, `useContainerBreakpoint`, `useDataSource`, `useSignatureCapture`). Importing these through a package barrel from a React Server Component (e.g. workbench's dataset explorer page) failed the Turbopack production build.
- Updated dependencies [3b4cc8f]
- Updated dependencies [f2c1372]
- Updated dependencies [d246663]
- Updated dependencies [6ee5368]
- Updated dependencies [54b3b32]
  - @rfjs/filter-builder@0.1.0
  - @rfjs/web-ui@0.1.0
