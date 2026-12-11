import { KeysQueryOperation } from '@comunica/context-entries';
import type { IActionContext } from '@comunica/types';
import type { AlgebraFactory } from '@comunica/utils-algebra';
import { Algebra, algebraUtils } from '@comunica/utils-algebra';
import type * as RDF from '@rdfjs/types';

/**
 * Make the quad patterns and property paths of an operation match the given graph instead of the default graph.
 * Nested GRAPH and SERVICE operations are left untouched, as they define the graphs of their own patterns.
 * @param operation The operation that is evaluated over the given graph.
 * @param graph The graph to match.
 * @param algebraFactory The algebra factory.
 * @return A new operation, the given operation is not modified.
 */
export function scopeOperationToGraph(
  operation: Algebra.Operation,
  graph: RDF.Term,
  algebraFactory: AlgebraFactory,
): Algebra.Operation {
  const stopTraversal = { preVisitor: () => ({ continue: false, copy: false }) };
  return algebraUtils.mapOperation(operation, {
    [Algebra.Types.GRAPH]: stopTraversal,
    [Algebra.Types.SERVICE]: stopTraversal,
    [Algebra.Types.PATTERN]: {
      ...stopTraversal,
      transform: pattern => pattern.graph.termType === 'DefaultGraph' ?
        Object.assign(
          algebraFactory.createPattern(pattern.subject, pattern.predicate, pattern.object, graph),
          { metadata: pattern.metadata },
        ) :
        pattern,
    },
    [Algebra.Types.PATH]: {
      ...stopTraversal,
      transform: path => path.graph.termType === 'DefaultGraph' ?
        Object.assign(
          algebraFactory.createPath(path.subject, path.predicate, path.object, graph),
          { metadata: path.metadata },
        ) :
        path,
    },
  });
}

/**
 * Determine the context to evaluate operations in that match a graph that a graph variable was bound to.
 * A graph variable can only be bound to the default graph with a union default graph,
 * in which case it identifies the quads that are stored in the default graph, and not those of all graphs.
 * @param context The action context.
 * @param graph A graph that a graph variable was bound to.
 * @return The given context, or a context that restricts the default graph to the quads that are stored in it.
 */
export function scopeContextToBoundGraph(context: IActionContext, graph: RDF.Term): IActionContext {
  return graph.termType === 'DefaultGraph' ? context.set(KeysQueryOperation.storedDefaultGraph, true) : context;
}
