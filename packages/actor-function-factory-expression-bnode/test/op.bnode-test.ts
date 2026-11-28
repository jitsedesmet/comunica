import { KeysExpressionEvaluator } from '@comunica/context-entries';
import { BindingsFactory } from '@comunica/utils-bindings-factory';
import {
  InvalidLexicalForm,
  NonLexicalLiteral,
  TypeURL,
} from '@comunica/utils-expression-evaluator';
import {
  getMockInternalEvaluator,
  runFuncTestTable,
  Notation,
} from '@comunica/utils-jest';
import { DataFactory } from 'rdf-data-factory';
import { ActorFunctionFactoryExpressionBnode } from '../lib';
import { ExpressionFunctionBnode } from '../lib/ExpressionFunctionBnode';

const BF = new BindingsFactory(new DataFactory());

describe('evaluations of \'bnode\' with custom blank node generator function', () => {
  runFuncTestTable({
    registeredActors: [
      args => new ActorFunctionFactoryExpressionBnode(args),
    ],
    operation: 'BNODE',
    arity: 1,
    notation: Notation.Function,
    errorTable: `
    1 = 'Argument types not valid for operator'
    ?a = 'Unbound variable'
    `,
  });
});

describe('ExpressionFunctionBnode', () => {
  const exprEval = getMockInternalEvaluator();
  const bnode = new ExpressionFunctionBnode();

  it('returns an error for a non-lexical argument', async() => {
    const superTypeProvider = exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider);
    const label = new NonLexicalLiteral(undefined, TypeURL.XSD_STRING, superTypeProvider, 'abc');
    await expect(bnode.apply({ args: [ label ], mapping: BF.bindings(), exprEval })).resolves
      .toBeInstanceOf(InvalidLexicalForm);
  });
});
