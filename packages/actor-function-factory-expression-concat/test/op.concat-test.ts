import { KeysExpressionEvaluator } from '@comunica/context-entries';
import { BindingsFactory } from '@comunica/utils-bindings-factory';
import { InvalidLexicalForm, NonLexicalLiteral, StringLiteral, TypeURL } from '@comunica/utils-expression-evaluator';
import {
  getMockInternalEvaluator,
  runFuncTestTable,
  Notation,
} from '@comunica/utils-jest';
import { DataFactory } from 'rdf-data-factory';
import { ActorFunctionFactoryExpressionConcat } from '../lib';
import { ExpressionFunctionConcat } from '../lib/ExpressionFunctionConcat';

const BF = new BindingsFactory(new DataFactory());

describe('like \'concat\' receiving', () => {
  runFuncTestTable({
    registeredActors: [
      args => new ActorFunctionFactoryExpressionConcat(args),
    ],
    arity: 2,
    notation: Notation.Function,
    operation: 'CONCAT',
    testTable: `
    "abc"@en-us--ltr "def"@en-us--ltr = "abcdef"@en-us--ltr
    "abc"@en-us--ltr "def"@en-us--rtl = "abcdef"@en-us
    "abc"@en-us "def"@en-us--ltr = "abcdef"@en-us
    "abc" "def"@en-us--ltr = "abcdef"
    `,
    errorTable: `
    ?a "def" = 'Unbound variable'
    1 "def" = 'Argument types not valid for operator'
    `,
  });
});

describe('ExpressionFunctionConcat', () => {
  it('returns an error for a non-lexical argument', async() => {
    const exprEval = getMockInternalEvaluator();
    const superTypeProvider = exprEval.context.getSafe(KeysExpressionEvaluator.superTypeProvider);
    const args = [
      new StringLiteral('abc'),
      new NonLexicalLiteral(undefined, TypeURL.XSD_STRING, superTypeProvider, 'def'),
    ];
    await expect(new ExpressionFunctionConcat().apply({ args, mapping: BF.bindings(), exprEval })).resolves
      .toBeInstanceOf(InvalidLexicalForm);
  });
});
