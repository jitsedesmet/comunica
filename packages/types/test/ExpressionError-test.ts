import { ExpressionError } from '../lib/ExpressionError';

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
});
