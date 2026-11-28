import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import { ActionContext } from '@comunica/core';
import { ExpressionError, InvalidArgumentTypes } from '@comunica/utils-expression-evaluator';
import { ExpressionFunctionBase, TermFunctionBase } from '../lib/implementation/Core';

describe('TermFunctionBase', () => {
  const term1: any = { expressionType: 'term', value: 1 };
  const term2: any = { expressionType: 'term', value: 2 };
  const operator: any = { expressionType: 'operator' };
  let context: any;
  let concreteFunction: jest.Mock;
  let func: TermFunctionBase;

  beforeEach(() => {
    context = new ActionContext({
      [KeysExpressionEvaluator.superTypeProvider.name]: 'SUPER',
      [KeysInitQuery.functionArgumentsCache.name]: 'CACHE',
    });
    concreteFunction = jest.fn(() => (args: any[]) => ({ result: args }));
    func = new TermFunctionBase({
      arity: 2,
      operator: <any> 'op',
      overloads: <any> { search: jest.fn(() => concreteFunction) },
    });
  });

  describe('evaluateArgumentsDirectly', () => {
    it('should return undefined for evaluators that cannot evaluate directly', () => {
      expect(TermFunctionBase.evaluateArgumentsDirectly([ term1 ], <any> { context }, <any> {})).toBeUndefined();
    });

    it('should evaluate all arguments directly if possible', () => {
      const exprEval: any = { context, evaluateDirectly: jest.fn(arg => arg) };
      expect(TermFunctionBase.evaluateArgumentsDirectly([ term1, term2 ], exprEval, <any> 'MAPPING'))
        .toEqual([ term1, term2 ]);
      expect(exprEval.evaluateDirectly).toHaveBeenCalledWith(term1, 'MAPPING');
    });

    it('should return undefined if an argument cannot be evaluated directly', () => {
      const exprEval: any = { context, evaluateDirectly: jest.fn(arg => arg === operator ? undefined : arg) };
      expect(TermFunctionBase.evaluateArgumentsDirectly([ term1, operator ], exprEval, <any> {})).toBeUndefined();
    });

    it('should return the first error without evaluating the next arguments', () => {
      const error = new ExpressionError('unbound');
      const exprEval: any = { context, evaluateDirectly: jest.fn(arg => arg === term1 ? error : arg) };
      expect(TermFunctionBase.evaluateArgumentsDirectly([ term1, operator ], exprEval, <any> {})).toBe(error);
      expect(exprEval.evaluateDirectly).toHaveBeenCalledTimes(1);
    });
  });

  describe('evaluateArguments', () => {
    it('should evaluate arguments directly if possible', async() => {
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(arg => arg),
        evaluatorExpressionEvaluation: jest.fn(),
      };
      await expect(ExpressionFunctionBase.evaluateArguments([ term1, term2 ], exprEval, <any> {}))
        .resolves.toEqual([ term1, term2 ]);
      expect(exprEval.evaluatorExpressionEvaluation).not.toHaveBeenCalled();
    });

    it('should evaluate arguments asynchronously otherwise', async() => {
      const error = new ExpressionError('first');
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(() => undefined),
        evaluatorExpressionEvaluation: jest.fn(async arg => arg === operator ? error : arg),
      };
      await expect(ExpressionFunctionBase.evaluateArguments([ term1, operator ], exprEval, <any> {}))
        .resolves.toBe(error);
    });
  });

  describe('apply', () => {
    it('should apply on arguments that are evaluated directly', async() => {
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(arg => arg),
        evaluatorExpressionEvaluation: jest.fn(),
      };
      await expect(func.apply({ args: [ term1, term2 ], exprEval, mapping: <any> {}}))
        .resolves.toEqual({ result: [ term1, term2 ]});
      expect(exprEval.evaluatorExpressionEvaluation).not.toHaveBeenCalled();
    });

    it('should apply on arguments that are evaluated asynchronously otherwise', async() => {
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(() => undefined),
        evaluatorExpressionEvaluation: jest.fn(async() => term2),
      };
      await expect(func.apply({ args: [ operator, term1 ], exprEval, mapping: <any> {}}))
        .resolves.toEqual({ result: [ term2, term2 ]});
    });

    it('should return the error of an argument that is evaluated directly', async() => {
      const error = new ExpressionError('unbound');
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(arg => arg === term2 ? error : arg),
      };
      await expect(func.apply({ args: [ term1, term2 ], exprEval, mapping: <any> {}})).resolves.toBe(error);
      expect(concreteFunction).not.toHaveBeenCalled();
    });

    it('should return the error of the first erroring argument that is evaluated asynchronously', async() => {
      const error = new ExpressionError('first');
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(() => undefined),
        evaluatorExpressionEvaluation: jest.fn(async arg => arg === term1 ? term1 : error),
      };
      await expect(func.apply({ args: [ term1, operator, term2 ], exprEval, mapping: <any> {}})).resolves.toBe(error);
      expect(concreteFunction).not.toHaveBeenCalled();
    });

    it('should reject on errors that evaluating arguments throws', async() => {
      const exprEval: any = {
        context,
        evaluateDirectly: jest.fn(() => {
          throw new Error('programming error');
        }),
      };
      await expect(func.apply({ args: [ term1 ], exprEval, mapping: <any> {}})).rejects.toThrow('programming error');
    });
  });

  describe('applyOnTerms', () => {
    it('should search an overload with the entries of the context', () => {
      const exprEval: any = { context };
      expect(func.applyOnTerms([ term1 ], exprEval)).toEqual({ result: [ term1 ]});
      expect((<any> func).overloads.search).toHaveBeenCalledWith([ term1 ], 'SUPER', 'CACHE');
    });

    it('should return an error if no overload accepts the arguments', () => {
      (<any> func).overloads.search.mockReturnValue(undefined);
      expect(func.applyOnTerms([ term1 ], <any> { context })).toBeInstanceOf(InvalidArgumentTypes);
    });
  });
});
