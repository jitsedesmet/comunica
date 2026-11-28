import type { ComunicaDataFactory, IExpressionEvaluator } from '@comunica/types';
import { BindingsFactory } from '@comunica/utils-bindings-factory';
import { ExpressionError, UnboundVariableError } from '@comunica/utils-expression-evaluator';
import {
  getMockEEActionContext,
  getMockEEFactory,
  termInt,
  makeAggregate,
} from '@comunica/utils-jest';
import type * as RDF from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import { AggregateEvaluator } from '../lib';

const DF = <ComunicaDataFactory> new DataFactory();
const BF = new BindingsFactory(DF);

class EmptyEvaluator extends AggregateEvaluator {
  public constructor(evaluator: IExpressionEvaluator, distinct: boolean, throwError = false) {
    super(evaluator, distinct, throwError);
  }

  public putTerm(_: RDF.Term): void {
    // Empty
  }

  protected termResult(): RDF.Term | undefined {
    return undefined;
  }
}

describe('aggregate evaluator', () => {
  it('handles errors using async evaluations', async() => {
    const temp = await getMockEEFactory().run({
      algExpr: makeAggregate('sum').expression,
      context: getMockEEActionContext(),
    }, undefined);
    let first = true;
    temp.evaluate = async() => {
      if (first) {
        first = false;
        throw new Error('We only want the first to succeed');
      }
      return termInt('1');
    };
    const evaluator: AggregateEvaluator = new EmptyEvaluator(temp, false);
    await Promise.all([ evaluator.putBindings(BF.bindings()), evaluator.putBindings(BF.bindings()) ]);
    await expect(evaluator.result()).resolves.toBeUndefined();
  });

  describe('with an evaluator that returns expression errors', () => {
    let evaluator: IExpressionEvaluator;

    beforeEach(async() => {
      evaluator = await getMockEEFactory().run({
        algExpr: makeAggregate('sum').expression,
        context: getMockEEActionContext(),
      }, undefined);
    });

    it('skips unbound variables', async() => {
      jest.spyOn(evaluator, 'evaluate').mockResolvedValue(new UnboundVariableError('?x', BF.bindings()));
      const aggregator = new EmptyEvaluator(evaluator, false, true);
      const putTerm = jest.spyOn(aggregator, 'putTerm');
      await aggregator.putBindings(BF.bindings());
      expect(putTerm).not.toHaveBeenCalled();
    });

    it('has no result for other errors', async() => {
      jest.spyOn(evaluator, 'evaluate').mockResolvedValue(new ExpressionError('apple'));
      const aggregator = new EmptyEvaluator(evaluator, false);
      await aggregator.putBindings(BF.bindings());
      await expect(aggregator.result()).resolves.toBeUndefined();
    });

    it('throws other errors if it should throw errors', async() => {
      jest.spyOn(evaluator, 'evaluate').mockResolvedValue(new ExpressionError('apple'));
      await expect(new EmptyEvaluator(evaluator, false, true).putBindings(BF.bindings())).rejects.toThrow('apple');
    });
  });
});
