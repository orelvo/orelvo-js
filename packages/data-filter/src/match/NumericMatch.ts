import { typeTransfer } from '../filter/matchQuery';
import type { NumericFilterOperator, ValueType, ObjectData } from '../types';
import { resolvePath } from '../path/resolve';
import { NUMERIC_OPERATORS, assertOperator } from './operators';

export class NumericMatch {
    isMatch = false;
    validPath = true;
    matchs: number[] = [];
    private missing: boolean;
    targets: number[];
    values: number[];
    constructor(
        private field: string,
        private operator: NumericFilterOperator,
        value: ValueType,
        private data: ObjectData,
    ) {
        // isnull/isnotnull never cast (SQL tests `#>> path is null`), so they must not throw on uncastable text.
        const nullCheck = operator === 'isnull' || operator === 'isnotnull';
        const target = resolvePath(this.data, this.field);
        if (target === undefined) {
            this.validPath = false;
        }
        const targetVals = (Array.isArray(value) ? value : [value]).map((i) =>
            (nullCheck ? i : typeTransfer(i, 'number')),
        ) as number[];
        this.values = targetVals;
        // A stored "30" is text, not a number: it never matches, and never throws.
        // A stored array is not a number: it is never spread into its elements.
    const targets: unknown[] = [target];
        this.targets = (nullCheck ? targets : targets.filter((i) => typeof i === 'number')) as number[];
        this.missing = target === null || target === undefined;
        if (this.missing) {
            this.targets = [];
        }
        assertOperator('numeric', this.operator, NUMERIC_OPERATORS);
        this.isMatch = this[this.operator as Exclude<typeof this.operator, 'exists'>]();
    }

    private eq() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target == cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 &&
                    targetMatchs.length == this.targets.length;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <number[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount == this.values.length;
    }

    private neq() {
        // NaN-safe (parity with DateMatch.neq): an unparseable filter value
        // never counts as "absent", so a garbage value does not silently match.
        this.matchs = this.values.filter(
            // `==`, not includes(): a bigint value equals the number it stands for.
            (value) => !Number.isNaN(value) && !this.targets.some((target) => target == value),
        );
        return this.matchs.length === this.values.length;
    }

    // A stored [] is a value: only a missing key and null are null, as in SQL.
    private isnull() {
        return this.missing;
    }

    private isnotnull() {
        return !this.isnull();
    }

    private gt() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target > cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch = targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <number[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    private gte() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target >= cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch = targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <number[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    private lt() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target < cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch = targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <number[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    private lte() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target <= cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch = targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <number[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    private range() {
        if (this.values.length !== 2) {
            throw new Error(
                `[data-filter] range operator requires exactly 2 values, received ${this.values.length}`,
            );
        }
        // The bounds are taken as given, like BETWEEN: [40, 1] matches nothing.
        const [lo, hi] = this.values;
        this.matchs = this.targets.filter(
            (target) => target >= lo && target <= hi,
        );
        return this.matchs.length > 0;
    }

    private terms() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target == cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch = targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <number[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }
}
