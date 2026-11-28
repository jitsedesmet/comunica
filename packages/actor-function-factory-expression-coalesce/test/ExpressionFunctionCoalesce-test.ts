import { BindingsFactory } from '@comunica/utils-bindings-factory';
import { CoalesceError } from '@comunica/utils-expression-evaluator';
import { getMockInternalEvaluator } from '@comunica/utils-jest';
import { DataFactory } from 'rdf-data-factory';
import { ExpressionFunctionCoalesce } from '../lib/ExpressionFunctionCoalesce';

const BF = new BindingsFactory(new DataFactory());

describe('ExpressionFunctionCoalesce', () => {
  it('returns an error without arguments', async() => {
    await expect(new ExpressionFunctionCoalesce().apply({
      args: [],
      mapping: BF.bindings(),
      exprEval: getMockInternalEvaluator(),
    })).resolves.toBeInstanceOf(CoalesceError);
  });
});
