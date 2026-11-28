import { TermFunctionBase } from '@comunica/bus-function-factory';
import type { TermExpression } from '@comunica/types';
import {
  declare,
  DurationLiteral,
  mapUnlessExpressionError,
  parseDuration,
  TypeURL,
} from '@comunica/utils-expression-evaluator';

export class TermFunctionXsdToDuration extends TermFunctionBase {
  public constructor() {
    super({
      arity: 1,
      operator: TypeURL.XSD_DAY_TIME_DURATION,
      overloads: declare(TypeURL.XSD_DURATION)
        // https://www.w3.org/TR/xpath-functions/#casting-to-durations
        .onUnary(TypeURL.XSD_DURATION, () => (val: DurationLiteral) =>
          // Copy is needed to make sure the dataType is changed, even when the provided type was a subtype
          new DurationLiteral(val.typedValue, val.strValue))
        .onStringly1(() => (val: TermExpression) =>
          mapUnlessExpressionError(parseDuration(val.str()), duration => new DurationLiteral(duration)))
        .collect(),
    });
  }
}
