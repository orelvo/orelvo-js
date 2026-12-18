import { typeTransfer } from '../filter/matchQuery';
import type { BooleanFilterOperator, ValueType, ObjectData } from '../types';
import { resolvePath } from '../path/resolve';
import { BOOLEAN_OPERATORS, assertOperator } from './operators';

export class BooleanMatch {
    isMatch = false;
    validPath = true;
    matchs: boolean[] = [];
    private missing: boolean;
    values: boolean[];
    targets: boolean[];
    constructor(
        private field: string,
        private operator: BooleanFilterOperator,
        value: ValueType,
        private data: ObjectData,
    ) {
        // 使用共用的路徑解析函數
        // isnull/isnotnull never cast (SQL tests `#>> path is null`), so they must not throw on uncastable text.
        const nullCheck = operator === 'isnull' || operator === 'isnotnull';
        const target = resolvePath(this.data, this.field);
        if (target === undefined) {
            this.validPath = false;
        }
        // A stored "true" is text, not a boolean: it never matches, and never throws.
        // A stored array is not a boolean: it is never spread into its elements.
    const all: unknown[] = [target];
        const targets = (nullCheck ? all : all.filter((i) => typeof i === 'boolean')) as boolean[];
        const transVals = (Array.isArray(value) ? value : [value]).map((i) =>
            (nullCheck ? i : typeTransfer(i, 'boolean')),
        );
        this.values = transVals;
        this.targets = targets;
        this.missing = target === null || target === undefined;
        if (this.missing) {
            this.targets = [];
        }
        assertOperator('boolean', this.operator, BOOLEAN_OPERATORS);
        this.isMatch = this[this.operator as Exclude<typeof this.operator, 'exists'>]();
    }

    private eq() {
        this.matchs = this.values.reduce(
            (pre, cur) => {
                let isMatch = false;
                const targetMatchs = this.targets.reduce(
                    (tarPre, target) => {
                        const isTargetMatch = target == cur;
                        if (isTargetMatch) tarPre.push(isTargetMatch);
                        return tarPre;
                    },
                    <boolean[]>[],
                );
                isMatch =
                    this.targets.length > 0 &&
                    targetMatchs.length == this.targets.length;
                if (isMatch) pre.push(cur);
                return pre;
            },
            <boolean[]>[],
        );
        return this.matchs.length == this.values.length;
    }

    private neq() {
        this.matchs = this.values.filter(
            (value) => !this.targets.includes(value),
        );
        return this.matchs.length === this.values.length;
    }
    private terms() {
        this.matchs = this.targets.filter((target) => this.values.includes(target));
        return this.matchs.length > 0;
    }
    // A stored [] is a value: only a missing key and null are null, as in SQL.
    private isnull() {
        return this.missing;
    }
    private isnotnull() {
        return !this.isnull();
    }
}
