import { stringToTermPrefix, template } from './Aliases';
import { generalErrorEvaluation, generalEvaluate } from './generalEvaluation';
import type { TestTableConfig } from './utils';

export enum Notation {
  Infix,
  Prefix,
  Function,
}

type Row = string[];

/**
 * A series of tests in string format.
 * A difference is made between erroring and non-erroring tests-cases because
 * the testing framework requires it, and it allows for some reduction in
 * boilerplate when errorhandling is similar between operators.
 * Some mappings are passed to translate between shorthand aliases and their
 * full SPARQL representations.
 *
 * Its format is
 *  - line separation between rows (= test cases)
 *  - space separation between args
 *  - '=' separation between the args and the result
 *  - the escape characters '' can be used to provide an empty argument/ result or to escape spaces.
 * Ex: `
 * true true = false
 * false false = false
 * `
 */
abstract class Table<RowType extends Row> {
  protected abstract readonly def: TestTableConfig;
  /**
   * The rows that must evaluate to the term at their end.
   */
  protected abstract readonly resultRows: RowType[];
  /**
   * The rows that must evaluate to an expression error with the message at their end.
   */
  protected abstract readonly errorRows: RowType[];
  /**
   * The rows whose evaluation must reject with the message at their end.
   */
  protected abstract readonly rejectionRows: RowType[];

  public test(): void {
    const { operation } = this.def;
    const aliases = this.def.aliases ?? {};
    const formatWithAliases = (row: RowType): string =>
      this.format(operation, <RowType> row.map(element => aliases[element] || element));
    for (const row of this.resultRows) {
      const result = row.at(-1)!;
      test(`${this.format(operation, row)} should return ${result}`, async() => {
        await this.testExpression(formatWithAliases(row), result);
      });
    }
    for (const row of this.errorRows) {
      test(`${this.format(operation, row)} should error`, async() => {
        await this.testErrorExpression(formatWithAliases(row), row.at(-1)!);
      });
    }
    for (const row of this.rejectionRows) {
      test(`${this.format(operation, row)} should reject`, async() => {
        await this.testRejectingExpression(formatWithAliases(row), row.at(-1)!);
      });
    }
  }

  protected async testExpression(expr: string, result: string): Promise<void> {
    const { config, additionalPrefixes, exprEvalFactory } = this.def;
    const aliases = this.def.aliases ?? {};
    result = aliases[result] || result;
    const evaluated = await generalEvaluate({
      expression: template(expr, additionalPrefixes),
      generalEvaluationConfig: config,
      exprEvalFactory,
      toAlgebraParse: this.def.toAlgebraParse,
    });
    expect(evaluated.asyncResult).toEqual(stringToTermPrefix(result, additionalPrefixes));
  }

  protected async testErrorExpression(expr: string, error: string): Promise<void> {
    const { config, additionalPrefixes, exprEvalFactory } = this.def;
    const result = await generalErrorEvaluation({
      expression: template(expr, additionalPrefixes),
      generalEvaluationConfig: config,
      exprEvalFactory,
      toAlgebraParse: this.def.toAlgebraParse,
    });
    expect(result).toBeDefined();
    expect(result!.asyncError.message).toContain(error);
  }

  protected async testRejectingExpression(expr: string, error: string): Promise<void> {
    const { config, additionalPrefixes, exprEvalFactory } = this.def;
    await expect(generalEvaluate({
      expression: template(expr, additionalPrefixes),
      generalEvaluationConfig: config,
      exprEvalFactory,
      toAlgebraParse: this.def.toAlgebraParse,
    })).rejects.toThrow(error);
  }

  protected abstract format(operation: string, row: RowType): string;
}

export class VariableTable extends Table<string[]> {
  protected readonly resultRows: string[][];
  protected readonly errorRows: string[][];
  protected readonly rejectionRows: string[][];

  public constructor(protected readonly def: TestTableConfig) {
    super();
    const parser = new VariableTableParser();
    this.resultRows = parser.parseTable(def.testTable);
    this.errorRows = parser.parseTable(def.errorTable);
    this.rejectionRows = parser.parseTable(def.rejectionTable);
  }

  protected format(operation: string, row: string[]): string {
    if (this.def.notation === Notation.Function) {
      return `${operation}(${row.slice(0, -1).join(', ')})`;
    }
    throw new Error('Variable argument count only supported with function notation.');
  }
}

export class UnaryTable extends Table<[string, string]> {
  protected readonly resultRows: [string, string][];
  protected readonly errorRows: [string, string][];
  protected readonly rejectionRows: [string, string][];

