import {
  KEY_CONTEXT_ANALYSIS_CACHE,
  KEY_CONTEXT_ANALYSIS_MEDIATOR,
} from '@comunica/bus-analyze-query-operation';
import { ActionContext, Bus } from '@comunica/core';
import '@comunica/utils-jest';
import { ActorContextPreprocessAnalyzeQueryOperation } from '../lib/ActorContextPreprocessAnalyzeQueryOperation';

describe('ActorContextPreprocessAnalyzeQueryOperation', () => {
  let actor: ActorContextPreprocessAnalyzeQueryOperation;
  const mediatorAnalyzeQueryOperation: any = {};

  beforeEach(() => {
    actor = new ActorContextPreprocessAnalyzeQueryOperation({
      name: 'actor',
      bus: new Bus({ name: 'bus' }),
      mediatorAnalyzeQueryOperation,
    });
  });

  it('should test', async() => {
    await expect(actor.test()).resolves.toPassTestVoid();
  });

  it('should add the mediator and a cache to the context of a query', async() => {
    const { context } = await actor.run({ context: new ActionContext(), initialize: true });
    expect(context.get(KEY_CONTEXT_ANALYSIS_MEDIATOR)).toBe(mediatorAnalyzeQueryOperation);
    expect(context.get(KEY_CONTEXT_ANALYSIS_CACHE)).toBeInstanceOf(Map);
  });

  it('should keep a context that is not of a query', async() => {
    const context = new ActionContext();
    await expect(actor.run({ context })).resolves.toEqual({ context });
  });
});
