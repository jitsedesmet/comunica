import {
  ExpressionError,
  isExpressionError,
  mapUnlessExpressionError,
  valuesOrExpressionError,
} from '../lib/ExpressionError';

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

  it('should let subclasses describe themselves when their message is read', () => {
    const describeMessage = jest.fn(() => 'apple');
    class DescribedError extends ExpressionError {
      public override get message(): string {
        return describeMessage();
      }
    }
    const error = new DescribedError();
    expect(describeMessage).not.toHaveBeenCalled();
    expect(error.message).toBe('apple');
  });

  it('should be described by its message as a string', () => {
    expect(String(new ExpressionError('apple'))).toBe('apple');
  });

  it('should be serialized as its message', () => {
    expect(JSON.stringify({ error: new ExpressionError('apple') })).toBe('{"error":"apple"}');
  });
});

describe('isExpressionError', () => {
  it('should recognize expression errors', () => {
    expect(isExpressionError(new ExpressionError('apple'))).toBe(true);
  });

  it('should not recognize Errors', () => {
    expect(isExpressionError(new Error('apple'))).toBe(false);
  });

  it('should not recognize other values', () => {
    expect(isExpressionError({ message: 'apple' })).toBe(false);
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
    const values = [ 1, 2 ];
    expect(valuesOrExpressionError(values)).toBe(values);
  });

  it('should return the first expression error', () => {
    const error = new ExpressionError('apple');
    expect(valuesOrExpressionError([ 1, error, new ExpressionError('pear') ])).toBe(error);
  });
});
