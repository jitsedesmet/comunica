import { DataFactory } from 'rdf-data-factory';
import {
  CastError,
  CoalesceError,
  ExpressionError,
  isExpressionError,
  ExtensionFunctionError,
  IncompatibleLanguageOperation,
  InError,
  InvalidArgumentTypes,
  InvalidLexicalForm,
  InvalidTimezoneCall,
  mapUnlessExpressionError,
  NamedNode,
  ParseError,
  RDFEqualTypeError,
  StringLiteral,
  TypeURL,
  UnboundVariableError,
  valuesOrExpressionError,
} from '../../../lib';
import { EBVCoercionError } from '../../../lib/util/Errors';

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
    it('should not be an Error', () => {
      expect(new ExpressionError('apple')).not.toBeInstanceOf(Error);
    });

    it('should have its description as message', () => {
      expect(new ExpressionError('apple').message).toBe('apple');
    });

    it('should have an empty message by default', () => {
      expect(new ExpressionError().message).toBe('');
    });

    it.each([
      [ new InvalidLexicalForm(DF.literal('a')), 'Invalid lexical form' ],
      [ new UnboundVariableError('?a', <any> {}), 'Unbound variable \'"?a"\'' ],
      [ new EBVCoercionError(new NamedNode('ex:a')), 'Cannot coerce term to EBV' ],
      [ new RDFEqualTypeError([]), 'Equality test for literals with unsupported datatypes' ],
      [ new CoalesceError([]), 'All COALESCE arguments errored' ],
      [ new InError([ new ExpressionError('apple'), false ]), '(apple) and (false)' ],
      [ new InvalidArgumentTypes([], '+', ' because'), 'Argument types not valid for operator: \'"+"\' with \'[] be' ],
      [ new CastError('a', TypeURL.XSD_INTEGER), 'Invalid cast: \'"a"\' to' ],
      [ new InvalidTimezoneCall('2000-01-01'), 'TIMEZONE call on 2000-01-01 which has no timezone' ],
      [ new IncompatibleLanguageOperation(new StringLiteral('a'), new StringLiteral('b')), 'incompatible language' ],
      [ new ParseError('a', 'date'), 'Failed to parse "a" as date.' ],
    ])('should describe %o when its message is read', (error, message) => {
      expect(error.message).toContain(message);
    });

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
