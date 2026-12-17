import { ParamBuilder } from '../param-builder';
import { buildFilterGroup } from '../engine';
import type { FilterGroup } from '../types';
import type { ColumnConfig } from './config';
import { makeColumnLeafRenderer, type ColumnCondition } from './leaf';

export function buildColumnQuery(
  config: ColumnConfig,
  group: FilterGroup<ColumnCondition>,
  options: { paramOffset?: number } = {},
): { where: string; values: unknown[] } {
  const params = new ParamBuilder(options.paramOffset);
  const where = buildFilterGroup(group, makeColumnLeafRenderer(config), params);
  return { where, values: params.values };
}
