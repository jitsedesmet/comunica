import { DataFactory } from 'rdf-data-factory';
import {
  ExpressionError,
  isExpressionError,
  ExtensionFunctionError,
  InvalidArgumentTypes,
  InvalidLexicalForm,
  mapUnlessExpressionError,
  NamedNode,
  rethrowUnlessExpressionError,
  throwIfExpressionError,
  valuesOrExpressionError,
} from '../../../lib';

const DF = new DataFactory();

describe('Errors', () => {
  describe('isExpressionError', () => {
    it('on ExpressionError subclass', () => {
      expect(isExpressionError(new InvalidLexicalForm(DF.literal('foo')))).toBe(true);
    });

    it('on ExpressionError', () => {
      expect(isExpressionError(new ExpressionError('apple'))).toBe(true);
    });

    it('on plain Error', () => {
      expect(isExpressionError(new Error('foo'))).toBe(false);
    });

    it('on a term', () => {
      expect(isExpressionError(new NamedNode('ex:a'))).toBe(false);
    });
  });

  describe('rethrowUnlessExpressionError', () => {
    it('should return expression errors', () => {
      const error = new ExpressionError('apple');
      expect(rethrowUnlessExpressionError(error)).toBe(error);
    });

    it('should rethrow other errors', () => {
      expect(() => rethrowUnlessExpressionError(new Error('pear'))).toThrow('pear');
    });
  });

  describe('throwIfExpressionError', () => {
    it('should throw expression errors', () => {
      expect(() => throwIfExpressionError(new ExpressionError('apple'))).toThrow('apple');
    });

    it('should return other values', () => {
      const term = new NamedNode('ex:a');
      expect(throwIfExpressionError(term)).toBe(term);
    });
  });

  describe('mapUnlessExpressionError', () => {
    it('should map values', () => {
      expect(mapUnlessExpressionError(1, value => value + 1)).toBe(2);
    });

    it('should propagate expression errors', () => {
      const error = new ExpressionError('apple');
      expect(mapUnlessExpressionError(error, () => 2)).toBe(error);
    });
  });

  describe('valuesOrExpressionError', () => {
    it('should return the values without expression errors', () => {
      const values = [ new NamedNode('ex:a'), new NamedNode('ex:b') ];
      expect(valuesOrExpressionError(values)).toBe(values);
    });

    it('should return the first expression error', () => {
      const error = new ExpressionError('apple');
      expect(valuesOrExpressionError([ new NamedNode('ex:a'), error, new ExpressionError('pear') ])).toBe(error);
    });
  });

  describe('ExpressionError', () => {
    it('should describe arguments that cannot be serialized to JSON', () => {
      expect(new InvalidArgumentTypes(<any> [ 1n ], '+').message)
        .toBe(`Argument types not valid for operator: '"+"' with '1`);
    });
  });

  describe('ExtensionFunctionError', () => {
    it('with Error', () => {
      expect((new ExtensionFunctionError('test', new Error('error'))).message)
        .toContain('Error thrown in test: error');
    });

    it('with Error without backtrace', () => {
      const error = new Error('error');
      error.stack = undefined;
      expect((new ExtensionFunctionError('test', error)).message).toBe('Error thrown in test: error');
    });

    it('with other input', () => {
      expect((new ExtensionFunctionError('test', 'error')).message).toBe('Error thrown in test');
    });
  });
});
