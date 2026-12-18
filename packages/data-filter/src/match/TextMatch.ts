import { typeTransfer } from '../filter/matchQuery';
import type { TextFilterOperator, ValueType, ObjectData } from '../types';
import { resolvePath } from '../path/resolve';
import { STRING_OPERATORS, assertOperator } from './operators';

/** JS `<` compares UTF-16 units, which puts an emoji before U+FFFF; code points do not. */
export function compareCodePoints(a: string, b: string): number {
    for (let i = 0; ; ) {
        const x = a.codePointAt(i);
        const y = b.codePointAt(i);
        if (x === undefined || y === undefined) return (x === undefined ? 0 : 1) - (y === undefined ? 0 : 1);
        if (x !== y) return x - y;
        i += x > 0xffff ? 2 : 1;
    }
}

export class TextMatch {
    isMatch = false;
    validPath = true;
    matchs: string[] = [];
    private missing: boolean;
    targets: string[];
    values: string[];
    constructor(
        private field: string,
        private operator: TextFilterOperator,
        value: ValueType,
        private data: ObjectData,
    ) {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const target = resolvePath(this.data, this.field);
        if (target === undefined) {
            this.validPath = false;
        }
        const targetVals: string[] = (Array.isArray(value) ? value : [value]).map((i) => typeTransfer(i, 'string') as string);
        this.values = targetVals;
        // A stored 7 is a number, not text: it never matches, and never throws.
        // isnull / isnotnull look at whatever is stored.
        const nullCheck = operator === 'isnull' || operator === 'isnotnull';
        // A stored array is not a string: it is never spread into its elements.
    const targets: unknown[] = [target];
        this.targets = (nullCheck ? targets : targets.filter((i) => typeof i === 'string')) as string[];
        this.missing = target === null || target === undefined;
        if (this.missing) {
            this.targets = [];
        }
        assertOperator('string', this.operator, STRING_OPERATORS);
        this.isMatch = this[this.operator as Exclude<typeof this.operator, 'exists'>]();
    }

    // Text orders by code point, like PostgreSQL under COLLATE "C" and like Go.
    private some(test: (order: number) => boolean) {
        const [value] = this.values;
        this.matchs = this.targets.filter((target) => test(compareCodePoints(target, value)));
        return this.matchs.length > 0;
    }

    private gt() {
        return this.some((order) => order > 0);
    }

    private gte() {
        return this.some((order) => order >= 0);
    }

    private lt() {
        return this.some((order) => order < 0);
    }

    private lte() {
        return this.some((order) => order <= 0);
    }

    private range() {
        if (this.values.length !== 2) {
            throw new Error(
                `[data-filter] range operator requires exactly 2 values, received ${this.values.length}`,
            );
        }
        const [lo, hi] = this.values;
        this.matchs = this.targets.filter(
            (target) => compareCodePoints(target, lo) >= 0 && compareCodePoints(target, hi) <= 0,
        );
        return this.matchs.length > 0;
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
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount == this.values.length;
    }

    private neq() {
        // Matches only when every filter value is ABSENT from the resolved
        // targets. On a single-value field this is a plain "not equal"; on an
        // array/wildcard field it correctly rejects rows that contain the value
        // (the old `!eq()` used forall semantics and wrongly matched a present
        // value). Consistent with the other Match classes.
        this.matchs = this.values.filter(
            (value) => !this.targets.includes(value),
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

    private contains() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target.includes(cur);
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    // Case-insensitive `contains`. Same contains-any semantics as `contains`
    // (match if any target substring-contains any value), but both sides are
    // lower-cased before comparison. Operands are coerced with `String(...)`
    // first so a numeric/boolean/date value never throws. See issues #268/#266.
    private icontains() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const needle = String(cur).toLowerCase();
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = String(target)
                            .toLowerCase()
                            .includes(needle);
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    // Case-insensitive equality (mirror of `eq`, both sides `String(...)`-coerced
    // then lower-cased so non-string operands never throw). #268/#279/#266.
    private ieq() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const needle = String(cur).toLowerCase();
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = String(target).toLowerCase() == needle;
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
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount == this.values.length;
    }

    // Case-insensitive inequality (mirror of `neq`, both sides `String(...)`-coerced
    // then lower-cased so non-string operands never throw).
    private ineq() {
        const lowerTargets = this.targets.map((t) => String(t).toLowerCase());
        this.matchs = this.values.filter(
            (value) => !lowerTargets.includes(String(value).toLowerCase()),
        );
        return this.matchs.length === this.values.length;
    }

    // Case-insensitive prefix match (mirror of `startswith`, both sides
    // `String(...)`-coerced then lower-cased so non-string operands never throw).
    private istartswith() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const needle = String(cur).toLowerCase();
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = String(target)
                            .toLowerCase()
                            .startsWith(needle);
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    // Case-insensitive suffix match (mirror of `endswith`, both sides
    // `String(...)`-coerced then lower-cased so non-string operands never throw).
    private iendswith() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const needle = String(cur).toLowerCase();
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = String(target)
                            .toLowerCase()
                            .endsWith(needle);
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    private startswith() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        // Compare literally; the value may contain regex
                        // metacharacters and must not be treated as a pattern.
                        const isTargetMatch = target.startsWith(cur);
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }

    private endswith() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        // Compare literally; the value may contain regex
                        // metacharacters and must not be treated as a pattern.
                        const isTargetMatch = target.endsWith(cur);
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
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
                const isMatch =
                    this.targets.length > 0 && targetMatchs.length > 0;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <string[]>[],
        );
        const isMatchCount = this.matchs.length;
        return isMatchCount > 0;
    }
}
