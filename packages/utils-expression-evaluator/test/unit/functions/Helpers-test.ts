import type { ExpressionEvaluator } from '@comunica/actor-expression-evaluator-factory-default';
import { KeysExpressionEvaluator, KeysInitQuery } from '@comunica/context-entries';
import type { FunctionArgumentsCache, ISuperTypeProvider } from '@comunica/types';
import { getMockEEActionContext, getMockEEFactory, getMockExpression } from '@comunica/utils-jest';
import type { Builder } from '../../../lib';
import {
  effectiveBooleanValue,
  ExpressionError,
  InvalidLexicalForm,
  NamedNode,
  negateBooleanLiteral,
  NonLexicalLiteral,
  TypeURL,
  bool,
  declare,
  integer,
  nonLexicalComparisonHandler,
} from '../../../lib';
import { EBVCoercionError } from '../../../lib/util/Errors';

import fn = jest.fn;

describe('The function helper file', () => {
  describe('has a builder', () => {
    let builder: Builder;
    let expressionEvaluator: ExpressionEvaluator;
    let superTypeProvider: ISuperTypeProvider;
    let functionArgumentsCache: FunctionArgumentsCache;
    beforeEach(async() => {
      builder = declare('non cacheable');
      expressionEvaluator = <ExpressionEvaluator> await getMockEEFactory().run({
        algExpr: getMockExpression('true'),
        context: getMockEEActionContext(),
      }, undefined);
      superTypeProvider = expressionEvaluator.context.getSafe(KeysExpressionEvaluator.superTypeProvider);
      functionArgumentsCache = expressionEvaluator.context.getSafe(KeysInitQuery.functionArgumentsCache);
    });

    it('can only be collected once', () => {
      builder.collect();
      expect(() => builder.collect()).toThrow('only be collected once');
    });

    it('throws error when copy is not possible', () => {
      expect(() =>
        builder.copy({ from: [ 'term' ], to: [ TypeURL.XSD_STRING ]})).toThrow('types not found');
    });

    it('defines a function onUnaryTyped', () => {
      const func = fn();
      const args = [ bool(true) ];
      builder.onUnaryTyped(TypeURL.XSD_BOOLEAN, () => func).collect()
        .search(args, superTypeProvider, functionArgumentsCache)!(
        expressionEvaluator,
      )(args);
      expect(func).toHaveBeenCalledTimes(1);
    });

    it('defines a function onBoolean1', () => {
      const func = fn();
      const args = [ bool(true) ];
      builder.onBoolean1(() => func).collect()
        .search(args, superTypeProvider, functionArgumentsCache)!(
        expressionEvaluator,
      )(args);
      expect(func).toHaveBeenCalledTimes(1);
    });

    it('returns an error for non-lexical arguments', () => {
      const func = fn();
      const args = [ new NonLexicalLiteral(undefined, TypeURL.XSD_BOOLEAN, superTypeProvider, 'apple') ];
      expect(builder.onBoolean1(() => func).collect()
        .search(args, superTypeProvider, functionArgumentsCache)!(
        expressionEvaluator,
      )(args)).toBeInstanceOf(InvalidLexicalForm);
      expect(func).not.toHaveBeenCalled();
    });

    it('defines a function onTerm3', () => {
      const func = fn();
      const args = [ bool(true), bool(true), bool(true) ];
      builder.onTerm3(() => func).collect()
        .search(args, superTypeProvider, functionArgumentsCache)!(
        expressionEvaluator,
      )(args);
      expect(func).toHaveBeenCalledTimes(1);
    });
  });

  describe('nonLexicalComparisonHandler', () => {
    const getExpressionEvaluator =
      async(nonLexicalComparison = false) => <ExpressionEvaluator> await getMockEEFactory().run({
        algExpr: getMockExpression('true'),
        context: getMockEEActionContext().set(KeysExpressionEvaluator.nonLexicalComparison, nonLexicalComparison),
      }, undefined);
    let nonLexicalOperand: NonLexicalLiteral;

    beforeEach(async() => {
      nonLexicalOperand = new NonLexicalLiteral(
        undefined,
        TypeURL.XSD_INTEGER,
        <any> {},
        'abc',
      );
    });

    describe('with non-lexical operands', () => {
      it('return an error when nonLexicalComparison is false', async() => {
        const exprEval = await getExpressionEvaluator();
        expect(nonLexicalComparisonHandler(exprEval, nonLexicalOperand, integer(0))).toBeInstanceOf(InvalidLexicalForm);
      });

      it('return comparison result when nonLexicalComparison is true', async() => {
        const exprEval = await getExpressionEvaluator(true);
        expect(nonLexicalComparisonHandler(exprEval, nonLexicalOperand, integer(0))).toBe(1);
      });
    });

    describe('without non-lexical operands', () => {
      it('returns undefined', async() => {
        const exprEval = await getExpressionEvaluator();
        expect(nonLexicalComparisonHandler(exprEval, integer(0), integer(1))).toBeUndefined();
      });
    });
  });

  describe('negateBooleanLiteral', () => {
    it('negates boolean literals', () => {
      expect(negateBooleanLiteral(bool(true))).toEqual(bool(false));
      expect(negateBooleanLiteral(bool(false))).toEqual(bool(true));
    });

    it('propagates expression errors', () => {
      const error = new ExpressionError('apple');
      expect(negateBooleanLiteral(error)).toBe(error);
    });
  });

  describe('effectiveBooleanValue', () => {
    it('coerces terms', () => {
      expect(effectiveBooleanValue(bool(true))).toBe(true);
      expect(effectiveBooleanValue(integer(0))).toBe(false);
    });

    it('returns an error for terms without effective boolean value', () => {
      expect(effectiveBooleanValue(new NamedNode('ex:a'))).toBeInstanceOf(EBVCoercionError);
    });

    it('propagates expression errors', () => {
      const error = new ExpressionError('apple');
      expect(effectiveBooleanValue(error)).toBe(error);
    });

    it('does not catch errors that coercion throws', () => {
      const term = new NamedNode('ex:a');
      jest.spyOn(term, 'coerceEBV').mockImplementation(() => {
        throw new Error('pear');
      });
      expect(() => effectiveBooleanValue(term)).toThrow('pear');
    });
  });
});
