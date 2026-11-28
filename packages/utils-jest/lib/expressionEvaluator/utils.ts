import type { ActorExpressionEvaluatorFactory } from '@comunica/bus-expression-evaluator-factory';
import type { IActionContext } from '@comunica/types';
import type { Algebra, Algebra as Alg } from '@comunica/utils-algebra';
import { toAlgebra } from '@traqula/algebra-sparql-1-2';
import { Parser as SparqlParser } from '@traqula/parser-sparql-1-2';
import type { AliasMap } from './Aliases';
import type { Notation } from './TestTable';
import { ArrayTable, BinaryTable, UnaryTable, VariableTable } from './TestTable';

const parser = new SparqlParser();
export function getMockExpression(expr = '1+1'): Alg.Expression {
  const parsedSyntax = parser.parse(`SELECT * WHERE { ?s ?p ?o FILTER (${expr})}`);
  const algebra = <Algebra.Project> toAlgebra(parsedSyntax);
  return (<Algebra.Filter> algebra.input).expression;
}

export interface ITestTableConfigBase {
  /**
   * Operation / function that needs to be called on the arguments provided in the TestTable.
   */
  operation: string;
  /**
   * How many arguments does the operation take. The vary option means you don't know. This can only be provided
   * when the notation is Notation.Function.
   */
  arity: 1 | 2 | 3 | 'vary';
  notation: Notation;
  /**
   * Configuration that'll we provided to the Evaluator.
   * If the type is sync, the test will be preformed both sync and async.
   */
  config?: IActionContext;
  aliases?: AliasMap;
  /**
   * Additional prefixes can be provided if the defaultPrefixes in ./Aliases.ts are not enough.
   */
  additionalPrefixes?: Record<string, string>;
}
export type TestTableConfig = ITestTableConfigBase & {
  /**
   * TestTable that will check equality;
   */
  testTable?: string;
  /**
   * Test array that will check equality;
   */
  testArray?: string[][];
  /**
   * TestTable that will check if the evaluation results in an expression error with a given message.
   * Result can be '' if the message doesn't need to be checked.
   */
  errorTable?: string;
  /**
   * TestTable that will check if the evaluation rejects with a given message, such as for programming errors.
   * Result can be '' if the message doesn't need to be checked.
   */
  rejectionTable?: string;
  /**
   * The factory that will create the evaluator used for this evaluation.
   */
  exprEvalFactory?: ActorExpressionEvaluatorFactory;
  /**
   * Test array that will check if the evaluation results in an expression error with a given message.
   * Result can be '' if the message doesn't need to be checked.
   */
  errorArray?: string[][];
  /**
   * Test array that will check if the evaluation rejects with a given message, such as for programming errors.
   * Result can be '' if the message doesn't need to be checked.
   */
  rejectionArray?: string[][];
  toAlgebraParse?: (query: string) => Algebra.Operation;
};

export function runTestTable(arg: TestTableConfig): void {
  const usesArrays = Boolean(arg.testArray ?? arg.errorArray ?? arg.rejectionArray);
  const usesTables = Boolean(arg.testTable ?? arg.errorTable ?? arg.rejectionTable);
  if (!usesArrays && !usesTables) {
    // We throw this error and don't just say all is well because not providing a table is probably a user mistake.
    throw new Error('Can not test if no test, error, or rejection table or array is provided');
  }
  if (usesArrays && usesTables) {
    // Array tables would silently skip the rows of string tables
    throw new Error('Can not combine test, error, or rejection arrays with test, error, or rejection tables');
  }

  let testTable: ArrayTable | UnaryTable | BinaryTable | VariableTable;
  if (usesArrays) {
    testTable = new ArrayTable(arg);
  } else if (arg.arity === 1) {
    testTable = new UnaryTable(arg);
  } else if (arg.arity === 2) {
    testTable = new BinaryTable(arg);
  } else {
    testTable = new VariableTable(arg);
  }

  testTable.test();
}
