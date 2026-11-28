import { DataFactory } from 'rdf-data-factory';
import {
  CastError,
  CoalesceError,
  ExpressionError,
  ExtensionFunctionError,
  IncompatibleLanguageOperation,
  InError,
  InvalidArgumentTypes,
  InvalidLexicalForm,
  InvalidTimezoneCall,
  NamedNode,
  ParseError,
  RDFEqualTypeError,
  StringLiteral,
  tryOrExpressionError,
  TypeURL,
  UnboundVariableError,
} from '../../../lib';
import { EBVCoercionError } from '../../../lib/util/Errors';

const DF = new DataFactory();

describe('Errors', () => {
  describe('ExpressionError subclasses', () => {
    it.each([
      [ new InvalidLexicalForm(DF.literal('a')), 'Invalid lexical form' ],
      [ new UnboundVariableError('?a'), 'Unbound variable \'"?a"\'' ],
      [ new EBVCoercionError(new NamedNode('ex:a')), 'Cannot coerce term to EBV' ],
      [ new RDFEqualTypeError([]), 'Equality test for literals with unsupported datatypes' ],
      [ new CoalesceError([]), 'All COALESCE arguments errored' ],
      [ new InError([ new ExpressionError('apple'), new ExpressionError('pear') ]), '(apple) and (pear)' ],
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

    it('with an expression error', () => {
      expect((new ExtensionFunctionError('test', new ExpressionError('error'))).message)
        .toBe('Error thrown in test: error');
    });

    it('with other input', () => {
      expect((new ExtensionFunctionError('test', 'rate limited')).message).toBe('Error thrown in test: rate limited');
      expect((new ExtensionFunctionError('test', { message: 1 })).message)
        .toBe('Error thrown in test: [object Object]');
    });

    it('with nullish input', () => {
      expect((new ExtensionFunctionError('test', undefined)).message).toBe('Error thrown in test');
      expect((new ExtensionFunctionError('test', null)).message).toBe('Error thrown in test');
    });
  });

  describe('tryOrExpressionError', () => {
    it('should return the result of the call', () => {
      expect(tryOrExpressionError(() => 'result')).toBe('result');
    });

    it('should return an expression error with the message of what the call throws', () => {
      const result = tryOrExpressionError(() => {
        throw new Error('error');
      });
      expect(result).toBeInstanceOf(ExpressionError);
      expect(result.message).toBe('error');
    });

    it('should return an expression error for other values that the call throws', () => {
      expect(tryOrExpressionError(() => {
        // eslint-disable-next-line ts/no-throw-literal
        throw 'rate limited';
      }).message).toBe('rate limited');
      expect(tryOrExpressionError(() => {
        // eslint-disable-next-line ts/no-throw-literal
        throw undefined;
      }).message).toBe('');
    });
  });
});