  public constructor(protected readonly def: TestTableConfig) {
    super();
    const parser = new UnaryTableParser();
    this.resultRows = parser.parseTable(def.testTable);
    this.errorRows = parser.parseTable(def.errorTable);
    this.rejectionRows = parser.parseTable(def.rejectionTable);
  }

  protected format(operation: string, row: [string, string]): string {
    const [ arg, _ ] = row;
    switch (this.def.notation) {
      case Notation.Function: return `${operation}(${arg})`;
      case Notation.Prefix: return `${operation}${arg}`;
      case Notation.Infix: throw new Error('Cant format a unary operator as infix.');
      default: throw new Error('Unreachable');
    }
  }
}

export class BinaryTable extends Table<[string, string, string]> {
  protected readonly resultRows: [string, string, string][];
  protected readonly errorRows: [string, string, string][];
  protected readonly rejectionRows: [string, string, string][];

  public constructor(protected readonly def: TestTableConfig) {
    super();
    const parser = new BinaryTableParser();
    this.resultRows = parser.parseTable(def.testTable);
    this.errorRows = parser.parseTable(def.errorTable);
    this.rejectionRows = parser.parseTable(def.rejectionTable);
  }

  protected format(operation: string, row: [string, string, string]): string {
    const [ fst, snd, _ ] = row;
    switch (this.def.notation) {
      case Notation.Function: return `${operation}(${fst}, ${snd})`;
      case Notation.Prefix: return `${operation} ${fst} ${snd}`;
      case Notation.Infix: return `${fst} ${operation} ${snd}`;
      default: throw new Error('Unreachable');
    }
  }
}

export class ArrayTable extends Table<string[]> {
  protected readonly resultRows: string[][];
  protected readonly errorRows: string[][];
  protected readonly rejectionRows: string[][];

  public constructor(protected readonly def: TestTableConfig) {
    super();
    this.resultRows = def.testArray ?? [];
    this.errorRows = def.errorArray ?? [];
    this.rejectionRows = def.rejectionArray ?? [];
  }

  protected format(operation: string, row: string[]): string {
    const [ fst, snd, _ ] = row;
    switch (this.def.notation) {
      case Notation.Function: return `${operation}(${row.slice(0, -1).join(', ')})`;
      case Notation.Prefix: return `${operation} ${fst} ${snd}`;
      case Notation.Infix: return `${fst} ${operation} ${snd}`;
      default: throw new Error('Unreachable');
    }
  }
}

abstract class TableParser<RowType extends Row> {
  /**
   * Parse the rows of a table.
   * @param table The table, if any.
   * @return The rows of the table.
   */
  public parseTable(table?: string): RowType[] {
    return table ? this.splitTable(table).map(row => this.parseRow(row)) : [];
  }

  protected abstract parseRow(row: string): RowType;

  private splitTable(table: string): string[] {
    // Trim whitespace, and remove blank lines
    table = table.trim().replaceAll(/^\s*[\n\r]/ugm, '');
    return table.split('\n');
  }
}

class VariableTableParser extends TableParser<string[]> {
  protected parseRow(row: string): string[] {
    row = row.trim().replaceAll(/ +/ug, ' ');
    const match = row.match(/([^\s']+|'[^']*')+/ug)?.filter(str => str !== '=')
      ?.map(i => i.replace(/'([^']*)'/u, '$1'));
    if (match === undefined) {
      throw new Error(`Could not parse row: ${row}.`);
    }
    return match;
  }
}

class BinaryTableParser extends TableParser<[string, string, string]> {
  protected parseRow(row: string): [string, string, string] {
    row = row.trim().replaceAll(/ +/ug, ' ');
    const matched = row.match(/([^\s']+|'[^']*')+/ug)
      ?.map(i => i.replace(/'([^']*)'/u, '$1'));
    if (matched === undefined) {
      throw new Error(`Could not parse row: ${row}.`);
    }
    const [ left, right, _, result ] = matched;
    return [ left, right, result ];
  }
}

class UnaryTableParser extends TableParser<[string, string]> {
  protected parseRow(row: string): [string, string] {
    // Trim whitespace and remove double spaces
    row = row.trim().replaceAll(/ +/ug, ' ');
    const matched = row.match(/([^\s']+|'[^']*')+/ug)
      ?.map(i => i.replace(/'([^']*)'/u, '$1'));
    if (matched === undefined) {
      throw new Error(`Could not parse row: ${row}.`);
    }
    const [ arg, _, result ] = matched;
    return [ arg, result ];
  }
}
