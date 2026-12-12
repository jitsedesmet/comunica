import type { MediatorAnalyzeQueryOperation } from '@comunica/bus-analyze-query-operation';
import { withAnalysisMediator } from '@comunica/bus-analyze-query-operation';
import type {
  IActionContextPreprocess,
  IActorContextPreprocessArgs,
  IActorContextPreprocessOutput,
} from '@comunica/bus-context-preprocess';
import { ActorContextPreprocess } from '@comunica/bus-context-preprocess';
import type { IActorTest, TestResult } from '@comunica/core';
import { passTestVoid } from '@comunica/core';

/**
 * A comunica Analyze Query Operation Context Preprocess Actor.
 * It lets actors analyze the operations of a query through its context, with a cache shared among them.
 */
export class ActorContextPreprocessAnalyzeQueryOperation extends ActorContextPreprocess {
  public readonly mediatorAnalyzeQueryOperation: MediatorAnalyzeQueryOperation;

  public constructor(args: IActorContextPreprocessAnalyzeQueryOperationArgs) {
    super(args);
    this.mediatorAnalyzeQueryOperation = args.mediatorAnalyzeQueryOperation;
  }

  public async test(): Promise<TestResult<IActorTest>> {
    return passTestVoid();
  }

  public async run(action: IActionContextPreprocess): Promise<IActorContextPreprocessOutput> {
    return {
      context: action.initialize ?
        withAnalysisMediator(action.context, this.mediatorAnalyzeQueryOperation) :
        action.context,
    };
  }
}

export interface IActorContextPreprocessAnalyzeQueryOperationArgs extends IActorContextPreprocessArgs {
  /**
   * The mediator over the analyze query operation bus.
   */
  mediatorAnalyzeQueryOperation: MediatorAnalyzeQueryOperation;
}
